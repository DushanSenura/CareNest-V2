import type { AllergyWarning } from './clinical.js';
import type { Named } from './residents.js';

export interface NutritionAssessmentEntry {
  id: string;
  assessedOn: string;
  weightKg: number | null;
  heightCm: number | null;
  bmi: number | null;
  appetite: string;
  risk: 'LOW' | 'MEDIUM' | 'HIGH';
  swallowing: string | null;
  findings: string;
  goals: string | null;
  nextDueOn: string | null;
  assessedBy: string;
}

export interface DietPlanEntry {
  id: string;
  status: 'DRAFT' | 'ACTIVE' | 'SUPERSEDED' | 'ENDED';
  texture: string;
  fluids: string;
  dietTypes: string[];
  avoid: string[];
  preferences: string | null;
  instructions: string | null;
  goals: string | null;
  fluidTargetMl: number | null;
  startsOn: string;
  reviewOn: string;
  author: string;
  approved: { by: string; at: string } | null;
  endNote: string | null;
  reviews: { id: string; note: string; nextReviewOn: string; by: string; at: string }[];
  version: number;
}

export interface NutritionRecord {
  resident: Named;
  /** The free text recorded on the resident's profile. */
  profileNote: string | null;
  plans: DietPlanEntry[];
  assessments: NutritionAssessmentEntry[];
  weights: { takenOn: string; kilograms: number; source: 'ASSESSMENT' | 'VITALS' }[];
  /** Meals served in the last seven days. */
  intake: { meals: number; averagePercent: number | null; fluidMl: number; missed: number };
}

/** What the kitchen and carers need to serve someone safely, and nothing more. */
export interface DietRequirement {
  id: string;
  resident: Named;
  facility: Named;
  room: string | null;
  profileNote: string | null;
  plan: {
    texture: string;
    fluids: string;
    dietTypes: string[];
    avoid: string[];
    preferences: string | null;
    instructions: string | null;
    reviewOn: string;
    reviewDue: boolean;
  } | null;
  allergies: AllergyWarning;
}

export interface IngredientEntry {
  id: string;
  name: string;
  unit: string;
  allergens: string[];
  active: boolean;
  version: number;
}

export interface RecipeEntry {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  portions: number;
  textures: string[];
  dietTypes: string[];
  ingredients: { ingredientId: string; name: string; unit: string; quantity: number }[];
  allergens: string[];
  active: boolean;
  version: number;
}

export interface MenuDay {
  id: string | null;
  date: string;
  status: 'NONE' | 'DRAFT' | 'APPROVED';
  items: { period: string; recipe: Named; isDefault: boolean; allergens: string[] }[];
  editedBy: string | null;
  approvedBy: string | null;
  mayApprove: boolean;
  version: number;
}

export interface MealOrderEntry {
  id: string;
  resident: Named;
  room: string | null;
  recipe: Named;
  status: 'ORDERED' | 'PREPARED' | 'DELIVERED' | 'MISSED' | 'CANCELLED';
  texture: string | null;
  fluids: string | null;
  warnings: string[];
  /** Set once a qualified person has accepted the warnings. */
  review: { by: string; note: string } | null;
  note: string | null;
  intakePercent: number | null;
  fluidMl: number | null;
  missedReason: string | null;
  servedBy: string | null;
  version: number;
}

export interface MealSheet {
  date: string;
  period: string;
  menu: 'NONE' | 'DRAFT' | 'APPROVED';
  choices: Named[];
  orders: MealOrderEntry[];
  /** Ingredient quantities for the orders not yet cancelled. */
  requirements: { ingredient: string; unit: string; needed: number; available: number }[];
}

export interface KitchenStockEntry {
  ingredient: { id: string; name: string; unit: string };
  facility: Named;
  quantity: number;
  reorderLevel: number | null;
  low: boolean;
  /** The earliest expiry recorded on a receipt still within it or past it. */
  earliestExpiry: string | null;
}

export interface KitchenLog {
  movements: {
    id: string;
    ingredient: string;
    unit: string;
    kind: string;
    quantity: number;
    balanceAfter: number;
    reason: string | null;
    by: string;
    at: string;
  }[];
  waste: {
    id: string;
    date: string;
    period: string | null;
    description: string;
    kilograms: number;
    reason: string;
    by: string;
  }[];
}

export interface FoodSafety {
  schedules: {
    id: string;
    facility: Named;
    name: string;
    kind: string;
    frequency: 'DAILY' | 'WEEKLY';
    minimum: number | null;
    maximum: number | null;
    due: boolean;
    version: number;
  }[];
  checks: {
    id: string;
    facility: Named;
    kind: string;
    subject: string;
    reading: number | null;
    passed: boolean;
    action: string | null;
    by: string;
    at: string;
  }[];
}

export interface MealSummary {
  today: { ordered: number; prepared: number; delivered: number; missed: number } | null;
  diets: {
    withPlan: number;
    withoutPlan: number;
    reviewDue: number;
    assessmentsDue: number;
    highRisk: number;
  } | null;
  warnings: number | null;
  stockLow: number | null;
  checksDue: number | null;
  menusToApprove: number | null;
}

export interface MealReport {
  from: string;
  to: string;
  meals: { delivered: number; missed: number; averageIntake: number | null };
  wasteKilograms: number | null;
  safety: { checks: number; failed: number } | null;
}

export interface MealOptions {
  facilities: (Named & { today: string })[];
}
