import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const version = z.number().int().min(1);
const required = (max: number) => z.string().trim().min(1, 'Required').max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || null)
    .nullish();
const date = z.iso.date('Enter a date');
const optionalDate = z.union([z.literal('').transform(() => null), z.iso.date()]).nullish();
const twoDecimals = (value: number) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
const quantity = z.coerce
  .number('Enter a number')
  .positive('Enter more than zero')
  .max(1_000_000)
  .refine(twoDecimals, 'Use at most two decimal places');
const optionalNumber = (min: number, max: number) =>
  z
    .union([
      z.literal('').transform(() => null),
      z.coerce
        .number('Enter a number')
        .min(min, `At least ${min}`)
        .max(max, `At most ${max}`)
        .refine(twoDecimals, 'Use at most two decimal places'),
    ])
    .nullish();
const words = z.array(required(120)).max(30);
/** A figure the professional types in, or nothing. None is ever calculated. */
const target = (min: number, max: number) =>
  z
    .union([
      z.literal('').transform(() => null),
      z.coerce.number('Enter a number').int().min(min).max(max),
    ])
    .nullish();
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time as HH:MM');

export const APPETITES = ['GOOD', 'FAIR', 'POOR'] as const;
export const NUTRITION_RISKS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const FOOD_TEXTURES = ['REGULAR', 'SOFT', 'MINCED', 'PUREED', 'LIQUID'] as const;
export const FLUID_THICKNESSES = [
  'THIN',
  'SLIGHTLY_THICK',
  'MILDLY_THICK',
  'MODERATELY_THICK',
  'EXTREMELY_THICK',
] as const;
export const DIET_TYPES = [
  'DIABETIC',
  'LOW_SALT',
  'LOW_FAT',
  'HIGH_PROTEIN',
  'HIGH_ENERGY',
  'VEGETARIAN',
  'VEGAN',
  'HALAL',
] as const;
export const MEAL_PERIODS = [
  'BREAKFAST',
  'MORNING_SNACK',
  'LUNCH',
  'AFTERNOON_SNACK',
  'DINNER',
  'SNACK',
] as const;
/** `SNACK` covers anything outside the named meals. */
export const mealPeriodLabel = (period: string) =>
  period === 'SNACK'
    ? 'Other snack or extra meal'
    : period.charAt(0) + period.slice(1).toLowerCase().replace('_', ' ');
export const FEEDING_ASSISTANCE = [
  'INDEPENDENT',
  'REQUIRES_SUPERVISION',
  'PARTIAL_ASSISTANCE',
  'FULL_ASSISTANCE',
] as const;
export const NUTRITION_ENTRY_KINDS = ['FOOD', 'FLUID', 'OBSERVATION'] as const;
export const MEAL_ORDER_STATUSES = [
  'ORDERED',
  'PREPARED',
  'DELIVERED',
  'MISSED',
  'CANCELLED',
] as const;
export const SAFETY_CHECK_KINDS = [
  'TEMPERATURE',
  'CLEANING',
  'HYGIENE',
  'DELIVERY',
  'OTHER',
] as const;
export const CHECK_FREQUENCIES = ['DAILY', 'WEEKLY'] as const;
export const KITCHEN_MOVEMENT_KINDS = ['RECEIVED', 'USED', 'WASTED', 'ADJUSTMENT'] as const;

// Nutrition

export const nutritionAssessmentSchema = z
  .strictObject({
    assessedOn: date,
    weightKg: optionalNumber(1, 400),
    heightCm: optionalNumber(30, 250),
    appetite: z.enum(APPETITES),
    risk: z.enum(NUTRITION_RISKS),
    swallowing: optionalText(1000),
    findings: required(4000),
    goals: optionalText(2000),
    nextDueOn: optionalDate,
  })
  .refine((value) => !value.nextDueOn || value.nextDueOn > value.assessedOn, {
    path: ['nextDueOn'],
    message: 'This must be after the assessment date',
  });

const dietShape = {
  texture: z.enum(FOOD_TEXTURES),
  fluids: z.enum(FLUID_THICKNESSES),
  dietTypes: z.array(z.enum(DIET_TYPES)).max(DIET_TYPES.length),
  /** Foods or ingredients that must not be served. */
  avoid: words,
  preferences: optionalText(2000),
  instructions: optionalText(2000),
  goals: optionalText(2000),
  fluidTargetMl: target(250, 5000),
  intolerances: words.default([]),
  culturalRequirements: optionalText(1000),
  feedingAssistance: z
    .union([z.literal('').transform(() => null), z.enum(FEEDING_ASSISTANCE)])
    .nullish(),
  calorieTarget: target(500, 6000),
  proteinTargetG: target(10, 400),
  nutrientTargets: optionalText(1000),
  startsOn: date,
  reviewOn: date,
};
const dietDates = (value: { startsOn: string; reviewOn: string }) =>
  value.reviewOn > value.startsOn;
