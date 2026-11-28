import { API_BASE_PATH, AUTH_COOKIES, SESSION_POLICY } from '@carenest/constants';
import type { CookieOptions, Response } from 'express';
import type { Env } from '../../config/env.js';
import type { IssuedSession } from './session.service.js';
import type { TokenService } from './token.service.js';

const REFRESH_PATH = `${API_BASE_PATH}/auth`;

function base(env: Env): CookieOptions {
  return { httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict' };
}

export async function setSessionCookies(
  response: Response,
  env: Env,
  tokens: TokenService,
  session: IssuedSession,
): Promise<void> {
  // Without "remember me" the cookies disappear when the browser closes.
  const persist = session.rememberMe ? { expires: session.absoluteExpiresAt } : {};
  response.cookie(AUTH_COOKIES.access, await tokens.signAccess(session.userId, session.sessionId), {
    ...base(env),
    path: '/api',
    ...(session.rememberMe ? { maxAge: SESSION_POLICY.accessTokenSeconds * 1000 } : {}),
  });
  response.cookie(AUTH_COOKIES.refresh, session.refreshToken, {
    ...base(env),
    path: REFRESH_PATH,
    ...persist,
  });
  // Readable by the web app, which returns it in a header.
  response.cookie(AUTH_COOKIES.csrf, tokens.csrfToken(session.sessionId), {
    ...base(env),
    httpOnly: false,
    path: '/',
    ...persist,
  });
}

export function clearSessionCookies(response: Response, env: Env): void {
  response.clearCookie(AUTH_COOKIES.access, { ...base(env), path: '/api' });
  response.clearCookie(AUTH_COOKIES.refresh, { ...base(env), path: REFRESH_PATH });
  response.clearCookie(AUTH_COOKIES.csrf, { ...base(env), httpOnly: false, path: '/' });
}
