import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { Secret, TOTP } from 'otpauth';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Browser, createTestApp, PASSWORD, type Tenant, testEnv, World } from './support.js';

const NEW_PASSWORD = 'violet meadow compass 77';

let app: NestExpressApplication;
let world: World;
let tenant: Tenant;

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
  tenant = await world.tenant();
});
afterAll(() => app.close());

const nurse = () => world.user('NURSE', tenant);
const browser = () => new Browser(app);

describe('sign-in', () => {
  it('opens a session with protected cookies and no secrets in the response', async () => {
    const user = await nurse();
    const client = browser();
    const response = await client.login(user.email.toUpperCase());

    expect(response.status).toBe(200);
    expect(response.body.data.user).toMatchObject({
      email: user.email,
      assignment: { role: 'NURSE' },
    });
    expect(response.body.data.user.permissions).toContain('medications.administer');
    expect(JSON.stringify(response.body)).not.toMatch(/argon2|passwordHash|mfaSecret/);
    const cookies = ([] as string[]).concat(response.headers['set-cookie'] ?? []);
    for (const name of ['cn_access', 'cn_refresh']) {
      const cookie = cookies.find((c) => c.startsWith(`${name}=`));
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Strict');
      // Not "remember me": nothing persists after the browser closes.
      expect(cookie).not.toMatch(/Expires|Max-Age/);
    }
    await expect(client.get('/auth/me')).resolves.toMatchObject({ status: 200 });
  });

  it('persists cookies when asked to remember the user', async () => {
    const user = await nurse();
    const response = await browser().login(user.email, PASSWORD, true);
    expect(String(response.headers['set-cookie'])).toMatch(/cn_refresh=[^;]+;.*Expires=/);
    expect(response.body.data.user.session.rememberMe).toBe(true);
  });

  it('answers identically for unknown accounts and wrong passwords', async () => {
    const user = await nurse();
    const wrong = await browser().login(user.email, 'not the password');
    const unknown = await browser().login(`${randomUUID()}@example.test`);
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(unknown.body.error).toEqual(wrong.body.error);
  });

  it('locks the account after repeated failures and ends its sessions', async () => {
    const user = await nurse();
    const existing = browser();
    await existing.login(user.email);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await browser().login(user.email, 'not the password');
    }
    expect((await browser().login(user.email)).status).toBe(401);
    expect((await existing.get('/auth/me')).status).toBe(401);
    expect((await world.emails(user.email)).map((e) => e.template)).toContain('account-locked');

    // Controlled recovery: a password reset lifts the lock.
    await browser().post('/auth/forgot-password', { email: user.email });
    const token = await world.linkToken(user.email, 'password-reset');
    await browser().post('/auth/reset-password', { token, password: NEW_PASSWORD });
    expect((await browser().login(user.email, NEW_PASSWORD)).status).toBe(200);
  });
});

describe('request forgery protection', () => {
  it('refuses state changes from other origins, even to public routes', async () => {
    const user = await nurse();
    for (const origin of ['https://attacker.example', '']) {
      const response = await browser().send(
        'post',
        '/auth/login',
        { email: user.email, password: PASSWORD },
        { origin },
      );
      expect(response.body.error.code).toBe('CSRF_REJECTED');
    }
  });

  it('requires the CSRF token of the same session', async () => {
    const first = await world.signedIn('NURSE', tenant);
    const second = await world.signedIn('NURSE', tenant);
    for (const token of ['', second.browser.cookies.get('cn_csrf')!]) {
      const response = await first.browser.send('post', '/auth/logout', undefined, {
        'x-csrf-token': token,
      });
      expect(response.status).toBe(403);
    }
    const refresh = await first.browser.send('post', '/auth/refresh', undefined, {
      'x-csrf-token': second.browser.cookies.get('cn_csrf')!,
    });
    expect(refresh.status).toBe(401);
    expect((await first.browser.get('/auth/me')).status).toBe(200);
  });
});

