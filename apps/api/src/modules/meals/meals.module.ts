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
  activateDietPlanSchema,
  type ActivateDietPlanInput,
  approveMenuSchema,
  type ApproveMenuInput,
  cancelOrderSchema,
  type CancelOrderInput,
  changeOrderSchema,
  type ChangeOrderInput,
  checkScheduleSchema,
  type CheckScheduleInput,
  createDietPlanSchema,
  type CreateDietPlanInput,
  createDietTemplateSchema,
  type CreateDietTemplateInput,
  createIngredientSchema,
  type CreateIngredientInput,
  createRecipeSchema,
  type CreateRecipeInput,
  dateRangeSchema,
  type DateRange,
  dietRequirementQuerySchema,
  type DietRequirementQuery,
  dietReviewSchema,
  type DietReviewInput,
  endDietPlanSchema,
  type EndDietPlanInput,
  foodWasteSchema,
  type FoodWasteInput,
  generateOrdersSchema,
  type GenerateOrdersInput,
  kitchenMovementSchema,
  type KitchenMovementInput,
  kitchenQuerySchema,
  type KitchenQuery,
  kitchenReorderSchema,
  type KitchenReorderInput,
  mealOrderQuerySchema,
  type MealOrderQuery,
  mealTimeSchema,
  type MealTimeInput,
  menuQuerySchema,
  type MenuQuery,
  nutritionAssessmentSchema,
  type NutritionAssessmentInput,
  nutritionEntrySchema,
  type NutritionEntryInput,
  orderActionSchema,
  type OrderActionInput,
  retireScheduleSchema,
  type RetireScheduleInput,
  reviewOrderSchema,
  type ReviewOrderInput,
  safetyCheckSchema,
  type SafetyCheckInput,
  saveMenuSchema,
  type SaveMenuInput,
  serveOrderSchema,
  type ServeOrderInput,
  updateDietPlanSchema,
  type UpdateDietPlanInput,
  updateDietTemplateSchema,
  type UpdateDietTemplateInput,
  updateIngredientSchema,
  type UpdateIngredientInput,
  updateRecipeSchema,
  type UpdateRecipeInput,
} from '@carenest/validation';
import { CurrentPrincipal, Meta, RequirePermission } from '../../common/security/decorators.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { ApiZodBody, ZodPipe } from '../../common/zod.js';
import { CareAccess } from '../care/common.js';
import { Diners } from './diners.js';
import { KitchenService } from './kitchen.service.js';
import { MealsService } from './meals.service.js';
import { NutritionService } from './nutrition.service.js';

type Id = string;

@ApiTags('nutrition')
@Controller('nutrition')
export class NutritionController {
  constructor(private readonly service: NutritionService) {}

  @RequirePermission('diet_requirements.read', 'nutrition.read')
  @Get('requirements')
  requirements(
    @Query(new ZodPipe(dietRequirementQuerySchema)) query: DietRequirementQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.requirements(actor, query);
  }

  @RequirePermission('nutrition.read')
  @Get('residents/:id')
  record(@Param('id', ParseUUIDPipe) id: Id, @CurrentPrincipal() actor: Principal) {
    return this.service.record(actor, id);
  }

  @RequirePermission('nutrition.read', 'nutrition.manage')
  @Get('templates')
  templates(@CurrentPrincipal() actor: Principal) {
    return this.service.templates(actor);
  }

