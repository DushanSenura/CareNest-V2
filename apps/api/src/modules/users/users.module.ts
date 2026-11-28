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
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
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

@Module({ controllers: [UsersController], providers: [UsersService] })
export class UsersModule {}
