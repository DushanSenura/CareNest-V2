import { Body, Controller, Get, HttpCode, Module, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ROLES, type Role } from '@carenest/permissions';
import {
  accessMemberQuerySchema,
  type AccessMemberQuery,
  accessScopeQuerySchema,
  type AccessScopeQuery,
  resetAccessSchema,
  type ResetAccessInput,
  updateAccessSchema,
  type UpdateAccessInput,
} from '@carenest/validation';
import { z } from 'zod';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { AccessControlService } from './access-control.service.js';

const roleKey = new ZodPipe(z.enum(ROLES as unknown as [string, ...string[]]));
const userId = new ZodPipe(z.uuid());
const scope = new ZodPipe(accessScopeQuerySchema);

/** Only administrators reach this: it decides what other people may do. */
@ApiTags('access control')
@RequirePermission('access_overrides.manage')
@Controller('access-control')
export class AccessControlController {
  constructor(private readonly access: AccessControlService) {}

  @Get('organizations')
  organizations(@CurrentPrincipal() actor: Principal) {
    return this.access.organizations(actor);
  }

  @Get('roles')
  roles(@Query(scope) query: AccessScopeQuery, @CurrentPrincipal() actor: Principal) {
    return this.access.roles(actor, query.organizationId);
  }

  @Get('members')
  members(
    @Query(new ZodPipe(accessMemberQuerySchema)) query: AccessMemberQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.access.members(actor, query);
  }

  @Get('roles/:role')
  role(
    @Param('role', roleKey) role: string,
    @Query(scope) query: AccessScopeQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.access.detail(actor, { kind: 'ROLE', roleKey: role as Role }, query.organizationId);
  }

  @Put('roles/:role')
  @ApiZodBody(updateAccessSchema)
  updateRole(
    @Param('role', roleKey) role: string,
    @Query(scope) query: AccessScopeQuery,
    @Body(new ZodPipe(updateAccessSchema)) body: UpdateAccessInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.access.update(
      actor,
      { kind: 'ROLE', roleKey: role as Role },
      body,
      meta,
      query.organizationId,
    );
  }

  @Post('roles/:role/reset')
  @HttpCode(200)
  @ApiZodBody(resetAccessSchema)
  resetRole(
    @Param('role', roleKey) role: string,
    @Query(scope) query: AccessScopeQuery,
    @Body(new ZodPipe(resetAccessSchema)) body: ResetAccessInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.access.reset(
      actor,
      { kind: 'ROLE', roleKey: role as Role },
      body,
      meta,
      query.organizationId,
    );
  }

  @Get('members/:id')
  member(
    @Param('id', userId) id: string,
    @Query(scope) query: AccessScopeQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.access.detail(actor, { kind: 'USER', userId: id }, query.organizationId);
  }

  @Put('members/:id')
  @ApiZodBody(updateAccessSchema)
  updateMember(
    @Param('id', userId) id: string,
    @Query(scope) query: AccessScopeQuery,
    @Body(new ZodPipe(updateAccessSchema)) body: UpdateAccessInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.access.update(
      actor,
      { kind: 'USER', userId: id },
      body,
      meta,
      query.organizationId,
    );
  }

  @Post('members/:id/reset')
  @HttpCode(200)
  @ApiZodBody(resetAccessSchema)
  resetMember(
    @Param('id', userId) id: string,
    @Query(scope) query: AccessScopeQuery,
    @Body(new ZodPipe(resetAccessSchema)) body: ResetAccessInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.access.reset(actor, { kind: 'USER', userId: id }, body, meta, query.organizationId);
  }
}

@Module({
  controllers: [AccessControlController],
  providers: [AccessControlService],
})
export class AccessControlModule {}
