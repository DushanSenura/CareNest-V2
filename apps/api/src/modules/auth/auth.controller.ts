import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AUTH_COOKIES, CSRF_HEADER } from '@carenest/constants';
import type { LoginResult } from '@carenest/types';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  mfaDisableSchema,
  mfaEnableSchema,
  mfaSetupSchema,
  mfaVerifySchema,
  switchContextSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@carenest/validation';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import {
  AllowDuringMaintenance,
  AllowPendingPasswordChange,
  AuthenticatedOnly,
  CurrentPrincipal,
  Meta,
  Public,
  SensitiveRateLimit,
} from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuthService, type SignInOutcome } from './auth.service.js';
import { ContextService } from './context.service.js';
import { clearSessionCookies, setSessionCookies } from './cookies.js';
import { CredentialService } from './credential.service.js';
import { MfaService } from './mfa.service.js';
import { SessionService, unauthenticated } from './session.service.js';
import { TokenService } from './token.service.js';

const accepted = { accepted: true } as const;

@ApiTags('auth')
@AuthenticatedOnly()
@AllowDuringMaintenance()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly credentials: CredentialService,
    private readonly mfa: MfaService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
    private readonly context: ContextService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @SensitiveRateLimit()
  @Post('login')
  @HttpCode(200)
  @ApiZodBody(loginSchema)
  async login(
    @Body(new ZodPipe(loginSchema)) body: z.output<typeof loginSchema>,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResult> {
    return this.respond(response, await this.auth.login(body, meta));
  }

  @Public()
  @SensitiveRateLimit()
  @Post('mfa/verify')
  @HttpCode(200)
  @ApiZodBody(mfaVerifySchema)
  async verifyMfa(
    @Body(new ZodPipe(mfaVerifySchema)) body: z.output<typeof mfaVerifySchema>,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResult> {
    const session = await this.auth.completeMfa(body.challengeToken, body.code, meta);
    return this.respond(response, { status: 'authenticated', session });
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token: unknown = request.cookies?.[AUTH_COOKIES.refresh];
    if (typeof token !== 'string') throw unauthenticated();
    const session = await this.sessions.rotate(token, request.headers[CSRF_HEADER], meta);
    await setSessionCookies(response, this.env, this.tokens, session);
    return { refreshed: true };
  }

  @AllowPendingPasswordChange()
  @Get('me')
  me(@CurrentPrincipal() principal: Principal) {
    return this.auth.currentUser(principal.userId, principal.sessionId);
  }

  @Get('context/options')
  contextOptions(@CurrentPrincipal() principal: Principal) {
    return this.context.options(principal);
  }

  /** Switches the role in use, or narrows it to one facility or branch. */
  @Post('context')
  @HttpCode(200)
  @ApiZodBody(switchContextSchema)
  async switchContext(
    @Body(new ZodPipe(switchContextSchema)) body: z.output<typeof switchContextSchema>,
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.context.switch(principal, body, meta);
    return this.auth.currentUser(principal.userId, principal.sessionId);
  }

  @AllowPendingPasswordChange()
  @Post('logout')
  @HttpCode(200)
  async logout(
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(principal, meta, false);
    clearSessionCookies(response, this.env);
    return { signedOut: true };
  }

  @AllowPendingPasswordChange()
  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(principal, meta, true);
    clearSessionCookies(response, this.env);
    return { signedOut: true };
  }

  @Get('sessions')
  listSessions(@CurrentPrincipal() principal: Principal) {
    return this.auth.listSessions(principal);
  }

  @Delete('sessions/:id')
  async revokeSession(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
  ) {
    if (!(await this.auth.revokeSession(principal, id, meta))) {
      throw new NotFoundException('Session not found.');
    }
    return { revoked: true };
  }

  @Get('history')
  history(@CurrentPrincipal() principal: Principal) {
    return this.auth.loginHistory(principal);
  }

  @Public()
  @SensitiveRateLimit()
  @Post('forgot-password')
  @HttpCode(202)
  @ApiZodBody(forgotPasswordSchema)
  async forgotPassword(
    @Body(new ZodPipe(forgotPasswordSchema)) body: z.output<typeof forgotPasswordSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.credentials.requestPasswordReset(body.email, meta);
    return accepted;
  }

  @Public()
  @SensitiveRateLimit()
  @Post('reset-password')
  @HttpCode(200)
  @ApiZodBody(resetPasswordSchema)
  async resetPassword(
    @Body(new ZodPipe(resetPasswordSchema)) body: z.output<typeof resetPasswordSchema>,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.credentials.resetPassword(body.token, body.password, meta);
    clearSessionCookies(response, this.env);
    return { reset: true };
  }

  @Public()
  @SensitiveRateLimit()
  @Post('verify-email')
  @HttpCode(200)
  @ApiZodBody(verifyEmailSchema)
  async verifyEmail(
    @Body(new ZodPipe(verifyEmailSchema)) body: z.output<typeof verifyEmailSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.credentials.verifyEmail(body.token, meta);
    return { verified: true };
  }

  @SensitiveRateLimit()
  @Post('verify-email/resend')
  @HttpCode(202)
  async resendVerification(@CurrentPrincipal() principal: Principal) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: principal.userId } });
    if (!user.emailVerifiedAt) await this.credentials.issueLink(user, 'EMAIL_VERIFICATION');
    return accepted;
  }

  @AllowPendingPasswordChange()
  @SensitiveRateLimit()
  @Post('change-password')
  @HttpCode(200)
  @ApiZodBody(changePasswordSchema)
  async changePassword(
    @Body(new ZodPipe(changePasswordSchema)) body: z.output<typeof changePasswordSchema>,
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.changePassword(principal, body, meta);
    return { changed: true };
  }

  @AllowPendingPasswordChange()
  @SensitiveRateLimit()
  @Post('mfa/setup')
  @HttpCode(200)
  @ApiZodBody(mfaSetupSchema)
  async setupMfa(
    @Body(new ZodPipe(mfaSetupSchema)) body: z.output<typeof mfaSetupSchema>,
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
  ) {
    const user = await this.auth.confirmPassword(principal, body.password, meta);
    return this.mfa.begin(user);
  }

  @AllowPendingPasswordChange()
  @SensitiveRateLimit()
  @Post('mfa/enable')
  @HttpCode(200)
  @ApiZodBody(mfaEnableSchema)
  async enableMfa(
    @Body(new ZodPipe(mfaEnableSchema)) body: z.output<typeof mfaEnableSchema>,
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return { recoveryCodes: await this.auth.enableMfa(principal, body.code, meta) };
  }

  @SensitiveRateLimit()
  @Post('mfa/disable')
  @HttpCode(200)
  @ApiZodBody(mfaDisableSchema)
  async disableMfa(
    @Body(new ZodPipe(mfaDisableSchema)) body: z.output<typeof mfaDisableSchema>,
    @CurrentPrincipal() principal: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.auth.disableMfa(principal, body, meta);
    return { disabled: true };
  }

  private async respond(response: Response, outcome: SignInOutcome): Promise<LoginResult> {
    if (outcome.status === 'mfa_required') return outcome;
    const { session } = outcome;
    await setSessionCookies(response, this.env, this.tokens, session);
    return {
      status: 'authenticated',
      user: await this.auth.currentUser(session.userId, session.sessionId),
    };
  }
}