  @RequirePermission('nutrition.manage')
  @Post('templates')
  @ApiZodBody(createDietTemplateSchema)
  createTemplate(
    @Body(new ZodPipe(createDietTemplateSchema)) body: CreateDietTemplateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveTemplate(actor, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Put('templates/:id')
  @ApiZodBody(updateDietTemplateSchema)
  updateTemplate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateDietTemplateSchema)) body: UpdateDietTemplateInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveTemplate(actor, body, meta, id);
  }

  @RequirePermission('meals.serve', 'nutrition.manage')
  @Post('residents/:id/entries')
  @ApiZodBody(nutritionEntrySchema)
  addEntry(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(nutritionEntrySchema)) body: NutritionEntryInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addEntry(actor, id, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Post('residents/:id/assessments')
  @ApiZodBody(nutritionAssessmentSchema)
  assess(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(nutritionAssessmentSchema)) body: NutritionAssessmentInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.assess(actor, id, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Post('residents/:id/plans')
  @ApiZodBody(createDietPlanSchema)
  createPlan(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(createDietPlanSchema)) body: CreateDietPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createPlan(actor, id, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Put('plans/:id')
  @ApiZodBody(updateDietPlanSchema)
  updatePlan(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateDietPlanSchema)) body: UpdateDietPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updatePlan(actor, id, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Post('plans/:id/activation')
  @HttpCode(200)
  @ApiZodBody(activateDietPlanSchema)
  activate(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(activateDietPlanSchema)) body: ActivateDietPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.activate(actor, id, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Post('plans/:id/reviews')
  @ApiZodBody(dietReviewSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(dietReviewSchema)) body: DietReviewInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }

  @RequirePermission('nutrition.manage')
  @Post('plans/:id/ending')
  @HttpCode(200)
  @ApiZodBody(endDietPlanSchema)
  end(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(endDietPlanSchema)) body: EndDietPlanInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.end(actor, id, body, meta);
  }
}

@ApiTags('meals')
@Controller('meals')
export class MealsController {
  constructor(private readonly service: MealsService) {}

  @RequirePermission('meals.read', 'kitchen.manage', 'menus.approve', 'inventory.read')
  @Get('options')
  options(@CurrentPrincipal() actor: Principal) {
    return this.service.options(actor);
  }

  @RequirePermission('meals.read', 'kitchen.manage', 'nutrition.read', 'menus.approve')
  @Get('summary')
  summary(@CurrentPrincipal() actor: Principal) {
    return this.service.summary(actor);
  }

  @RequirePermission('nutrition.read', 'kitchen.manage')
  @Get('report')
  report(
    @Query(new ZodPipe(dateRangeSchema)) query: DateRange,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.report(actor, query);
  }

  @RequirePermission('meals.read', 'kitchen.manage', 'menus.approve')
  @Get('menus')
  menus(
    @Query(new ZodPipe(menuQuerySchema)) query: MenuQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.menus(actor, query);
  }

  @RequirePermission('kitchen.manage')
  @Put('menus')
  @ApiZodBody(saveMenuSchema)
  saveMenu(
    @Body(new ZodPipe(saveMenuSchema)) body: SaveMenuInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.saveMenu(actor, body, meta);
  }

  @RequirePermission('menus.approve')
  @Post('menus/:id/approval')
  @HttpCode(200)
  @ApiZodBody(approveMenuSchema)
  approveMenu(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(approveMenuSchema)) body: ApproveMenuInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.approveMenu(actor, id, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Put('times')
  @ApiZodBody(mealTimeSchema)
  setTime(
    @Body(new ZodPipe(mealTimeSchema)) body: MealTimeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.setTime(actor, body, meta);
  }

  @RequirePermission('meals.read')
  @Get('orders')
  sheet(
    @Query(new ZodPipe(mealOrderQuerySchema)) query: MealOrderQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.sheet(actor, query);
  }

  @RequirePermission('kitchen.manage')
  @Post('orders/generation')
  @HttpCode(200)
  @ApiZodBody(generateOrdersSchema)
  generate(
    @Body(new ZodPipe(generateOrdersSchema)) body: GenerateOrdersInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.generate(actor, body, meta);
  }

  @RequirePermission('kitchen.manage', 'meals.serve', 'nutrition.manage')
  @Put('orders/:id')
  @ApiZodBody(changeOrderSchema)
  change(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(changeOrderSchema)) body: ChangeOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.change(actor, id, body, meta);
  }

  /** The people who may decide that a warned meal is acceptable. */
  @RequirePermission('nutrition.manage', 'allergies.manage')
  @Post('orders/:id/review')
  @HttpCode(200)
  @ApiZodBody(reviewOrderSchema)
  review(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(reviewOrderSchema)) body: ReviewOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.review(actor, id, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Post('orders/:id/preparation')
  @HttpCode(200)
  @ApiZodBody(orderActionSchema)
  prepare(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(orderActionSchema)) body: OrderActionInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.prepare(actor, id, body, meta);
  }

  @RequirePermission('meals.serve')
  @Post('orders/:id/service')
  @HttpCode(200)
  @ApiZodBody(serveOrderSchema)
  serve(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(serveOrderSchema)) body: ServeOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.serve(actor, id, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Post('orders/:id/cancellation')
  @HttpCode(200)
  @ApiZodBody(cancelOrderSchema)
  cancel(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(cancelOrderSchema)) body: CancelOrderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.cancel(actor, id, body, meta);
  }
}

@ApiTags('kitchen')
@Controller('kitchen')
export class KitchenController {
  constructor(private readonly service: KitchenService) {}

  @RequirePermission('meals.read', 'kitchen.manage', 'menus.approve')
  @Get('ingredients')
  ingredients(@CurrentPrincipal() actor: Principal) {
    return this.service.ingredients(actor);
  }

  @RequirePermission('kitchen.manage')
  @Post('ingredients')
  @ApiZodBody(createIngredientSchema)
  createIngredient(
    @Body(new ZodPipe(createIngredientSchema)) body: CreateIngredientInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createIngredient(actor, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Put('ingredients/:id')
  @ApiZodBody(updateIngredientSchema)
  updateIngredient(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateIngredientSchema)) body: UpdateIngredientInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateIngredient(actor, id, body, meta);
  }

  @RequirePermission('meals.read', 'kitchen.manage', 'menus.approve')
  @Get('recipes')
  recipes(@CurrentPrincipal() actor: Principal) {
    return this.service.recipes(actor);
  }

  @RequirePermission('kitchen.manage')
  @Post('recipes')
  @ApiZodBody(createRecipeSchema)
  createRecipe(
    @Body(new ZodPipe(createRecipeSchema)) body: CreateRecipeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.createRecipe(actor, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Put('recipes/:id')
  @ApiZodBody(updateRecipeSchema)
  updateRecipe(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(updateRecipeSchema)) body: UpdateRecipeInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.updateRecipe(actor, id, body, meta);
  }

  @RequirePermission('kitchen.manage', 'inventory.read')
  @Get('stock')
  stock(
    @Query(new ZodPipe(kitchenQuerySchema)) query: KitchenQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.stock(actor, query.facilityId);
  }

  @RequirePermission('kitchen.manage')
  @Post('stock/movements')
  @ApiZodBody(kitchenMovementSchema)
  move(
    @Body(new ZodPipe(kitchenMovementSchema)) body: KitchenMovementInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.move(actor, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Put('stock/reorder-level')
  @ApiZodBody(kitchenReorderSchema)
  reorderLevel(
    @Body(new ZodPipe(kitchenReorderSchema)) body: KitchenReorderInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.reorderLevel(actor, body, meta);
  }

  @RequirePermission('kitchen.manage', 'inventory.read')
  @Get('log')
  log(
    @Query(new ZodPipe(kitchenQuerySchema)) query: KitchenQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.log(actor, query.facilityId);
  }

  @RequirePermission('kitchen.manage')
  @Post('waste')
  @ApiZodBody(foodWasteSchema)
  waste(
    @Body(new ZodPipe(foodWasteSchema)) body: FoodWasteInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.waste(actor, body, meta);
  }

  @RequirePermission('kitchen.manage', 'meals.read')
  @Get('safety')
  safety(
    @Query(new ZodPipe(kitchenQuerySchema)) query: KitchenQuery,
    @CurrentPrincipal() actor: Principal,
  ) {
    return this.service.safety(actor, query.facilityId);
  }

  @RequirePermission('kitchen.manage')
  @Post('safety/schedules')
  @ApiZodBody(checkScheduleSchema)
  addSchedule(
    @Body(new ZodPipe(checkScheduleSchema)) body: CheckScheduleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.addSchedule(actor, body, meta);
  }

  @RequirePermission('kitchen.manage')
  @Post('safety/schedules/:id/retirement')
  @HttpCode(200)
  @ApiZodBody(retireScheduleSchema)
  retireSchedule(
    @Param('id', ParseUUIDPipe) id: Id,
    @Body(new ZodPipe(retireScheduleSchema)) body: RetireScheduleInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.retireSchedule(actor, id, body.version, meta);
  }

  @RequirePermission('kitchen.manage')
  @Post('safety/checks')
  @ApiZodBody(safetyCheckSchema)
  check(
    @Body(new ZodPipe(safetyCheckSchema)) body: SafetyCheckInput,
    @CurrentPrincipal() actor: Principal,
    @Meta() meta: RequestMeta,
  ) {
    return this.service.check(actor, body, meta);
  }
}

@Module({
  controllers: [NutritionController, MealsController, KitchenController],
  providers: [CareAccess, Diners, NutritionService, MealsService, KitchenService],
})
export class MealsModule {}
