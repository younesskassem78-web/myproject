/**
 * ROUND 5 — two-step sign-in through the real screens: the Settings setup card (turn on, recovery codes, turn off),
 * the code step on the sign-in page (right, wrong and recovery codes, Start again, too many tries) and the admin
 * reset for someone who lost their phone. Every change is read back through the API.
 *
 * Codes come from a small authenticator below (RFC 6238, the same maths as backend/app/totp.py). The server refuses
 * a code from a time step it has already accepted, so the authenticator remembers the last step it used and, if
 * needed, waits for the next 30-second window instead of reusing one.
 */
import { createHmac } from 'node:crypto';
import { Page, expect, test } from '@playwright/test';
import { ADMIN, SARA, Session, apiAs, apiLogin, expectAccessible, unique, useSession, watchErrors } from './helpers';

test.describe.configure({ mode: 'serial', timeout: 120_000 }); // a test may wait for the next 30-second code

const STEP_SECONDS = 30;

function base32Decode(text: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const ch of text.replace(/[\s=]/g, '').toUpperCase()) {
    const v = alphabet.indexOf(ch);
    if (v < 0) throw new Error(`not base32: ${ch}`);
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map(b => parseInt(b, 2)));
}

function codeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const nowStep = () => Math.floor(Date.now() / 1000 / STEP_SECONDS);

/** A phone authenticator for one secret that never hands out the same time step twice. */
class Authenticator {
  private lastStep = -1;
  constructor(readonly secret: string) {}

  /** A code the server will accept now (it allows one step of clock drift either way). */
  async next(): Promise<string> {
    let step = Math.max(this.lastStep + 1, nowStep() - 1);
    while (step > nowStep() + 1) await new Promise(r => setTimeout(r, 1000));
    if (step < nowStep() - 1) step = nowStep() - 1;
    this.lastStep = step;
    return codeAt(this.secret, step);
  }

  /** Six digits that are not a valid code for any step the server would look at. */
  wrong(): string {
    const valid = new Set([-2, -1, 0, 1, 2].map(d => codeAt(this.secret, nowStep() + d)));
    for (let n = 123456; ; n = (n + 111_111) % 1_000_000) {
      const c = String(n).padStart(6, '0');
      if (!valid.has(c)) return c;
    }
  }
}

/** One fresh customer for the whole file, so the demo accounts other rounds use are never touched. */
const PASSWORD = 'twostep12345';
const who = { email: `${unique('twostep')}@example.com`, password: PASSWORD };
let phone: Authenticator;
let recovery: string[] = [];

const twoFactorStatus = async (s: Session) => (await (await apiAs(s)).get('account/2fa')).json();

async function passwordStep(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Two-step sign-in' })).toBeVisible();
}

const codeBox = (page: Page) => page.getByRole('textbox', { name: 'Code' });

