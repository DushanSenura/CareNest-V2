/** Ingredients, recipes, kitchen stock, food waste and food safety records. */
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  FoodSafety,
  IngredientEntry,
  KitchenLog,
  KitchenStockEntry,
  RecipeEntry,
} from '@carenest/types';
import type {
  CheckScheduleInput,
  CreateIngredientInput,
  CreateRecipeInput,
  FoodWasteInput,
  KitchenMovementInput,
  KitchenReorderInput,
  SafetyCheckInput,
  UpdateIngredientInput,
  UpdateRecipeInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays, todayIn } from '../accommodation/state.js';
import { CareAccess, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { lock, organizationOf, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { withinLimits } from './safety.js';

const amount = (value: Prisma.Decimal | null) => (value === null ? null : Number(value));
const unique = (values: string[]) => [...new Set(values)].sort();

export const recipeInclude = {
  ingredients: { include: { ingredient: true } },
} satisfies Prisma.RecipeInclude;
export type RecipeRow = Prisma.RecipeGetPayload<{ include: typeof recipeInclude }>;
export const recipeAllergens = (row: RecipeRow) =>
  unique(row.ingredients.flatMap((line) => line.ingredient.allergens));

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
  ) {}

  private record(
    actor: Principal,
    action: string,
    id: string,
    place: { organizationId: string; facilityId: string },
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
    metadata?: Record<string, string | null>,
  ) {
    return this.access.record(actor, action, 'kitchen', id, place, meta, tx, metadata, 'KITCHEN');
  }

  /** Recipes and ingredients belong to the organization, not to one facility. */
  private catalogue(actor: Principal) {
    const organizationId = organizationOf(actor);
    return { organizationId, facilityId: actor.scope.facilityId ?? null };
  }

  private recordCatalogue(
    actor: Principal,
    action: string,
    id: string,
    meta: RequestMeta,
    tx: Prisma.TransactionClient,
  ) {
    const { organizationId, facilityId } = this.catalogue(actor);
    return this.access.record(
      actor,
      action,
      'kitchen',
      id,
      // An organization-wide change names no facility.
      { organizationId, facilityId: facilityId as string },
      meta,
      tx,
      undefined,
      'KITCHEN',
    );
  }

  // Ingredients and recipes

  async ingredients(actor: Principal): Promise<IngredientEntry[]> {
    const rows = await this.prisma.ingredient.findMany({
      where: { organizationId: organizationOf(actor) },
      orderBy: { name: 'asc' },
      take: 1000,
    });
    return rows.map(({ id, name, unit, allergens, active, version }) => ({
      id,
      name,
      unit,
      allergens,
      active,
      version,
    }));
  }

  async createIngredient(actor: Principal, input: CreateIngredientInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.ingredient.create({
        data: { ...input, organizationId: organizationOf(actor) },
      });
      await this.recordCatalogue(actor, 'ingredient.created', row.id, meta, tx);
      return { id: row.id };
    });
  }

  async updateIngredient(
    actor: Principal,
    id: string,
    { version, ...input }: UpdateIngredientInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const where = { id, organizationId: organizationOf(actor) };
      const found = await tx.ingredient.findFirst({ where });
      if (!found) throw new NotFoundException('Ingredient not found.');
      // Stock quantities would silently change meaning.
      if (
        found.unit !== input.unit &&
        ((await tx.kitchenStock.count({ where: { ingredientId: id } })) > 0 ||
          (await tx.recipeIngredient.count({ where: { ingredientId: id } })) > 0)
      ) {
        throw rule('UNIT_IN_USE', 'The unit is used by stock or recipes and cannot change.');
      }
      const changed = await tx.ingredient.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.recordCatalogue(actor, 'ingredient.updated', id, meta, tx);
    });
  }

  async recipes(actor: Principal): Promise<RecipeEntry[]> {
    const rows = await this.prisma.recipe.findMany({
      where: { organizationId: organizationOf(actor) },
      include: recipeInclude,
      orderBy: { name: 'asc' },
      take: 500,
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      instructions: row.instructions,
      portions: row.portions,
      textures: row.textures,
      dietTypes: row.dietTypes,
      ingredients: row.ingredients
        .map((line) => ({
          ingredientId: line.ingredientId,
          name: line.ingredient.name,
          unit: line.ingredient.unit,
          quantity: Number(line.quantity),
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      allergens: recipeAllergens(row),
      active: row.active,
      version: row.version,
    }));
  }

  private async assertIngredients(
    tx: Prisma.TransactionClient,
    organizationId: string,
    lines: CreateRecipeInput['ingredients'],
  ) {
    const ids = lines.map((line) => line.ingredientId);
    if (new Set(ids).size !== ids.length) {
      throw invalid('ingredients', 'List each ingredient once.');
    }
    const found = await tx.ingredient.count({ where: { id: { in: ids }, organizationId } });
    if (found !== ids.length) throw invalid('ingredients', 'Choose ingredients from the list.');
  }

  async createRecipe(
    actor: Principal,
    { ingredients, ...input }: CreateRecipeInput,
    meta: RequestMeta,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      await this.assertIngredients(tx, organizationId, ingredients);
      const row = await tx.recipe.create({
        data: { ...input, organizationId, ingredients: { create: ingredients } },
      });
      await this.recordCatalogue(actor, 'recipe.created', row.id, meta, tx);
      return { id: row.id };
    });
  }

  async updateRecipe(
    actor: Principal,
    id: string,
    { version, ingredients, ...input }: UpdateRecipeInput,
    meta: RequestMeta,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const organizationId = organizationOf(actor);
      if (!(await tx.recipe.findFirst({ where: { id, organizationId } }))) {
        throw new NotFoundException('Recipe not found.');
      }
      await this.assertIngredients(tx, organizationId, ingredients);
      const changed = await tx.recipe.updateMany({
        where: { id, version },
        data: { ...input, version: { increment: 1 } },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
      await tx.recipeIngredient.createMany({
        data: ingredients.map((line) => ({ ...line, recipeId: id })),
      });
      // A changed dish needs approval again wherever it is still to be served.
      await tx.menu.updateMany({
        where: {
          status: 'APPROVED',
          menuDate: { gte: toDate(todayIn('UTC')) },
          items: { some: { recipeId: id } },
        },
        data: { status: 'DRAFT', approvedById: null, approvedAt: null, version: { increment: 1 } },
      });
      await this.recordCatalogue(actor, 'recipe.updated', id, meta, tx);
    });
  }

  // Stock and waste

  /** The facilities a request covers: the one named, or every one in reach. */
  private async places(actor: Principal, facilityId?: string) {
    return facilityId
      ? [await ownFacility(this.prisma, actor, facilityId)]
      : ownFacilities(this.prisma, actor);
  }

  async stock(actor: Principal, facilityId?: string): Promise<KitchenStockEntry[]> {
    const places = await this.places(actor, facilityId);
    const rows = await this.prisma.kitchenStock.findMany({
      where: { facilityId: { in: places.map((place) => place.id) } },
      include: {
        ingredient: true,
        facility: { select: { id: true, name: true } },
        movements: {
          where: { kind: 'RECEIVED', expiresOn: { not: null } },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
      orderBy: [{ facility: { name: 'asc' } }, { ingredient: { name: 'asc' } }],
    });
    return rows.map((row) => {
      const quantity = Number(row.quantity);
      const reorderLevel = amount(row.reorderLevel);
      // Without batch tracking, the earliest recent receipt date is a prompt to look, not a count.
      const dates = quantity > 0 ? row.movements.map((m) => fromDate(m.expiresOn!)).sort() : [];
      return {
        ingredient: {
          id: row.ingredient.id,
          name: row.ingredient.name,
          unit: row.ingredient.unit,
        },
        facility: row.facility,
        quantity,
        reorderLevel,
        low: reorderLevel !== null && quantity <= reorderLevel,
        earliestExpiry: dates[0] ?? null,
      };
    });
  }

  private async shelf(
    tx: Prisma.TransactionClient,
    actor: Principal,
    facilityId: string,
    ingredientId: string,
  ) {
    const place = await ownFacility(tx, actor, facilityId);
    const ingredient = await tx.ingredient.findFirst({
      where: { id: ingredientId, organizationId: place.organizationId },
    });
    if (!ingredient) throw new NotFoundException('Ingredient not found.');
    await lock(tx, `kitchen.${facilityId}.${ingredientId}`);
    const row = await tx.kitchenStock.findUnique({
      where: { facilityId_ingredientId: { facilityId, ingredientId } },
    });
    return { place, row };
  }

  async move(actor: Principal, input: KitchenMovementInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.shelf(tx, actor, input.facilityId, input.ingredientId);
      if (input.expiresOn && input.kind === 'RECEIVED' && input.expiresOn < place.today) {
        throw invalid('expiresOn', 'Expired food cannot be received.');
      }
      const adds = input.kind === 'RECEIVED' || (input.kind === 'ADJUSTMENT' && input.increase);
      const change = new Prisma.Decimal(input.quantity).mul(adds ? 1 : -1);
      const balance = (row?.quantity ?? new Prisma.Decimal(0)).add(change);
      if (balance.isNegative()) {
        throw rule('INSUFFICIENT_STOCK', 'There is not that much in stock.');
      }
      const stock = row
        ? await tx.kitchenStock.update({ where: { id: row.id }, data: { quantity: balance } })
        : await tx.kitchenStock.create({
            data: {
              organizationId: place.organizationId,
              facilityId: place.id,
              ingredientId: input.ingredientId,
              quantity: balance,
            },
          });
      await tx.kitchenMovement.create({
        data: {
          stockId: stock.id,
          kind: input.kind,
          quantity: change,
          balanceAfter: balance,
          expiresOn: input.kind === 'RECEIVED' && input.expiresOn ? toDate(input.expiresOn) : null,
          reason: input.reason ?? null,
          userId: actor.userId,
        },
      });
      await this.record(
        actor,
        'kitchen_stock.moved',
        stock.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
        { kind: input.kind },
      );
      return { quantity: Number(balance) };
    });
  }

  async reorderLevel(actor: Principal, input: KitchenReorderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { place, row } = await this.shelf(tx, actor, input.facilityId, input.ingredientId);
      const stock = await tx.kitchenStock.upsert({
        where: {
          facilityId_ingredientId: { facilityId: place.id, ingredientId: input.ingredientId },
        },
        create: {
          organizationId: place.organizationId,
          facilityId: place.id,
          ingredientId: input.ingredientId,
          quantity: row?.quantity ?? 0,
          reorderLevel: input.reorderLevel,
        },
        update: { reorderLevel: input.reorderLevel },
      });
      await this.record(
        actor,
        'kitchen_stock.reorder_level_set',
        stock.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
    });
  }

  async log(actor: Principal, facilityId?: string): Promise<KitchenLog> {
    const ids = (await this.places(actor, facilityId)).map((place) => place.id);
    const [movements, waste] = await this.prisma.$transaction([
      this.prisma.kitchenMovement.findMany({
        where: { stock: { facilityId: { in: ids } } },
        include: { stock: { include: { ingredient: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.foodWaste.findMany({
        where: { facilityId: { in: ids } },
        orderBy: [{ wasteDate: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      }),
    ]);
    const names = await namesOf(this.prisma, [
      ...movements.map((row) => row.userId),
      ...waste.map((row) => row.recordedById),
    ]);
    return {
      movements: movements.map((row) => ({
        id: row.id,
        ingredient: row.stock.ingredient.name,
        unit: row.stock.ingredient.unit,
        kind: row.kind,
        quantity: Number(row.quantity),
        balanceAfter: Number(row.balanceAfter),
        reason: row.reason,
        by: names(row.userId),
        at: row.createdAt.toISOString(),
      })),
      waste: waste.map((row) => ({
        id: row.id,
        date: fromDate(row.wasteDate),
        period: row.period,
        description: row.description,
        kilograms: Number(row.kilograms),
        reason: row.reason,
        by: names(row.recordedById),
      })),
    };
  }

  async waste(actor: Principal, input: FoodWasteInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      if (input.wasteDate > place.today) {
        throw invalid('wasteDate', 'Waste cannot be recorded for a later day.');
      }
      const row = await tx.foodWaste.create({
        data: {
          ...input,
          period: input.period ?? null,
          organizationId: place.organizationId,
          wasteDate: toDate(input.wasteDate),
          recordedById: actor.userId,
        },
      });
      await this.record(
        actor,
        'food_waste.recorded',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  // Food safety

  async safety(actor: Principal, facilityId?: string): Promise<FoodSafety> {
    const places = await this.places(actor, facilityId);
    const ids = places.map((place) => place.id);
    const facility = { select: { id: true, name: true, timezone: true } } as const;
    const [schedules, checks, recent] = await this.prisma.$transaction([
      this.prisma.kitchenCheckSchedule.findMany({
        where: { facilityId: { in: ids }, active: true },
        include: { facility },
        orderBy: [{ facility: { name: 'asc' } }, { name: 'asc' }],
      }),
      this.prisma.safetyCheck.findMany({
        where: { facilityId: { in: ids } },
        include: { facility },
        orderBy: { checkedAt: 'desc' },
        take: 100,
      }),
      this.prisma.safetyCheck.findMany({
        where: {
          facilityId: { in: ids },
          scheduleId: { not: null },
          checkedAt: { gte: new Date(Date.now() - 9 * 86_400_000) },
        },
        select: { scheduleId: true, checkedAt: true },
      }),
    ]);
    const names = await namesOf(
      this.prisma,
      checks.map((row) => row.checkedById),
    );
    return {
      schedules: schedules.map((row) => {
        const { timezone } = row.facility;
        const today = todayIn(timezone);
        const since = row.frequency === 'DAILY' ? today : addDays(today, -6);
        return {
          id: row.id,
          facility: { id: row.facility.id, name: row.facility.name },
          name: row.name,
          kind: row.kind,
          frequency: row.frequency,
          minimum: amount(row.minimum),
          maximum: amount(row.maximum),
          due: !recent.some(
            (check) => check.scheduleId === row.id && todayIn(timezone, check.checkedAt) >= since,
          ),
          version: row.version,
        };
      }),
      checks: checks.map((row) => ({
        id: row.id,
        facility: { id: row.facility.id, name: row.facility.name },
        kind: row.kind,
        subject: row.subject,
        reading: amount(row.reading),
        passed: row.passed,
        action: row.action,
        by: names(row.checkedById),
        at: row.checkedAt.toISOString(),
      })),
    };
  }

  async addSchedule(actor: Principal, input: CheckScheduleInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const row = await tx.kitchenCheckSchedule.create({
        data: { ...input, organizationId: place.organizationId },
      });
      await this.record(
        actor,
        'food_safety.schedule_created',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: row.id };
    });
  }

  async retireSchedule(actor: Principal, id: string, version: number, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.kitchenCheckSchedule.findFirst({ where: { id, active: true } });
      if (!found) throw new NotFoundException('Check not found.');
      await ownFacility(tx, actor, found.facilityId);
      const changed = await tx.kitchenCheckSchedule.updateMany({
        where: { id, version },
        // The name is freed so a replacement can use it; past checks keep their own subject.
        data: {
          active: false,
          name: `${found.name.slice(0, 130)} (retired ${id.slice(0, 8)})`,
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'food_safety.schedule_retired', id, found, meta, tx);
    });
  }

  async check(actor: Principal, input: SafetyCheckInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const schedule = input.scheduleId
        ? await tx.kitchenCheckSchedule.findFirst({
            where: { id: input.scheduleId, facilityId: place.id, active: true },
          })
        : null;
      if (input.scheduleId && !schedule) throw invalid('scheduleId', 'Choose a current check.');
      let passed = input.passed;
      if (schedule && (schedule.minimum !== null || schedule.maximum !== null)) {
        if (typeof input.reading !== 'number') {
          throw invalid('reading', 'Enter the reading for this check.');
        }
        // A reading outside the limits cannot be recorded as passed.
        passed =
          passed &&
          withinLimits(input.reading, {
            minimum: amount(schedule.minimum),
            maximum: amount(schedule.maximum),
          });
      }
      if (!passed && !input.action) {
        throw invalid('action', 'Say what was done about the failed check.');
      }
      const row = await tx.safetyCheck.create({
        data: {
          organizationId: place.organizationId,
          facilityId: place.id,
          scheduleId: schedule?.id ?? null,
          kind: schedule?.kind ?? input.kind,
          subject: schedule?.name ?? input.subject,
          reading: input.reading ?? null,
          passed,
          action: input.action ?? null,
          checkedById: actor.userId,
        },
      });
      await this.record(
        actor,
        'food_safety.checked',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
        { result: passed ? 'PASSED' : 'FAILED' },
      );
      return { id: row.id, passed };
    });
  }
}
