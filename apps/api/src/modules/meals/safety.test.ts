import { describe, expect, it } from 'vitest';
import { bodyMassIndex, mealWarnings, sameWarnings, withinLimits } from './safety.js';

const dish = {
  name: 'Fictional curry',
  ingredients: [{ name: 'Fictional sauce', allergens: ['Peanut'] }],
  textures: ['REGULAR'],
  dietTypes: ['VEGETARIAN'],
};

describe('meal warnings', () => {
  it('names an allergy found in an ingredient or its allergens', () => {
    expect(mealWarnings(dish, { allergies: ['peanut', 'Shellfish'], plan: null })).toEqual([
      'Recorded allergy: peanut',
    ]);
  });

  it('checks the avoid list, texture and diet against an active plan', () => {
    const plan = {
      texture: 'PUREED',
      dietTypes: ['LOW_SALT', 'VEGETARIAN'],
      avoid: ['curry'],
    };
    expect(mealWarnings(dish, { allergies: [], plan })).toEqual([
      'Not available in the prescribed texture: Pureed',
      'Not marked suitable for: Low salt',
      'On the avoid list: curry',
    ]);
  });

  it('is silent without a match, which says nothing about safety', () => {
    expect(mealWarnings(dish, { allergies: ['Egg'], plan: null })).toEqual([]);
  });

  it('treats a review as covering exactly the same warnings', () => {
    expect(sameWarnings(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameWarnings(['a'], ['a', 'b'])).toBe(false);
  });
});

describe('measurements', () => {
  it('computes body mass index only from both measurements', () => {
    expect(bodyMassIndex(60, 160)).toBe(23.4);
    expect(bodyMassIndex(60, null)).toBeNull();
  });

  it('includes the limits themselves', () => {
    const limits = { minimum: 0, maximum: 5 };
    expect([-0.1, 0, 5, 5.1].map((value) => withinLimits(value, limits))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(withinLimits(999, { minimum: 75, maximum: null })).toBe(true);
  });
});