describe('sessions', () => {
  it('rotates refresh tokens and ends the session when a spent one is replayed', async () => {
    const { browser: client } = await world.signedIn('NURSE', tenant);
    const stolen = client.cookies.get('cn_refresh')!;
    expect((await client.post('/auth/refresh')).status).toBe(200);
    const current = client.cookies.get('cn_refresh')!;
    expect(current).not.toBe(stolen);

    // Immediately afterwards it looks like two tabs racing.
    client.cookies.set('cn_refresh', stolen);
    expect((await client.post('/auth/refresh')).body.error.code).toBe('REFRESH_IN_PROGRESS');

    // Later it can only be theft.
    await world.prisma.refreshToken.updateMany({
      where: { usedAt: { not: null } },
      data: { usedAt: new Date(Date.now() - 60_000) },
    });
    expect((await client.post('/auth/refresh')).status).toBe(401);
    client.cookies.set('cn_refresh', current);
    expect((await client.post('/auth/refresh')).status).toBe(401);
    expect((await client.get('/auth/me')).status).toBe(401);
  });

  it('rejects the old cookies after sign-out', async () => {
    const { browser: client } = await world.signedIn('NURSE', tenant);
    const copy = new Map(client.cookies);
    expect((await client.post('/auth/logout')).status).toBe(200);
    expect(client.cookies.size).toBe(0);

    for (const [name, value] of copy) client.cookies.set(name, value);
    expect((await client.get('/auth/me')).status).toBe(401);
    expect((await client.post('/auth/refresh')).status).toBe(401);
  });

  it('signs out every device', async () => {
    const user = await nurse();
    const [phone, desktop] = [browser(), browser()];
    await phone.login(user.email);
    await desktop.login(user.email);
    await phone.post('/auth/logout-all');
    expect((await desktop.get('/auth/me')).status).toBe(401);
  });

  it.each(['idleExpiresAt', 'absoluteExpiresAt'])('expires a session by %s', async (field) => {
    const { user, browser: client } = await world.signedIn('NURSE', tenant);
    await world.prisma.userSession.updateMany({
      where: { userId: user.id },
      data: { [field]: new Date(Date.now() - 1000) },
    });
    expect((await client.get('/auth/me')).status).toBe(401);
    expect((await client.post('/auth/refresh')).status).toBe(401);
  });

  it('lists and revokes only the caller’s sessions', async () => {
    const user = await nurse();
    const [here, there] = [browser(), browser()];
    await here.login(user.email);
    await there.login(user.email);
    const sessions = (await here.get('/auth/sessions')).body.data;
    expect(sessions).toHaveLength(2);
    const other = sessions.find((s: { current: boolean }) => !s.current).id;

    const stranger = await world.signedIn('NURSE', tenant);
    expect((await stranger.browser.delete(`/auth/sessions/${other}`)).status).toBe(404);
    expect((await there.get('/auth/me')).status).toBe(200);

    expect((await here.delete(`/auth/sessions/${other}`)).status).toBe(200);
    expect((await there.get('/auth/me')).status).toBe(401);
    const history = (await here.get('/auth/history')).body.data;
    expect(history.map((h: { action: string }) => h.action)).toContain('auth.session_revoked');
  });

  it('closes immediately when the account or its facility is suspended', async () => {
    const own = await world.tenant();
    const account = await world.signedIn('NURSE', own);
    const colleague = await world.signedIn('NURSE', own);
    await world.prisma.user.update({
      where: { id: account.user.id },
      data: { status: 'SUSPENDED' },
    });
    expect((await account.browser.get('/auth/me')).status).toBe(401);
    expect((await browser().login(account.user.email)).status).toBe(401);

    await world.prisma.facility.update({
      where: { id: own.facilityId },
      data: { status: 'SUSPENDED' },
    });
    expect((await colleague.browser.get('/auth/me')).status).toBe(401);
    expect((await browser().login(colleague.user.email)).status).toBe(401);
  });
});