const DIET_DATES = { path: ['reviewOn'], message: 'This must be after the start date' };
export const createDietPlanSchema = z.strictObject(dietShape).refine(dietDates, DIET_DATES);
export const updateDietPlanSchema = z
  .strictObject({ ...dietShape, version })
  .refine(dietDates, DIET_DATES);
export const activateDietPlanSchema = z.strictObject({ version });
export const endDietPlanSchema = z.strictObject({ note: required(1000), version });
export const dietReviewSchema = z.strictObject({
  note: required(2000),
  nextReviewOn: date,
  version,
});

export const dietRequirementQuerySchema = paginationQuerySchema.extend({
  facilityId: id.optional(),
  attention: z.enum(['no-plan', 'review']).optional(),
});

const templateShape = {
  name: required(160),
  texture: dietShape.texture,
  fluids: dietShape.fluids,
  dietTypes: dietShape.dietTypes,
  instructions: dietShape.instructions,
  goals: dietShape.goals,
  fluidTargetMl: dietShape.fluidTargetMl,
  calorieTarget: dietShape.calorieTarget,
  proteinTargetG: dietShape.proteinTargetG,
};
export const createDietTemplateSchema = z.strictObject(templateShape);
export const updateDietTemplateSchema = z.strictObject({
  ...templateShape,
  active: z.boolean(),
  version,
});

export const nutritionEntrySchema = z
  .strictObject({
    kind: z.enum(NUTRITION_ENTRY_KINDS),
    occurredOn: date,
    occurredTime: clock,
    detail: required(1000),
    fluidMl: target(0, 3000),
  })
  .refine((value) => value.kind !== 'FLUID' || typeof value.fluidMl === 'number', {
    path: ['fluidMl'],
    message: 'Enter how much was taken',
  });

// Recipes and ingredients

const ingredientShape = { name: required(120), unit: required(30), allergens: words };
export const createIngredientSchema = z.strictObject(ingredientShape);
export const updateIngredientSchema = z.strictObject({
  ...ingredientShape,
  active: z.boolean(),
  version,
});

const recipeShape = {
  name: required(160),
  description: optionalText(1000),
  instructions: optionalText(4000),
  portions: z.coerce.number('Enter a number').int().min(1).max(1000),
  /** Textures this dish can safely be served as. */
  textures: z.array(z.enum(FOOD_TEXTURES)).min(1, 'Choose at least one texture'),
  /** Diets this dish is suitable for. */
  dietTypes: z.array(z.enum(DIET_TYPES)),
  ingredients: z
    .array(z.strictObject({ ingredientId: id, quantity }))
    .min(1, 'List the ingredients')
    .max(40),
};
export const createRecipeSchema = z.strictObject(recipeShape);
export const updateRecipeSchema = z.strictObject({
  ...recipeShape,
  active: z.boolean(),
  version,
});

// Menus and meals

export const saveMenuSchema = z.strictObject({
  facilityId: id,
  menuDate: date,
  items: z
    .array(
      z.strictObject({
        period: z.enum(MEAL_PERIODS),
        recipeId: id,
        /** The dish ordered for residents who have not chosen another. */
        isDefault: z.boolean(),
      }),
    )
    .max(60),
  /** Zero when the day has no menu yet. */
  version: z.number().int().min(0),
});
export const approveMenuSchema = z.strictObject({ version });
export const menuQuerySchema = z
  .strictObject({ facilityId: id, from: date, to: date })
  .refine(
    (value) =>
      value.to >= value.from && Date.parse(value.to) - Date.parse(value.from) <= 31 * 86_400_000,
    { path: ['to'], message: 'Choose at most 31 days' },
  );

const mealSlot = { facilityId: id, mealDate: date, period: z.enum(MEAL_PERIODS) };
export const generateOrdersSchema = z.strictObject(mealSlot);
export const mealOrderQuerySchema = z.strictObject({
  facilityId: id.optional(),
  mealDate: date,
  period: z.enum(MEAL_PERIODS),
});
export const changeOrderSchema = z.strictObject({
  recipeId: id,
  note: optionalText(500),
  version,
});
export const reviewOrderSchema = z.strictObject({ note: required(1000), version });
export const orderActionSchema = z.strictObject({ version });
export const cancelOrderSchema = z.strictObject({ reason: required(500), version });
export const serveOrderSchema = z
  .strictObject({
    delivered: z.boolean(),
    /** Declined by the resident; only with a meal that was not delivered. */
    refused: z.boolean().default(false),
    intakePercent: z
      .union([
        z.literal('').transform(() => null),
        z.coerce.number('Enter a number').int().min(0).max(100),
      ])
      .nullish(),
    fluidMl: z
      .union([
        z.literal('').transform(() => null),
        z.coerce.number('Enter a number').int().min(0).max(3000),
      ])
      .nullish(),
    missedReason: optionalText(500),
    version,
  })
  .refine((value) => value.delivered || !!value.missedReason, {
    path: ['missedReason'],
    message: 'Say why the meal was missed',
  })
  .refine((value) => !value.delivered || !value.refused, {
    path: ['refused'],
    message: 'A delivered meal was not refused',
  });