async function submitCode(page: Page, code: string) {
  await codeBox(page).fill(code);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test.beforeAll(async () => {
  const owner = await apiAs(await apiLogin(ADMIN));
  const plan = (await (await owner.get('plans')).json())[0];
  const r = await owner.post('admin/users', { data: { email: who.email, name: 'Tala Twostep', password: PASSWORD, plan_id: plan.id } });
  expect(r.status(), 'create test customer').toBe(201);
});

test('Settings card: turn on two-step sign-in, confirm a code and save the recovery codes', async ({ page }) => {
  const errors = watchErrors(page);
  const s = await apiLogin(who);
  await useSession(page, s);
  await page.goto('/settings');
  const card = page.locator('section.two-factor');
  await expect(card.getByRole('heading', { name: 'Two-step sign-in' })).toBeVisible();
  await card.getByRole('button', { name: 'Turn on two-step sign-in' }).click();

  // Step 1: a QR code and the same key written out for people who can't scan.
  await expect(card.getByRole('img', { name: 'QR code for your authenticator app' })).toBeVisible();
  const key = (await card.locator('code.key').innerText()).replace(/\s/g, '');
  expect(key).toMatch(/^[A-Z2-7]{32}$/);
  await expect(card.getByRole('link', { name: 'Open in the app on this phone' }))
    .toHaveAttribute('href', new RegExp(`^otpauth://totp/MyTerra:.*secret=${key}`));
  phone = new Authenticator(key);
  await expectAccessible(page);

  // Step 2: a short code and a wrong code are both refused, and nothing is turned on.
  const confirm = card.getByRole('button', { name: 'Turn on', exact: true });
  await card.getByLabel('Code from the app').fill('12345');
  await confirm.click();
  await expect(card.getByRole('alert')).toHaveText('Enter the 6-digit code');
  await card.getByLabel('Code from the app').fill(phone.wrong());
  await confirm.click();
  await expect(card.getByRole('alert')).toContainText(/That code doesn.t match/);
  expect((await twoFactorStatus(s)).enabled).toBe(false);

  // The right code turns it on and shows eight one-time recovery codes.
  await card.getByLabel('Code from the app').fill(await phone.next());
  await confirm.click();
  const items = card.locator('ul.recovery li');
  await expect(items).toHaveCount(8);
  recovery = await items.allInnerTexts();
  for (const c of recovery) expect(c).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}$/);
  expect(new Set(recovery).size).toBe(8);

  // The download holds exactly the codes on screen.
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: 'Download codes' }).click()]);
  expect(download.suggestedFilename()).toBe('myterra-recovery-codes.txt');
  const text = await (await import('node:fs/promises')).readFile(await download.path(), 'utf8');
  for (const c of recovery) expect(text).toContain(c);

  await card.getByRole('button', { name: /saved them/ }).click();
  await expect(card).toContainText('On since');
  await expect(card).toContainText('8 recovery codes left.');
  await page.reload();
  await expect(page.locator('section.two-factor')).toContainText('8 recovery codes left.');
  expect(await twoFactorStatus(s)).toMatchObject({ enabled: true, recovery_left: 8 });
  expect((await (await apiAs(s)).get('me')).status(), 'turning it on keeps this session').toBe(200);
  expect(errors.filter(e => !/status of 4\d\d/.test(e))).toEqual([]);
});

test('sign-in page: after the password, asks for the code; refuses wrong ones and signs in with the right one', async ({ page }) => {
  await passwordStep(page);
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(() => localStorage.getItem('myterra_token')), 'no session before the code').toBeNull();
  await expect(page.getByText('Lost your phone? Enter one of your recovery codes instead.')).toBeVisible();
  await expect(codeBox(page)).toHaveAttribute('autocomplete', 'one-time-code');
  await expectAccessible(page);

  await submitCode(page, '123');
  await expect(page.getByRole('alert')).toHaveText('Enter the 6-digit code');

  await submitCode(page, phone.wrong());
  await expect(page.getByRole('alert')).toHaveText('Wrong code');
  await expect(codeBox(page)).toHaveValue('');
  await expect(page).toHaveURL(/\/login$/);

  await submitCode(page, await phone.next());
  await page.waitForURL(/\/dashboard$/);
  const token = await page.evaluate(() => localStorage.getItem('myterra_token'));
  expect(token).toBeTruthy();
  expect((await (await apiAs({ token: token!, name: '', role: '' })).get('me')).status()).toBe(200);
});

test('sign-in page: Start again goes back to the password; a recovery code works once only', async ({ page }) => {
  await passwordStep(page);
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveValue('');

  await passwordStep(page);
  await submitCode(page, recovery[0].toUpperCase()); // typed in capitals still works
  await page.waitForURL(/\/dashboard$/);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL(/\/login$/);

  await passwordStep(page);
  await submitCode(page, recovery[0]);
  await expect(page.getByRole('alert')).toHaveText('Wrong code');
  expect((await twoFactorStatus(await signInWithCode(recovery[1]))).recovery_left).toBe(6);
});

test('sign-in page: too many wrong codes sends you back to the password', async ({ page }) => {
  await passwordStep(page);
  for (let i = 0; i < 5; i++) {
    await submitCode(page, phone.wrong());
    await expect(page.getByRole('alert')).toHaveText('Wrong code');
  }
  await submitCode(page, recovery[2]); // even a good code is too late now (and is not used up)
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('Too many wrong codes. Enter your email and password again.');
  expect(await page.evaluate(() => localStorage.getItem('myterra_token'))).toBeNull();
});