describe('passwords and email', () => {
  it('blocks everything else until a temporary password is replaced', async () => {
    const user = await world.user('ADMIN', tenant, { mustChangePassword: true });
    const client = browser();
    await client.login(user.email);
    expect((await client.get('/facilities')).body.error.code).toBe('PASSWORD_CHANGE_REQUIRED');
    expect((await client.get('/auth/sessions')).status).toBe(403);

    const change = (currentPassword: string, newPassword: string) =>
      client.post('/auth/change-password', { currentPassword, newPassword });
    expect((await change('wrong', NEW_PASSWORD)).body.error.code).toBe('WRONG_PASSWORD');
    expect((await change(PASSWORD, PASSWORD)).body.error.code).toBe('WEAK_PASSWORD');
    expect((await change(PASSWORD, 'short')).body.error.code).toBe('VALIDATION_FAILED');
    expect((await change(PASSWORD, NEW_PASSWORD)).status).toBe(200);
    expect((await client.get('/facilities')).status).toBe(200);
  });

  it('signs out other sessions when the password changes', async () => {
    const user = await nurse();
    const [here, there] = [browser(), browser()];
    await here.login(user.email);
    await there.login(user.email);
    await here.post('/auth/change-password', {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect((await here.get('/auth/me')).status).toBe(200);
    expect((await there.get('/auth/me')).status).toBe(401);
  });

  it('does not reveal whether a reset address exists', async () => {
    const user = await nurse();
    const unknown = `${randomUUID()}@example.test`;
    const known = await browser().post('/auth/forgot-password', { email: user.email });
    const missing = await browser().post('/auth/forgot-password', { email: unknown });
    expect(missing.status).toBe(202);
    expect(missing.body.data).toEqual(known.body.data);
    expect(await world.emails(unknown)).toEqual([]);
  });

  it('accepts a reset link once, even when submitted concurrently', async () => {
    const { user, browser: signedIn } = await world.signedIn('NURSE', tenant);
    await browser().post('/auth/forgot-password', { email: user.email });
    const token = await world.linkToken(user.email, 'password-reset');
    const attempts = await Promise.all(
      [1, 2, 3].map(() =>
        browser().post('/auth/reset-password', { token, password: NEW_PASSWORD }),
      ),
    );
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 400, 400]);
    expect((await signedIn.get('/auth/me')).status).toBe(401);
    expect((await browser().login(user.email, PASSWORD)).status).toBe(401);
    expect((await browser().login(user.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('rejects expired and superseded reset links', async () => {
    const user = await nurse();
    await browser().post('/auth/forgot-password', { email: user.email });
    const first = await world.linkToken(user.email, 'password-reset');
    await browser().post('/auth/forgot-password', { email: user.email });
    const second = await world.linkToken(user.email, 'password-reset');
    const use = (token: string) =>
      browser().post('/auth/reset-password', { token, password: NEW_PASSWORD });

    expect((await use(first)).body.error.code).toBe('INVALID_TOKEN');
    await world.prisma.accountToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await use(second)).body.error.code).toBe('INVALID_TOKEN');
  });

  it('verifies an email address with a single-use link', async () => {
    const { user, browser: client } = await world.signedIn('NURSE', tenant);
    await world.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: null } });
    await client.post('/auth/verify-email/resend');
    const token = await world.linkToken(user.email, 'email-verification');

    // A verification link must not work as a password reset link.
    const misuse = await browser().post('/auth/reset-password', { token, password: NEW_PASSWORD });
    expect(misuse.status).toBe(400);
    expect((await browser().post('/auth/verify-email', { token })).status).toBe(200);
    expect((await browser().post('/auth/verify-email', { token })).status).toBe(400);
    expect((await client.get('/auth/me')).body.data.emailVerified).toBe(true);
  });
});

