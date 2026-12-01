import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createRegistrationSchema,
  type CreateRegistrationInput,
  duplicateReviewSchema,
  type DuplicateReviewInput,
  REGISTRATION_STEP_KEYS,
  type RegistrationStepKey,
  saveRegistrationStepSchema,
  type SaveRegistrationStepInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { RegistrationService } from './registration.service.js';

const stepKeys = Object.fromEntries(REGISTRATION_STEP_KEYS.map((key) => [key, key]));

/** Submitting, approving, rejecting and admitting use the application endpoints. */
@ApiTags('admissions')
@Controller('admissions/registrations')
export class RegistrationController {
  constructor(private readonly service: RegistrationService) {}

  @RequirePermission('residents.register')
  @Post()
  @ApiZodBody(createRegistrationSchema)
  create(
    @Body(new ZodPipe(createRegistrationSchema)) body: CreateRegistrationInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.create(actor, body, meta);
  }

  @RequirePermission('residents.read')
  @Get('by-resident/:residentId')
  forResident(
    @Param('residentId', ParseUUIDPipe) residentId: string,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.forResident(actor, residentId);
  }

  @RequirePermission('residents.register')
  @Get(':id')
  detail(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.detail(actor, id);
  }

  @RequirePermission('residents.register')
  @Patch(':id/steps/:step')
  @ApiZodBody(saveRegistrationStepSchema)
  saveStep(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('step', new ParseEnumPipe(stepKeys)) step: RegistrationStepKey,
    @Body(new ZodPipe(saveRegistrationStepSchema)) body: SaveRegistrationStepInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveStep(actor, id, step, body, meta);
  }

  @RequirePermission('residents.register')
  @Get(':id/options')
  options(@Param('id', ParseUUIDPipe) id: string, @CurrentPrincipal() actor: Principal) {
    return this.service.options(actor, id);
  }

  @RequirePermission('residents.register')
  @Get(':id/duplicates')
  duplicates(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.duplicates(actor, id, meta);
  }

  @RequirePermission('residents.register')
  @Post(':id/duplicates/review')
  @HttpCode(200)
  @ApiZodBody(duplicateReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(duplicateReviewSchema)) body: DuplicateReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reviewDuplicates(actor, id, body, meta);
  }

  @RequirePermission('residents.register')
  @Get(':id/pdf')
  async pdf(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ): Promise<StreamableFile> {
    const file = await this.service.export(actor, id, meta);
    return new StreamableFile(file.data, {
      type: 'application/pdf',
      disposition: `attachment; filename="${file.fileName}"`,
      length: file.data.length,
    });
  }
}
