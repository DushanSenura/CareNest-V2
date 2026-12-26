/** Daily menus, meal orders, preparation, delivery and what was eaten. */
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Permission } from '@carenest/permissions';
import type {
  MealOptions,
  MealOrderEntry,
  MealReport,
  MealSheet,
  MealSummary,
  MenuDay,
} from '@carenest/types';
import type {
  ApproveMenuInput,
  CancelOrderInput,
  ChangeOrderInput,
  DateRange,
  GenerateOrdersInput,
  MealOrderQuery,
  MealTimeInput,
  MenuQuery,
  OrderActionInput,
  ReviewOrderInput,
  SaveMenuInput,
  ServeOrderInput,
} from '@carenest/validation';
import { versionConflict } from '../../common/pagination.js';
import type { Principal, RequestMeta } from '../../common/security/principal.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { MealPeriod } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { addDays } from '../accommodation/state.js';
import { CareAccess, residentName, rule } from '../care/common.js';
import { invalid } from '../hr/common.js';
import { placeFilter } from '../residents/access.js';
import { lock, ownFacilities, ownFacility } from '../residents/facility.js';
import { fromDate, namesOf, toDate } from '../residents/records.js';
import { Diners, dinerSelect, foodAllergies, roomOf, type DinerRow } from './diners.js';
import { recipeAllergens, recipeInclude, type RecipeRow } from './kitchen.service.js';
import { mealWarnings, sameWarnings } from './safety.js';

const LIVE = ['ORDERED', 'PREPARED'] as const;

const orderInclude = {
  resident: { select: dinerSelect },
  recipe: { include: recipeInclude },
} satisfies Prisma.MealOrderInclude;
type OrderRow = Prisma.MealOrderGetPayload<{ include: typeof orderInclude }>;

function warningsFor(recipe: RecipeRow, diner: DinerRow, substances: string[]) {
  const plan = diner.dietPlans[0];
  return mealWarnings(
    {
      name: recipe.name,
      ingredients: recipe.ingredients.map((line) => line.ingredient),
      textures: recipe.textures,
      dietTypes: recipe.dietTypes,
    },
    { allergies: substances, plan: plan ?? null },
  );
}

