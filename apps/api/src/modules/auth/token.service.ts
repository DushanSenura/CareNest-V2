import { Inject, Injectable } from '@nestjs/common';
import { SESSION_POLICY } from '@carenest/constants';
import { jwtVerify, SignJWT } from 'jose';
import { hmacSha256, safeEqual } from '../../common/security/crypto.js';
import { ENV, type Env } from '../../config/env.js';

const ISSUER = 'carenest-api';
const AUDIENCE = 'carenest-web';

@Injectable()
export class TokenService {
  private readonly key: Uint8Array;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.key = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
  }

  /** Carries identity only. Role, permissions and scope are read from the database. */
  signAccess(userId: string, sessionId: string): Promise<string> {
    return new SignJWT({ sid: sessionId })
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(userId)
      .setIssuer(ISSUER)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${SESSION_POLICY.accessTokenSeconds}s`)
      .sign(this.key);
  }

  async verifyAccess(token: string): Promise<{ userId: string; sessionId: string } | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      return typeof payload.sub === 'string' && typeof payload.sid === 'string'
        ? { userId: payload.sub, sessionId: payload.sid }
        : null;
    } catch {
      return null;
    }
  }

  /** Bound to the session, so a token from one session is useless in another. */
  csrfToken(sessionId: string): string {
    return hmacSha256(this.env.CSRF_SECRET, sessionId);
  }

  isCsrfTokenValid(sessionId: string, candidate: unknown): boolean {
    return typeof candidate === 'string' && safeEqual(candidate, this.csrfToken(sessionId));
  }
}
