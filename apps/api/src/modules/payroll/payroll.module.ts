import {
  Body,
  Controller,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  createPayrollRunSchema,
  type CreatePayrollRunInput,
  type PaginationQuery,
  paginationQuerySchema,
  payrollActionSchema,
  type PayrollActionInput,
  payrollLineSchema,
  type PayrollLineInput,
  payrollPaymentSchema,
  type PayrollPaymentInput,
  payrollReturnSchema,
  type PayrollReturnInput,
  payrollRuleSchema,
  type PayrollRuleInput,
  salarySchema,
  type SalaryInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { HrAccess } from '../hr/common.js';
import { PayrollService } from './payroll.service.js';

type Id = string;

@ApiTags('payroll')
@Controller('payroll')
export class PayrollController {
  constructor(private readonly service: PayrollService) {}

  @RequirePermission('payroll.read')
  @Get('salaries/:id')
  salaries(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.salaries(actor, id);
  }

  @RequirePermission('payroll.prepare')
  @Post('salaries/:id')
  @ApiZodBody(salarySchema)
  addSalary(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(salarySchema)) body: SalaryInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addSalary(actor, id, body, meta);
  }

  @RequirePermission('payroll.read')
  @Get('rules')
  rules(@CurrentPrincipal() actor: Principal) {
    return this.service.rules(actor);
  }

  @RequirePermission('payroll.prepare')
  @Post('rules')
  @ApiZodBody(payrollRuleSchema)
  propose(
    @Body(new ZodPipe(payrollRuleSchema)) body: PayrollRuleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.proposeRule(actor, body, meta);
  }

  @RequirePermission('payroll.approve')
  @Post('rules/:id/approval')
  @HttpCode(200)
  approveRule(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideRule(actor, id, 'approve', meta);
  }

  @RequirePermission('payroll.approve')
  @Post('rules/:id/retirement')
  @HttpCode(200)
  retireRule(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decideRule(actor, id, 'retire', meta);
  }

  @RequirePermission('payroll.read')
  @Get('runs')
  runs(
    @Query(new ZodPipe(paginationQuerySchema)) query: PaginationQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.runs(actor, query);
  }

  @RequirePermission('payroll.read')
  @Get('runs/:id')
  run(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.run(actor, id);
  }

  @RequirePermission('payroll.prepare')
  @Post('runs')
  @ApiZodBody(createPayrollRunSchema)
  create(
    @Body(new ZodPipe(createPayrollRunSchema)) body: CreatePayrollRunInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createRun(actor, body, meta);
  }

  @RequirePermission('payroll.prepare')
  @Post('runs/:id/calculation')
  @HttpCode(200)
  @ApiZodBody(payrollActionSchema)
  recalculate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollActionSchema)) body: PayrollActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.recalculate(actor, id, body, meta);
  }

  @RequirePermission('payroll.prepare')
  @Put('lines/:id')
  @ApiZodBody(payrollLineSchema)
  editLine(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollLineSchema)) body: PayrollLineInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.editLine(actor, id, body, meta);
  }

  @RequirePermission('payroll.prepare')
  @Post('runs/:id/submission')
  @HttpCode(200)
  @ApiZodBody(payrollActionSchema)
  submit(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollActionSchema)) body: PayrollActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.submit(actor, id, body, meta);
  }

  @RequirePermission('payroll.approve')
  @Post('runs/:id/approval')
  @HttpCode(200)
  @ApiZodBody(payrollActionSchema)
  approve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollActionSchema)) body: PayrollActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decide(actor, id, body, meta);
  }

  @RequirePermission('payroll.approve')
  @Post('runs/:id/return')
  @HttpCode(200)
  @ApiZodBody(payrollReturnSchema)
  giveBack(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollReturnSchema)) body: PayrollReturnInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.decide(actor, id, body, meta);
  }

  @RequirePermission('payroll.pay')
  @Post('runs/:id/payment')
  @HttpCode(200)
  @ApiZodBody(payrollPaymentSchema)
  pay(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollPaymentSchema)) body: PayrollPaymentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.pay(actor, id, body, meta);
  }

  @RequirePermission('payroll.prepare')
  @Post('runs/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(payrollActionSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(payrollActionSchema)) body: PayrollActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body, meta);
  }

  @RequirePermission('reports.export')
  @Post('runs/:id/export')
  @HttpCode(200)
  export(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    // An export needs both exporting and payroll access.
    return this.service.export(actor, id, meta);
  }
}

@ApiTags('payslips')
@Controller('me/payslips')
export class PayslipsController {
  constructor(private readonly service: PayrollService) {}

  @RequirePermission('shifts.read_own', 'payroll.read')
  @Get()
  list(@CurrentPrincipal() actor: Principal) {
    return this.service.myPayslips(actor);
  }

  @RequirePermission('shifts.read_own', 'payroll.read')
  @Get(':id')
  one(
    @Param('id', ParseUUIDPipe) id: Id,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.payslip(actor, id, meta);
  }
}

@Module({
  controllers: [PayrollController, PayslipsController],
  providers: [HrAccess, PayrollService],
})
export class PayrollModule {}
