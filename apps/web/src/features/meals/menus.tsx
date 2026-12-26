'use client';

import type { MenuDay, RecipeEntry } from '@carenest/types';
import { Alert, Button, CheckboxField, Dialog, DialogContent, SelectField } from '@carenest/ui';
import { MEAL_PERIODS, mealPeriodLabel } from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { ActionButton } from '@/components/forms/actions';
import { useUser } from '@/features/auth/session';
import { State } from '@/features/clinical/shared';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { today } from '@/features/residents/shared';
import { addDaysTo, longDay, weekStart } from '@/features/schedule/shared';
import { errorMessage, getData } from '@/lib/api';
import { useRecipes } from './recipes';
import { useFacilityChoice, useMealOptions } from './shared';

type Chosen = Record<string, { dishes: string[]; usual: string }>;

function MenuDialog({
  facilityId,
  day,
  recipes,
  onClose,
}: {
  facilityId: string;
  day: MenuDay;
  recipes: RecipeEntry[];
  onClose: () => void;
}) {
  const save = useSave();
  const [chosen, setChosen] = useState<Chosen>(() =>
    Object.fromEntries(
      MEAL_PERIODS.map((period) => {
        const items = day.items.filter((item) => item.period === period);
        return [
          period,
          {
            dishes: items.map((item) => item.recipe.id),
            usual: items.find((item) => item.isDefault)?.recipe.id ?? '',
          },
        ];
      }),
    ),
  );
  const submit = useMutation({
    mutationFn: () =>
      save(
        'PUT',
        '/meals/menus',
        {
          facilityId,
          menuDate: day.date,
          version: day.version,
          items: MEAL_PERIODS.flatMap((period) => {
            const { dishes, usual } = chosen[period]!;
            // The usual dish falls back to the first one chosen.
            const fallback = dishes.includes(usual) ? usual : dishes[0];
            return dishes.map((recipeId) => ({
              period,
              recipeId,
              isDefault: recipeId === fallback,
            }));
          }),
        },
        'Menu saved. It needs approval before meals are ordered.',
      ),
    onSuccess: onClose,
  });
  const usable = recipes.filter((recipe) => recipe.active);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={`Menu for ${longDay(day.date)}`}>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit.mutate();
          }}
        >
          {submit.error && <Alert tone="danger">{errorMessage(submit.error)}</Alert>}
          {usable.length === 0 && <Alert>Add a recipe first.</Alert>}
          {MEAL_PERIODS.map((period) => {
            const meal = chosen[period]!;
            return (
              <fieldset key={period} className="grid gap-1">
                <legend className="text-sm font-medium">{mealPeriodLabel(period)}</legend>
                <div className="grid sm:grid-cols-2">
                  {usable.map((recipe) => (
                    <CheckboxField
                      key={recipe.id}
                      label={recipe.name}
                      checked={meal.dishes.includes(recipe.id)}
                      onChange={(event) =>
                        setChosen({
                          ...chosen,
                          [period]: {
                            ...meal,
                            dishes: event.target.checked
                              ? [...meal.dishes, recipe.id]
                              : meal.dishes.filter((id) => id !== recipe.id),
                          },
                        })
                      }
                    />
                  ))}
                </div>
                {meal.dishes.length > 1 && (
                  <SelectField
                    label={`Usual ${mealPeriodLabel(period).toLowerCase()} dish`}
                    value={meal.dishes.includes(meal.usual) ? meal.usual : meal.dishes[0]}
                    onChange={(event) =>
                      setChosen({ ...chosen, [period]: { ...meal, usual: event.target.value } })
                    }
                  >
                    {usable
                      .filter((recipe) => meal.dishes.includes(recipe.id))
                      .map((recipe) => (
                        <option key={recipe.id} value={recipe.id}>
                          {recipe.name}
                        </option>
                      ))}
                  </SelectField>
                )}
              </fieldset>
            );
          })}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submit.isPending}>
              Save menu
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The first day of the month `by` months from this one. */
const nextMonth = (first: string, by: number) => {
  const date = new Date(`${first}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + by);
  return date.toISOString().slice(0, 10);
};
const monthName = (first: string) =>
  new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${first}T00:00:00Z`),
  );

