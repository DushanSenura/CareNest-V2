/**
 * Pure meal safety rules. They compare names recorded by people: they do not know what is really in
 * a dish, and the absence of a warning is never evidence that a meal is safe. Nothing is ever
 * substituted automatically.
 */
import { allergyMatches } from '../medication/safety.js';

export interface Dish {
  name: string;
  ingredients: { name: string; allergens: string[] }[];
  textures: string[];
  dietTypes: string[];
}

export interface Diner {
  /** Recorded substances that are not medication allergies. */
  allergies: string[];
  plan: { texture: string; dietTypes: string[]; avoid: string[]; intolerances?: string[] } | null;
}

const words = (value: string) =>
  value
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^./, (first) => first.toUpperCase());

export function mealWarnings(dish: Dish, diner: Diner): string[] {
  const contents = {
    name: dish.name,
    ingredients: dish.ingredients.flatMap((item) => [item.name, ...item.allergens]),
  };
  const warnings = allergyMatches(contents, diner.allergies).map(
    (substance) => `Recorded allergy: ${substance}`,
  );
  const { plan } = diner;
  if (plan) {
    warnings.push(
      ...allergyMatches(contents, plan.avoid).map((food) => `On the avoid list: ${food}`),
    );
    warnings.push(
      ...allergyMatches(contents, plan.intolerances ?? []).map(
        (food) => `Recorded intolerance: ${food}`,
      ),
    );
    if (!dish.textures.includes(plan.texture)) {
      warnings.push(`Not available in the prescribed texture: ${words(plan.texture)}`);
    }
    warnings.push(
      ...plan.dietTypes
        .filter((diet) => !dish.dietTypes.includes(diet))
        .map((diet) => `Not marked suitable for: ${words(diet)}`),
    );
  }
  return [...new Set(warnings)].map((warning) => warning.slice(0, 300)).sort();
}

/** A review covers exactly the warnings that were shown to the reviewer. */
export const sameWarnings = (a: string[], b: string[]) =>
  a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

export const bodyMassIndex = (weightKg: number | null, heightCm: number | null) =>
  weightKg && heightCm ? Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10 : null;

/** Whether a reading is inside the limits a check was set up with. */
export const withinLimits = (
  reading: number,
  limits: { minimum: number | null; maximum: number | null },
) =>
  (limits.minimum === null || reading >= limits.minimum) &&
  (limits.maximum === null || reading <= limits.maximum);