@Injectable()
export class MealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CareAccess,
    private readonly diners: Diners,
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
    return this.access.record(actor, action, 'meal', id, place, meta, tx, metadata, 'KITCHEN');
  }

  async options(actor: Principal): Promise<MealOptions> {
    const facilities = await ownFacilities(this.prisma, actor);
    return { facilities: facilities.map(({ id, name, today }) => ({ id, name, today })) };
  }

  // Menus

  async menus(actor: Principal, query: MenuQuery): Promise<MenuDay[]> {
    const place = await ownFacility(this.prisma, actor, query.facilityId);
    const rows = await this.prisma.menu.findMany({
      where: {
        facilityId: place.id,
        menuDate: { gte: toDate(query.from), lte: toDate(query.to) },
      },
      include: { items: { include: { recipe: { include: recipeInclude } } } },
    });
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [row.editedById, ...(row.approvedById ? [row.approvedById] : [])]),
    );
    const days: MenuDay[] = [];
    for (let date = query.from; date <= query.to; date = addDays(date, 1)) {
      const row = rows.find((menu) => fromDate(menu.menuDate) === date);
      days.push({
        id: row?.id ?? null,
        date,
        status: row?.status ?? 'NONE',
        items: (row?.items ?? [])
          .sort((a, b) => a.recipe.name.localeCompare(b.recipe.name))
          .map((item) => ({
            period: item.period,
            recipe: { id: item.recipeId, name: item.recipe.name },
            isDefault: item.isDefault,
            allergens: recipeAllergens(item.recipe),
          })),
        editedBy: row ? names(row.editedById) : null,
        approvedBy: row?.approvedById ? names(row.approvedById) : null,
        mayApprove:
          !!row &&
          row.status === 'DRAFT' &&
          row.items.length > 0 &&
          row.editedById !== actor.userId &&
          actor.permissions.has('menus.approve'),
        version: row?.version ?? 0,
      });
    }
    return days;
  }

  async saveMenu(actor: Principal, input: SaveMenuInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      if (input.menuDate < place.today) {
        throw invalid('menuDate', 'A past menu cannot be changed.');
      }
      const keys = input.items.map((item) => `${item.period}.${item.recipeId}`);
      if (new Set(keys).size !== keys.length) {
        throw invalid('items', 'List each dish once per meal.');
      }
      for (const period of new Set(input.items.map((item) => item.period))) {
        const defaults = input.items.filter((item) => item.period === period && item.isDefault);
        if (defaults.length !== 1) {
          throw invalid('items', 'Choose one usual dish for each meal that has dishes.');
        }
      }
      const ids = [...new Set(input.items.map((item) => item.recipeId))];
      const recipes = await tx.recipe.count({
        where: { id: { in: ids }, organizationId: place.organizationId, active: true },
      });
      if (recipes !== ids.length) throw invalid('items', 'Choose current recipes.');
      await lock(tx, `menu.${place.id}.${input.menuDate}`);
      const found = await tx.menu.findUnique({
        where: {
          facilityId_menuDate: { facilityId: place.id, menuDate: toDate(input.menuDate) },
        },
      });
      if ((found?.version ?? 0) !== input.version) throw new ConflictException(versionConflict());
      const data = {
        status: 'DRAFT' as const,
        editedById: actor.userId,
        approvedById: null,
        approvedAt: null,
      };
      const menu = found
        ? await tx.menu.update({
            where: { id: found.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.menu.create({
            data: {
              ...data,
              organizationId: place.organizationId,
              facilityId: place.id,
              menuDate: toDate(input.menuDate),
            },
          });
      await tx.menuItem.deleteMany({ where: { menuId: menu.id } });
      await tx.menuItem.createMany({
        data: input.items.map((item) => ({ ...item, menuId: menu.id })),
      });
      await this.record(
        actor,
        'menu.saved',
        menu.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
      return { id: menu.id, version: menu.version };
    });
  }

  async approveMenu(actor: Principal, id: string, input: ApproveMenuInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const found = await tx.menu.findFirst({
        where: { id },
        include: { items: true },
      });
      if (!found) throw new NotFoundException('Menu not found.');
      await ownFacility(tx, actor, found.facilityId);
      if (found.editedById === actor.userId) {
        throw new ForbiddenException({
          code: 'OWN_RECORD',
          message: 'Someone else must approve a menu you edited.',
        });
      }
      if (found.status !== 'DRAFT') throw rule('NOT_DRAFT', 'That menu is already approved.');
      if (found.items.length === 0) throw rule('EMPTY_MENU', 'Add dishes before approving.');
      const changed = await tx.menu.updateMany({
        where: { id, version: input.version },
        data: {
          status: 'APPROVED',
          approvedById: actor.userId,
          approvedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(versionConflict());
      await this.record(actor, 'menu.approved', id, found, meta, tx);
    });
  }

  async setTime(actor: Principal, input: MealTimeInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      const { prepareBy, serveAt } = input;
      const row = await tx.mealTime.upsert({
        where: { facilityId_period: { facilityId: place.id, period: input.period } },
        create: { facilityId: place.id, period: input.period, prepareBy, serveAt },
        update: { prepareBy, serveAt },
      });
      await this.record(
        actor,
        'meal_time.set',
        row.id,
        { organizationId: place.organizationId, facilityId: place.id },
        meta,
        tx,
      );
    });
  }

  // Orders

  private async present(actor: Principal, rows: OrderRow[]): Promise<MealOrderEntry[]> {
    const allergies = await foodAllergies(
      this.prisma,
      rows.map((row) => row.residentId),
    );
    const names = await namesOf(
      this.prisma,
      rows.flatMap((row) => [
        ...(row.reviewedById ? [row.reviewedById] : []),
        ...(row.servedById ? [row.servedById] : []),
      ]),
    );
    return rows.map((row) => {
      const live = (LIVE as readonly string[]).includes(row.status);
      // A live order shows what is true now; a closed one shows what was true then.
      const warnings = live
        ? warningsFor(
            row.recipe,
            row.resident,
            allergies(row.residentId).items.map((item) => item.substance),
          )
        : row.warnings;
      const reviewed =
        row.reviewedById && row.reviewNote && sameWarnings(warnings, row.warnings)
          ? { by: names(row.reviewedById), note: row.reviewNote }
          : null;
      const plan = row.resident.dietPlans[0];
      return {
        id: row.id,
        resident: residentName(row.resident),
        room: roomOf(row.resident),
        recipe: { id: row.recipeId, name: row.recipe.name },
        status: row.status,
        texture: live ? (plan?.texture ?? null) : row.texture,
        fluids: plan?.fluids ?? null,
        warnings,
        review: reviewed,
        note: row.note,
        intakePercent: row.intakePercent,
        fluidMl: row.fluidMl,
        missedReason: row.missedReason,
        refused: row.refused,
        feedingAssistance: plan?.feedingAssistance ?? null,
        servedBy: row.servedById ? names(row.servedById) : null,
        version: row.version,
      };
    });
  }

  async sheet(actor: Principal, query: MealOrderQuery): Promise<MealSheet> {
    const place = await ownFacility(this.prisma, actor, query.facilityId);
    const slot = { facilityId: place.id, mealDate: toDate(query.mealDate), period: query.period };
    const [rows, menu, all, stock, time] = await Promise.all([
      this.prisma.mealOrder.findMany({
        where: {
          ...slot,
          resident: this.diners.where(actor),
        },
        include: orderInclude,
        orderBy: [{ resident: { lastName: 'asc' } }, { createdAt: 'asc' }],
      }),
      this.prisma.menu.findUnique({
        where: { facilityId_menuDate: { facilityId: place.id, menuDate: slot.mealDate } },
        include: {
          items: { where: { period: query.period }, include: { recipe: true } },
        },
      }),
      // The kitchen cooks for the whole facility, whoever is looking.
      this.prisma.mealOrder.findMany({
        where: { ...slot, status: { not: 'CANCELLED' } },
        include: { recipe: { include: recipeInclude } },
      }),
      this.prisma.kitchenStock.findMany({ where: { facilityId: place.id } }),
      this.prisma.mealTime.findUnique({
        where: { facilityId_period: { facilityId: place.id, period: query.period } },
      }),
    ]);
    const production = new Map<string, MealSheet['production'][number]>();
    for (const order of all) {
      const key = `${order.recipe.name}|${order.texture ?? ''}`;
      const line = production.get(key) ?? {
        dish: order.recipe.name,
        texture: order.texture,
        portions: 0,
      };
      line.portions += 1;
      production.set(key, line);
    }
    const needed = new Map<string, { ingredient: string; unit: string; needed: number }>();
    for (const order of all) {
      for (const line of order.recipe.ingredients) {
        const entry = needed.get(line.ingredientId) ?? {
          ingredient: line.ingredient.name,
          unit: line.ingredient.unit,
          needed: 0,
        };
        entry.needed += Number(line.quantity) / order.recipe.portions;
        needed.set(line.ingredientId, entry);
      }
    }
    return {
      date: query.mealDate,
      period: query.period,
      menu: menu?.status ?? 'NONE',
      choices: (menu?.items ?? []).map((item) => ({ id: item.recipeId, name: item.recipe.name })),
      orders: await this.present(actor, rows),
      time: time && { prepareBy: time.prepareBy, serveAt: time.serveAt },
      production: [...production.values()].sort(
        (a, b) => a.dish.localeCompare(b.dish) || (a.texture ?? '').localeCompare(b.texture ?? ''),
      ),
      requirements: [...needed]
        .map(([ingredientId, entry]) => ({
          ...entry,
          needed: Math.ceil(entry.needed * 100) / 100,
          available: Number(stock.find((row) => row.ingredientId === ingredientId)?.quantity ?? 0),
        }))
        .sort((a, b) => a.ingredient.localeCompare(b.ingredient)),
    };
  }

  /** Orders the usual dish for every current resident who has nothing ordered for this meal. */
  async generate(actor: Principal, input: GenerateOrdersInput, meta: RequestMeta) {
    return this.prisma.$transaction(async (tx) => {
      const place = await ownFacility(tx, actor, input.facilityId);
      if (input.mealDate < place.today) {
        throw invalid('mealDate', 'Orders cannot be made for a past day.');
      }
      const period = input.period as MealPeriod;
      await lock(tx, `meals.${place.id}.${input.mealDate}.${period}`);
      const menu = await tx.menu.findUnique({
        where: {
          facilityId_menuDate: { facilityId: place.id, menuDate: toDate(input.mealDate) },
        },
        include: {
          items: {
            where: { period, isDefault: true },
            include: { recipe: { include: recipeInclude } },
          },
        },
      });
      const usual = menu?.items[0]?.recipe;
      if (menu?.status !== 'APPROVED' || !usual) {
        throw rule('MENU_NOT_APPROVED', 'There is no approved dish for that meal yet.');
      }
      const waiting = await tx.resident.findMany({
        where: {
          AND: [
            placeFilter(actor),
            {
              facilityId: place.id,
              // Someone away or in hospital is not catered for automatically.
              status: 'ACTIVE',
              mealOrders: {
                none: {
                  mealDate: toDate(input.mealDate),
                  period,
                  status: { not: 'CANCELLED' },
                },
              },
            },
          ],
        },
        select: dinerSelect,
      });
      const allergies = await foodAllergies(
        tx,
        waiting.map((row) => row.id),
      );
      for (const resident of waiting) {
        const order = await tx.mealOrder.create({
          data: {
            organizationId: place.organizationId,
            facilityId: place.id,
            residentId: resident.id,
            mealDate: toDate(input.mealDate),
            period,
            recipeId: usual.id,
            texture: resident.dietPlans[0]?.texture ?? null,
            warnings: warningsFor(
              usual,
              resident,
              allergies(resident.id).items.map((item) => item.substance),
            ),
            createdById: actor.userId,
          },
        });
        await this.record(
          actor,
          'meal.ordered',
          order.id,
          { organizationId: place.organizationId, facilityId: place.id },
          meta,
          tx,
        );
      }
      return { created: waiting.length };
    });
  }

  /** An order of a resident in reach, locked, with the warnings that apply right now. */
  private async order(tx: Prisma.TransactionClient, actor: Principal, id: string, version: number) {
    const found = await tx.mealOrder.findFirst({
      where: { id, resident: this.diners.where(actor) },
    });
    if (!found) throw new NotFoundException('Meal order not found.');
    await lock(tx, `meals.${found.facilityId}.${fromDate(found.mealDate)}.${found.period}`);
    const row = await tx.mealOrder.findUniqueOrThrow({ where: { id }, include: orderInclude });
    if (row.version !== version) throw new ConflictException(versionConflict());
    const place = await ownFacility(tx, actor, row.facilityId);
    const allergies = await foodAllergies(tx, [row.residentId]);
    const warnings = warningsFor(
      row.recipe,
      row.resident,
      allergies(row.residentId).items.map((item) => item.substance),
    );
    const reviewed = !!row.reviewedById && sameWarnings(warnings, row.warnings);
    return { row, place, warnings, reviewed };
  }

  async change(actor: Principal, id: string, input: ChangeOrderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.order(tx, actor, id, input.version);
      if (row.status !== 'ORDERED') {
        throw rule('ALREADY_PREPARED', 'Only a meal not yet prepared can be changed.');
      }
      const offered = await tx.menuItem.findFirst({
        where: {
          recipeId: input.recipeId,
          period: row.period,
          menu: { facilityId: row.facilityId, menuDate: row.mealDate, status: 'APPROVED' },
        },
        include: { recipe: { include: recipeInclude } },
      });
      if (!offered) throw invalid('recipeId', 'Choose a dish on the approved menu.');
      const allergies = await foodAllergies(tx, [row.residentId]);
      await tx.mealOrder.update({
        where: { id },
        data: {
          recipeId: input.recipeId,
          note: input.note ?? null,
          texture: row.resident.dietPlans[0]?.texture ?? null,
          warnings: warningsFor(
            offered.recipe,
            row.resident,
            allergies(row.residentId).items.map((item) => item.substance),
          ),
          reviewedById: null,
          reviewNote: null,
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'meal.changed', id, row, meta, tx);
    });
  }

  async review(actor: Principal, id: string, input: ReviewOrderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { row, warnings } = await this.order(tx, actor, id, input.version);
      if (!(LIVE as readonly string[]).includes(row.status)) {
        throw rule('ORDER_CLOSED', 'That meal is already closed.');
      }
      if (warnings.length === 0) throw rule('NO_WARNINGS', 'There is nothing to review.');
      await tx.mealOrder.update({
        where: { id },
        data: {
          warnings,
          reviewedById: actor.userId,
          reviewNote: input.note,
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'meal.warnings_reviewed', id, row, meta, tx);
    });
  }

  private assertSafe(state: { warnings: string[]; reviewed: boolean }) {
    if (state.warnings.length > 0 && !state.reviewed) {
      throw rule(
        'REVIEW_REQUIRED',
        'A nurse or nutritionist must review the dietary warnings first.',
      );
    }
  }

  async prepare(actor: Principal, id: string, input: OrderActionInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const state = await this.order(tx, actor, id, input.version);
      const { row, place } = state;
      if (row.status !== 'ORDERED') throw rule('INVALID_STATE', 'That meal cannot be prepared.');
      if (fromDate(row.mealDate) > addDays(place.today, 1)) {
        throw rule('TOO_EARLY', 'Meals are prepared at most a day ahead.');
      }
      this.assertSafe(state);
      await tx.mealOrder.update({
        where: { id },
        data: {
          status: 'PREPARED',
          warnings: state.warnings,
          texture: row.resident.dietPlans[0]?.texture ?? null,
          preparedById: actor.userId,
          preparedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.record(actor, 'meal.prepared', id, row, meta, tx);
    });
  }

  async serve(actor: Principal, id: string, input: ServeOrderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const state = await this.order(tx, actor, id, input.version);
      const { row, place } = state;
      if (!(LIVE as readonly string[]).includes(row.status)) {
        throw rule('ORDER_CLOSED', 'That meal is already closed.');
      }
      if (fromDate(row.mealDate) > place.today) {
        throw rule('TOO_EARLY', 'That meal is not due yet.');
      }
      if (input.delivered) {
        if (row.status !== 'PREPARED') {
          throw rule('NOT_PREPARED', 'The kitchen has not marked this meal as prepared.');
        }
        // The diet or an allergy may have changed since it was cooked.
        this.assertSafe(state);
      }
      await tx.mealOrder.update({
        where: { id },
        data: {
          status: input.delivered ? 'DELIVERED' : 'MISSED',
          warnings: state.warnings,
          servedById: actor.userId,
          servedAt: new Date(),
          intakePercent: input.delivered ? (input.intakePercent ?? null) : null,
          fluidMl: input.fluidMl ?? null,
          missedReason: input.delivered ? null : input.missedReason,
          refused: input.refused,
          version: { increment: 1 },
        },
      });
      await this.record(
        actor,
        input.delivered ? 'meal.delivered' : input.refused ? 'meal.refused' : 'meal.missed',
        id,
        row,
        meta,
        tx,
      );
    });
  }

  async cancel(actor: Principal, id: string, input: CancelOrderInput, meta: RequestMeta) {
    await this.prisma.$transaction(async (tx) => {
      const { row } = await this.order(tx, actor, id, input.version);
      if (!(LIVE as readonly string[]).includes(row.status)) {
        throw rule('ORDER_CLOSED', 'That meal is already closed.');
      }
      await tx.mealOrder.update({
        where: { id },
        data: { status: 'CANCELLED', note: input.reason, version: { increment: 1 } },
      });
      await this.record(actor, 'meal.cancelled', id, row, meta, tx);
    });
  }

  // Overview

  async summary(actor: Principal): Promise<MealSummary> {
    const may = (...permissions: Permission[]) =>
      permissions.some((permission) => actor.permissions.has(permission));
    const places = await ownFacilities(this.prisma, actor);
    const ids = places.map((place) => place.id);
    const today = places[0]?.today ?? fromDate(new Date());
    const diners = this.diners.where(actor);
    const summary: MealSummary = {
      today: null,
      diets: null,
      warnings: null,
      stockLow: null,
      checksDue: null,
      menusToApprove: null,
    };
    if (may('meals.read')) {
      const rows = await this.prisma.mealOrder.findMany({
        where: {
          OR: places.map((place) => ({ facilityId: place.id, mealDate: toDate(place.today) })),
          resident: diners,
        },
        select: { status: true },
      });
      const count = (status: string) => rows.filter((row) => row.status === status).length;
      summary.today = {
        ordered: count('ORDERED'),
        prepared: count('PREPARED'),
        delivered: count('DELIVERED'),
        missed: count('MISSED'),
      };
    }
    if (may('nutrition.read', 'diet_requirements.read')) {
      const residents = await this.prisma.resident.findMany({
        where: diners,
        select: {
          dietPlans: { where: { status: 'ACTIVE' }, select: { reviewOn: true } },
          nutritionAssessments: {
            orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
            take: 1,
            select: { nextDueOn: true, risk: true },
          },
        },
      });
      const clinical = may('nutrition.read');
      summary.diets = {
        withPlan: residents.filter((row) => row.dietPlans.length > 0).length,
        withoutPlan: residents.filter((row) => row.dietPlans.length === 0).length,
        reviewDue: residents.filter(
          (row) => row.dietPlans[0] && fromDate(row.dietPlans[0].reviewOn) <= today,
        ).length,
        assessmentsDue: clinical
          ? residents.filter((row) => {
              const last = row.nutritionAssessments[0];
              return !last || (!!last.nextDueOn && fromDate(last.nextDueOn) <= today);
            }).length
          : 0,
        highRisk: clinical
          ? residents.filter((row) => row.nutritionAssessments[0]?.risk === 'HIGH').length
          : 0,
      };
    }
    if (may('meals.read')) {
      const live = await this.prisma.mealOrder.findMany({
        where: {
          facilityId: { in: ids },
          status: { in: [...LIVE] },
          mealDate: { gte: toDate(today) },
          resident: diners,
        },
        include: orderInclude,
        take: 1000,
      });
      const entries = await this.present(actor, live);
      summary.warnings = entries.filter((row) => row.warnings.length > 0 && !row.review).length;
    }
    if (may('kitchen.manage', 'inventory.read')) {
      const stock = await this.prisma.kitchenStock.findMany({
        where: { facilityId: { in: ids }, reorderLevel: { not: null } },
      });
      summary.stockLow = stock.filter((row) => row.quantity.lte(row.reorderLevel!)).length;
    }
    if (may('kitchen.manage')) {
      const schedules = await this.prisma.kitchenCheckSchedule.findMany({
        where: { facilityId: { in: ids }, active: true },
        include: {
          checks: { orderBy: { checkedAt: 'desc' }, take: 1, select: { checkedAt: true } },
          facility: { select: { timezone: true } },
        },
      });
      summary.checksDue = schedules.filter((row) => {
        const place = places.find((p) => p.id === row.facilityId)!;
        const since = row.frequency === 'DAILY' ? place.today : addDays(place.today, -6);
        const last = row.checks[0]?.checkedAt;
        return (
          !last ||
          new Intl.DateTimeFormat('en-CA', { timeZone: row.facility.timezone }).format(last) < since
        );
      }).length;
    }
    if (may('menus.approve')) {
      summary.menusToApprove = await this.prisma.menu.count({
        where: { facilityId: { in: ids }, status: 'DRAFT', menuDate: { gte: toDate(today) } },
      });
    }
    return summary;
  }

  async report(actor: Principal, range: DateRange): Promise<MealReport> {
    const ids = (await ownFacilities(this.prisma, actor)).map((place) => place.id);
    const dates = { gte: toDate(range.from), lte: toDate(range.to) };
    const orders = await this.prisma.mealOrder.findMany({
      where: {
        facilityId: { in: ids },
        mealDate: dates,
        status: { in: ['DELIVERED', 'MISSED'] },
        resident: placeFilter(actor),
      },
      select: { status: true, intakePercent: true, refused: true },
    });
    const intake = orders.flatMap((row) => (row.intakePercent === null ? [] : [row.intakePercent]));
    const kitchen =
      actor.permissions.has('kitchen.manage') || actor.permissions.has('inventory.read');
    const waste = kitchen
      ? await this.prisma.foodWaste.aggregate({
          where: { facilityId: { in: ids }, wasteDate: dates },
          _sum: { kilograms: true },
        })
      : null;
    const checks = actor.permissions.has('kitchen.manage')
      ? await this.prisma.safetyCheck.findMany({
          where: {
            facilityId: { in: ids },
            checkedAt: { gte: dates.gte, lt: toDate(addDays(range.to, 1)) },
          },
          select: { passed: true },
        })
      : null;
    return {
      ...range,
      meals: {
        delivered: orders.filter((row) => row.status === 'DELIVERED').length,
        missed: orders.filter((row) => row.status === 'MISSED' && !row.refused).length,
        refused: orders.filter((row) => row.refused).length,
        averageIntake: intake.length
          ? Math.round(intake.reduce((sum, value) => sum + value, 0) / intake.length)
          : null,
      },
      wasteKilograms: waste ? Number(waste._sum.kilograms ?? 0) : null,
      safety: checks
        ? { checks: checks.length, failed: checks.filter((row) => !row.passed).length }
        : null,
    };
  }
}
