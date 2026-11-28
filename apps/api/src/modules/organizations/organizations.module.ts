import { Module } from '@nestjs/common';
import { BranchesController } from './branches.controller.js';
import { FacilitiesController } from './facilities.controller.js';
import { OrganizationsController } from './organizations.controller.js';
import { OrganizationsService } from './organizations.service.js';

/** The tenant hierarchy: organizations, their facilities and branches. */
@Module({
  controllers: [OrganizationsController, FacilitiesController, BranchesController],
  providers: [OrganizationsService],
})
export class OrganizationsModule {}
