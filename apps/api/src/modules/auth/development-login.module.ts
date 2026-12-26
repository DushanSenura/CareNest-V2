/**
 * Sign-in as a seeded test account by choosing a role, for local development. The module is only
 * registered when `developmentLoginEnabled` holds, so elsewhere these routes do not exist. The
 * session and its permissions are exactly those of an ordinary sign-in to that account.
 */
import { Body, Controller, Get, HttpCode, Inject, Module, Post, Res } from '@nestjs/common';
import { ConflictException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { isRole, ROLE_DETAILS, ROLES, type Role } from '@carenest/permissions';
import type { DevelopmentRole, LoginResult } from '@carenest/types';
import type { Response } from 'express';
import { z } from 'zod';
import {
  AllowDuringMaintenance,
  Meta,
  Public,
  SensitiveRateLimit,
} from '../../common/security/decorators.js';
import type { RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { ENV, type Env } from '../../config/env.js';
import { assignmentOrder, assignmentSelect, isTenantOpen } from '../users/assignment.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { AuthModule } from './auth.module.js';
import { AuthService } from './auth.service.js';
import { setSessionCookies } from './cookies.js';
import { demoEmail, DEMO_ORGANIZATION } from './development-accounts.js';
import { TokenService } from './token.service.js';

const bodySchema = z.strictObject({ role: z.custom<Role>(isRole, 'Choose a role') });

@ApiTags('auth')
@Public()
@AllowDuringMaintenance()
@Controller('auth/development-login')
export class DevelopmentLoginController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Every role of the central registry, so a new one appears without further work. */
  @Get()
  roles(): DevelopmentRole[] {
    return ROLES.map((role) => ({ role, label: ROLE_DETAILS[role].label }));
  }

  @SensitiveRateLimit()
  @Post()
  @HttpCode(200)
  @ApiZodBody(bodySchema)
  async signIn(
    @Body(new ZodPipe(bodySchema)) { role }: z.output<typeof bodySchema>,
    @Meta() meta: RequestMeta,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: demoEmail(role) },
      include: {
        assignments: {
          select: { ...assignmentSelect, organization: true },
          orderBy: assignmentOrder,
        },
      },
    });
    // Only an account as the seed made it: its own role first, in the demonstration organization,
    // and without a second factor, which this must never step around.
    const primary = user?.assignments.filter(isTenantOpen)[0];
    if (
      !user ||
      user.status !== 'ACTIVE' ||
      user.mfaEnabledAt ||
      primary?.roleKey !== role ||
      (primary.organization && primary.organization.slug !== DEMO_ORGANIZATION)
    ) {
      throw new ConflictException({
        code: 'NO_DEVELOPMENT_ACCOUNT',
        message: `No usable test account for ${ROLE_DETAILS[role].label}. Run pnpm db:seed.`,
      });
    }
    const session = await this.auth.start(user, false, meta, 'development');
    await setSessionCookies(response, this.env, this.tokens, session);
    return {
      status: 'authenticated',
      user: await this.auth.currentUser(user.id, session.sessionId),
    };
  }
}

@Module({ imports: [AuthModule], controllers: [DevelopmentLoginController] })
export class DevelopmentLoginModule {}