export function Menus() {
  const { can } = useUser();
  const options = useMealOptions();
  const { facility, picker } = useFacilityChoice(options.data?.facilities);
  const [week, setWeek] = useState(() => weekStart(today()));
  const [monthly, setMonthly] = useState(false);
  // A month is the calendar month the chosen week starts in.
  const first = `${week.slice(0, 7)}-01`;
  const from = monthly ? first : week;
  const to = monthly ? addDaysTo(nextMonth(first, 1), -1) : addDaysTo(week, 6);
  const menus = useQuery({
    queryKey: ['meals', 'menus', facility?.id, from, to],
    enabled: !!facility,
    queryFn: ({ signal }) =>
      getData<MenuDay[]>(`/meals/menus?facilityId=${facility!.id}&from=${from}&to=${to}`, signal),
  });
  const kitchen = can('kitchen.manage');
  const recipes = useRecipes(kitchen);
  const [editing, setEditing] = useState<MenuDay | null>(null);
  return (
    <div className="grid gap-4">
      <PageTitle title="Menus" description="A menu is approved by someone who did not edit it." />
      <div className="flex flex-wrap items-end gap-3">
        {picker}
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="icon"
            aria-label={monthly ? 'Previous month' : 'Previous week'}
            onClick={() => setWeek(monthly ? nextMonth(first, -1) : addDaysTo(week, -7))}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <p className="text-sm font-medium">
            {monthly ? monthName(first) : `Week of ${longDay(week)}`}
          </p>
          <Button
            variant="secondary"
            size="icon"
            aria-label={monthly ? 'Next month' : 'Next week'}
            onClick={() => setWeek(monthly ? nextMonth(first, 1) : addDaysTo(week, 7))}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
        <Button
          variant="secondary"
          onClick={() => {
            setMonthly(!monthly);
            setWeek(weekStart(today()));
          }}
        >
          {monthly ? 'Show a week' : 'Show a month'}
        </Button>
      </div>
      <Loaded query={menus}>
        {(days) => (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            {days.map((day) => (
              <Panel
                key={day.date}
                title={longDay(day.date)}
                action={
                  <State
                    value={day.status}
                    label={day.status === 'NONE' ? 'Not planned' : undefined}
                  />
                }
              >
                <div className="grid gap-2 text-sm">
                  {MEAL_PERIODS.map((period) => {
                    const items = day.items.filter((item) => item.period === period);
                    if (items.length === 0) return null;
                    return (
                      <div key={period}>
                        <p className="font-medium">{mealPeriodLabel(period)}</p>
                        <ul>
                          {items.map((item) => (
                            <li key={item.recipe.id}>
                              {item.recipe.name}
                              {item.isDefault && items.length > 1 && ' (usual)'}
                              {item.allergens.length > 0 && (
                                <span className="text-muted-foreground">
                                  {' '}
                                  · contains {item.allergens.join(', ')}
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                  {day.editedBy && (
                    <p className="text-muted-foreground">
                      Edited by {day.editedBy}
                      {day.approvedBy && ` · approved by ${day.approvedBy}`}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {kitchen && facility && day.date >= facility.today && (
                      <Button
                        variant="secondary"
                        aria-label={`Edit menu: ${longDay(day.date)}`}
                        onClick={() => setEditing(day)}
                      >
                        Edit menu
                      </Button>
                    )}
                    {day.mayApprove && day.id && (
                      <ActionButton
                        label="Approve menu"
                        name={longDay(day.date)}
                        path={`/meals/menus/${day.id}/approval`}
                        body={{ version: day.version }}
                        message="Menu approved."
                      />
                    )}
                  </div>
                </div>
              </Panel>
            ))}
          </div>
        )}
      </Loaded>
      {editing && facility && recipes.data && (
        <MenuDialog
          facilityId={facility.id}
          day={editing}
          recipes={recipes.data}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