describe('multi-factor authentication', () => {
  const codeFor = (secret: string, offsetSteps = 0) =>
    new TOTP({ secret: Secret.fromBase32(secret) }).generate({
      timestamp: Date.now() + offsetSteps * 30_000,
    });

  async function enrolled() {
    const account = await world.signedIn('DOCTOR', tenant);
    const setup = await account.browser.post('/auth/mfa/setup', { password: PASSWORD });
    const secret: string = setup.body.data.secret;
    // The previous step leaves the current and next codes unused for the tests.
    const enable = await account.browser.post('/auth/mfa/enable', { code: codeFor(secret, -1) });
    expect(enable.status).toBe(200);
    return { ...account, secret, recovery: enable.body.data.recoveryCodes as string[] };
  }

  async function challenge(email: string) {
    const client = browser();
    const response = await client.login(email);
    expect(response.body.data.status).toBe('mfa_required');
    expect(client.cookies.size).toBe(0);
    const challengeToken: string = response.body.data.challengeToken;
    return (code: string) => client.post('/auth/mfa/verify', { challengeToken, code });
  }

  it('stores the secret encrypted and requires the password to set up', async () => {
    const { user, secret } = await enrolled();
    const stored = await world.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(stored.mfaSecret).toBeTruthy();
    expect(stored.mfaSecret).not.toContain(secret);

    const other = await world.signedIn('DOCTOR', tenant);
    const refused = await other.browser.post('/auth/mfa/setup', { password: 'wrong' });
    expect(refused.body.error.code).toBe('WRONG_PASSWORD');
  });

  it('requires a valid code, usable once', async () => {
    const { user, secret } = await enrolled();
    const first = await challenge(user.email);
    expect((await first('000000')).status).toBe(401);
    const code = codeFor(secret);
    expect((await first(code)).status).toBe(200);
    const replay = await challenge(user.email);
    expect((await replay(code)).status).toBe(401);
  });

  it('accepts each recovery code once', async () => {
    const { user, recovery } = await enrolled();
    expect(recovery).toHaveLength(8);
    expect((await (await challenge(user.email))(recovery[0]!)).status).toBe(200);
    expect((await (await challenge(user.email))(recovery[0]!)).status).toBe(401);
  });

  it('stops guessing', async () => {
    const { user, secret } = await enrolled();
    const attempt = await challenge(user.email);
    for (let i = 0; i < 5; i += 1) await attempt('000000');
    expect((await attempt(codeFor(secret))).status).toBe(401);
    expect((await browser().login(user.email)).status).toBe(401);
  });

  it('can be turned off with password and code', async () => {
    const { user, browser: client, secret } = await enrolled();
    const off = await client.post('/auth/mfa/disable', {
      password: PASSWORD,
      code: codeFor(secret),
    });
    expect(off.status).toBe(200);
    expect((await browser().login(user.email)).body.data.status).toBe('authenticated');
  });
});

describe('rate limiting', () => {
  it('throttles sign-in attempts per client', async () => {
    const limited = await createTestApp(
      testEnv({ AUTH_RATE_LIMIT: 3, QUEUE_PREFIX: `limit-${randomUUID()}` }),
    );
    try {
      const client = new Browser(limited);
      const statuses: number[] = [];
      for (let i = 0; i < 5; i += 1) {
        statuses.push((await client.login('nobody@example.test')).status);
      }
      expect(statuses).toEqual([401, 401, 401, 429, 429]);
      expect((await client.get('/health/live')).status).toBe(200);
    } finally {
      await limited.close();
    }
  });
});

describe('removed shortcuts', () => {
  it('offers no sign-in without credentials, even to old demonstration settings', async () => {
    expect((await browser().get('/auth/demo')).status).toBe(404);
    expect((await browser().post('/auth/demo', { role: 'NURSE' })).status).toBe(404);
  });
});