export const mealTimeSchema = z
  .strictObject({
    facilityId: id,
    period: z.enum(MEAL_PERIODS),
    prepareBy: clock,
    serveAt: clock,
  })
  .refine((value) => value.prepareBy <= value.serveAt, {
    path: ['serveAt'],
    message: 'Serving cannot be before the meal is ready',
  });

// Kitchen stock, waste and safety

export const kitchenMovementSchema = z
  .strictObject({
    facilityId: id,
    ingredientId: id,
    kind: z.enum(KITCHEN_MOVEMENT_KINDS),
    quantity,
    /** An adjustment can add or remove stock. */
    increase: z.boolean().default(false),
    expiresOn: optionalDate,
    reason: optionalText(500),
  })
  .refine((value) => value.kind === 'RECEIVED' || !!value.reason, {
    path: ['reason'],
    message: 'Give a reason',
  });
export const kitchenReorderSchema = z.strictObject({
  facilityId: id,
  ingredientId: id,
  reorderLevel: z.coerce
    .number('Enter a number')
    .min(0)
    .max(1_000_000)
    .refine(twoDecimals, 'Use at most two decimal places'),
});
export const foodWasteSchema = z.strictObject({
  facilityId: id,
  wasteDate: date,
  period: z.union([z.literal('').transform(() => null), z.enum(MEAL_PERIODS)]).nullish(),
  description: required(300),
  kilograms: quantity,
  reason: required(500),
});
export const checkScheduleSchema = z
  .strictObject({
    facilityId: id,
    name: required(160),
    kind: z.enum(SAFETY_CHECK_KINDS),
    frequency: z.enum(CHECK_FREQUENCIES),
    minimum: optionalNumber(-100, 300),
    maximum: optionalNumber(-100, 300),
  })
  .refine(
    (value) =>
      typeof value.minimum !== 'number' ||
      typeof value.maximum !== 'number' ||
      value.minimum < value.maximum,
    { path: ['maximum'], message: 'This must be above the minimum' },
  );
export const retireScheduleSchema = z.strictObject({ version });
export const safetyCheckSchema = z.strictObject({
  facilityId: id,
  scheduleId: z.union([z.literal('').transform(() => null), id]).nullish(),
  kind: z.enum(SAFETY_CHECK_KINDS),
  subject: required(160),
  reading: optionalNumber(-100, 300),
  passed: z.boolean(),
  action: optionalText(1000),
});
export const kitchenQuerySchema = z.strictObject({ facilityId: id.optional() });

export type NutritionAssessmentInput = z.output<typeof nutritionAssessmentSchema>;
export type CreateDietPlanInput = z.output<typeof createDietPlanSchema>;
export type UpdateDietPlanInput = z.output<typeof updateDietPlanSchema>;
export type ActivateDietPlanInput = z.output<typeof activateDietPlanSchema>;
export type EndDietPlanInput = z.output<typeof endDietPlanSchema>;
export type DietReviewInput = z.output<typeof dietReviewSchema>;
export type DietRequirementQuery = z.output<typeof dietRequirementQuerySchema>;
export type CreateIngredientInput = z.output<typeof createIngredientSchema>;
export type UpdateIngredientInput = z.output<typeof updateIngredientSchema>;
export type CreateRecipeInput = z.output<typeof createRecipeSchema>;
export type UpdateRecipeInput = z.output<typeof updateRecipeSchema>;
export type SaveMenuInput = z.output<typeof saveMenuSchema>;
export type ApproveMenuInput = z.output<typeof approveMenuSchema>;
export type MenuQuery = z.output<typeof menuQuerySchema>;
export type GenerateOrdersInput = z.output<typeof generateOrdersSchema>;
export type MealOrderQuery = z.output<typeof mealOrderQuerySchema>;
export type ChangeOrderInput = z.output<typeof changeOrderSchema>;
export type ReviewOrderInput = z.output<typeof reviewOrderSchema>;
export type OrderActionInput = z.output<typeof orderActionSchema>;
export type CancelOrderInput = z.output<typeof cancelOrderSchema>;
export type ServeOrderInput = z.output<typeof serveOrderSchema>;
export type CreateDietTemplateInput = z.output<typeof createDietTemplateSchema>;
export type UpdateDietTemplateInput = z.output<typeof updateDietTemplateSchema>;
export type NutritionEntryInput = z.output<typeof nutritionEntrySchema>;
export type MealTimeInput = z.output<typeof mealTimeSchema>;
export type KitchenMovementInput = z.output<typeof kitchenMovementSchema>;
export type KitchenReorderInput = z.output<typeof kitchenReorderSchema>;
export type FoodWasteInput = z.output<typeof foodWasteSchema>;
export type CheckScheduleInput = z.output<typeof checkScheduleSchema>;
export type RetireScheduleInput = z.output<typeof retireScheduleSchema>;
export type SafetyCheckInput = z.output<typeof safetyCheckSchema>;
export type KitchenQuery = z.output<typeof kitchenQuerySchema>;
