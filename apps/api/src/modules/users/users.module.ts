import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  assignRoleSchema,
  type AssignRoleInput,
  createUserSchema,
  type CreateUserInput,
  removeRoleSchema,
  updateUserSchema,
  type UpdateUserInput,
  userQuerySchema,
  type UserQuery,
  addTestRoleSchema,
  type AddTestRoleInput,
  decideRoleApprovalSchema,
  type DecideRoleApprovalInput,
  roleApprovalQuerySchema,
  type RoleApprovalQuery,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { RoleApprovalsService } from './role-approvals.service.js';
import { TestRolesService } from './test-roles.service.js';
import { UsersService } from './users.service.js';

@ApiTags('users')
@RequirePermission('staff.manage', 'admin_accounts.manage')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(
    @Query(new ZodPipe(userQuerySchema)) query: UserQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.users.list(actor, query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.users.get(actor, id);
  }

  @Post()
  @ApiZodBody(createUserSchema)
  create(
    @Body(new ZodPipe(createUserSchema)) body: CreateUserInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.create(actor, body, meta);
  }

  @Patch(':id')
  @ApiZodBody(updateUserSchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateUserSchema)) body: UpdateUserInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.update(actor, id, body, meta);
  }

  @RequirePermission('roles.assign')
  @Put(':id/role')
  @ApiZodBody(assignRoleSchema)
  assignRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(assignRoleSchema)) body: AssignRoleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.assignRole(actor, id, body, meta);
  }

  @RequirePermission('roles.assign')
  @Post(':id/roles')
  @ApiZodBody(assignRoleSchema)
  addRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(assignRoleSchema)) body: AssignRoleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.addRole(actor, id, body, meta);
  }

  @RequirePermission('roles.assign')
  @Delete(':id/roles/:assignmentId')
  removeRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assignmentId', ParseUUIDPipe) assignmentId: string,
    @Query(new ZodPipe(removeRoleSchema)) query: { version: number },
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.removeRole(actor, id, assignmentId, query.version, meta);
  }

  @Post(':id/suspend')
  @HttpCode(200)
  suspend(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.setStatus(actor, id, 'SUSPENDED', meta);
  }

  @Post(':id/reactivate')
  @HttpCode(200)
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.setStatus(actor, id, 'ACTIVE', meta);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  unlock(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.unlock(actor, id, meta);
  }

  @Post(':id/revoke-sessions')
  @HttpCode(200)
  revokeSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.revokeSessions(actor, id, meta);
  }

  @Post(':id/send-password-reset')
  @HttpCode(202)
  async sendPasswordReset(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    await this.users.sendPasswordReset(actor, id, meta);
    return { accepted: true };
  }
}

/** The caller's own account only, and only where role testing is switched on. */
@ApiTags('role testing')
@RequirePermission('platform.monitor')
@Controller('test-roles')
export class TestRolesController {
  constructor(private readonly service: TestRolesService) {}

  @Get()
  overview(@CurrentPrincipal() actor: Principal) {
    return this.service.overview(actor);
  }

  @Post()
  @ApiZodBody(addTestRoleSchema)
  add(
    @Body(new ZodPipe(addTestRoleSchema)) body: AddTestRoleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.add(actor, body, meta);
  }

  @Post('removal')
  @HttpCode(200)
  removeAll(@CurrentPrincipal() actor: Principal, @Meta() meta: RequestMeta) {
    return this.service.remove(actor, null, meta);
  }

  @Post(':id/removal')
  @HttpCode(200)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.remove(actor, id, meta);
  }
}

/** Privileged roles waiting for a second person. */
@ApiTags('role approvals')
@RequirePermission('roles.assign')
@Controller('role-approvals')
export class RoleApprovalsController {
  constructor(private readonly approvals: RoleApprovalsService) {}

  @Get()
  list(
    @Query(new ZodPipe(roleApprovalQuerySchema)) query: RoleApprovalQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.approvals.list(actor, query);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @ApiZodBody(decideRoleApprovalSchema)
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(decideRoleApprovalSchema)) body: DecideRoleApprovalInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.approvals.decide(actor, id, body, meta);
  }

  @Post(':id/cancellation')
  @HttpCode(200)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.approvals.cancel(actor, id, meta);
  }
}

@Module({
  controllers: [UsersController, TestRolesController, RoleApprovalsController],
  providers: [UsersService, TestRolesService, RoleApprovalsService],
  exports: [UsersService],
})
export class UsersModule {}