test('Settings card: turning it off needs the password and a code', async ({ page }) => {
  const s = await signInWithCode(recovery[2]);
  await useSession(page, s);
  await page.goto('/settings');
  const card = page.locator('section.two-factor');
  await card.getByRole('button', { name: 'Turn off' }).click();
  const off = card.locator('form').getByRole('button', { name: 'Turn off' });

  await card.getByLabel('Password').fill('not-my-password');
  await card.getByLabel('Code').fill(recovery[3]); // a good code is not enough without the password
  await off.click();
  await expect(card.getByRole('alert')).toHaveText(/The password or code isn.t right/);
  expect(await twoFactorStatus(s)).toMatchObject({ enabled: true, recovery_left: 5 });

  await card.getByLabel('Password').fill(PASSWORD);
  await card.getByLabel('Code').fill(await phone.next());
  await off.click();
  await expect(card.getByRole('button', { name: 'Turn on two-step sign-in' })).toBeVisible();
  expect((await twoFactorStatus(s)).enabled).toBe(false);
  const plain = await (await (await apiAs()).post('login', { data: who })).json();
  expect(plain.token, 'password alone signs in again').toBeTruthy();
});

test('admin resets two-step sign-in for a customer who lost their phone', async ({ page }) => {
  // Turn it back on through the API, and keep a signed-in session for the customer.
  const s = await apiLogin(who);
  const me = await apiAs(s);
  const { secret } = await (await me.post('account/2fa/setup')).json();
  phone = new Authenticator(secret);
  expect((await me.post('account/2fa/enable', { data: { code: await phone.next() } })).status()).toBe(200);

  await useSession(page, await apiLogin(ADMIN));
  await page.goto('/admin/customers');
  await page.getByRole('searchbox', { name: 'Search' }).fill(who.email);
  const row = page.locator('tbody tr', { hasText: who.email });
  await expect(page.locator('tbody tr')).toHaveCount(1);
  const reset = row.getByRole('button', { name: 'Reset two-step' });
  await expect(reset).toBeVisible();

  // Cancelling the confirmation changes nothing.
  page.once('dialog', d => d.dismiss());
  await reset.click();
  await expect(reset).toBeVisible();
  expect((await twoFactorStatus(s)).enabled).toBe(true);

  let question = '';
  page.once('dialog', d => { question = d.message(); d.accept(); });
  await reset.click();
  await expect(page.locator('p.notice[role=status]')).toHaveText(
    `Two-step sign-in is off for ${who.email}. They can sign in with their password and turn it on again.`);
  expect(question).toContain(`Turn off two-step sign-in for ${who.email}?`);
  await expect(reset).toHaveCount(0);

  // They were signed out everywhere, can sign in with the password alone, and the reset is in the audit log.
  expect((await me.get('me')).status()).toBe(401);
  const after = await apiLogin(who);
  expect(await twoFactorStatus(after)).toMatchObject({ enabled: false, recovery_left: 0 });
  const audit = await (await (await apiAs(await apiLogin(ADMIN))).get('admin/audit')).json();
  const entries = Array.isArray(audit) ? audit : audit.items ?? audit.entries ?? [];
  expect(JSON.stringify(entries)).toContain('reset two-step sign-in');

  // Customers without two-step sign-in have no reset button.
  await page.getByRole('searchbox', { name: 'Search' }).fill(SARA.email);
  await expect(page.locator('tbody tr', { hasText: SARA.email })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reset two-step' })).toHaveCount(0);
});

/** Password then code through the API, as the sign-in page does; returns the new session. */
async function signInWithCode(code: string): Promise<Session> {
  const anon = await apiAs();
  const first = await (await anon.post('login', { data: who })).json();
  expect(first.two_factor_required).toBe(true);
  const r = await anon.post('login/2fa', { data: { challenge: first.challenge, code } });
  expect(r.status(), 'second step').toBe(200);
  return r.json();
}
