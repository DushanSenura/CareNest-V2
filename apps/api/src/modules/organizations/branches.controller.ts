import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createBranchSchema,
  type CreateBranchInput,
  branchQuerySchema,
  type BranchQuery,
  updateBranchSchema,
  type UpdateBranchInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { OrganizationsService } from './organizations.service.js';

@ApiTags('branches')
@Controller('branches')
export class BranchesController {
  constructor(private readonly service: OrganizationsService) {}

  @RequirePermission('branches.read')
  @Get()
  list(
    @Query(new ZodPipe(branchQuerySchema)) query: BranchQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.listBranches(actor, query);
  }

  @RequirePermission('branches.read')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.getBranch(actor, id);
  }

  @RequirePermission('branches.manage')
  @Post()
  @ApiZodBody(createBranchSchema)
  create(
    @Body(new ZodPipe(createBranchSchema)) body: CreateBranchInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createBranch(actor, body, meta);
  }

  @RequirePermission('branches.manage')
  @Patch(':id')
  @ApiZodBody(updateBranchSchema)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(updateBranchSchema)) body: UpdateBranchInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateBranch(actor, id, body, meta);
  }
}
