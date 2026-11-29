'use client';

import type { IngredientEntry, RecipeEntry } from '@carenest/types';
import {
  Alert,
  Badge,
  Button,
  CheckboxField,
  Dialog,
  DialogContent,
  EmptyState,
  SelectField,
  TextareaField,
  TextField,
} from '@carenest/ui';
import {
  createIngredientSchema,
  createRecipeSchema,
  DIET_TYPES,
  FOOD_TEXTURES,
  updateIngredientSchema,
  updateRecipeSchema,
} from '@carenest/validation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';
import { formSchema, toList } from '@/components/forms/actions';
import { EntityDialog } from '@/components/forms/entity-dialog';
import { Tabs } from '@/components/navigation/tabs';
import { useUser } from '@/features/auth/session';
import { useSave } from '@/features/organizations/shared';
import { Loaded, PageTitle, Panel } from '@/features/platform/section';
import { errorMessage, getData } from '@/lib/api';
import { humanise } from '@/lib/format';

export function useRecipes(enabled = true) {
  return useQuery({
    queryKey: ['kitchen', 'recipes'],
    enabled,
    queryFn: ({ signal }) => getData<RecipeEntry[]>('/kitchen/recipes', signal),
  });
}

export function useIngredients(enabled = true) {
  return useQuery({
    queryKey: ['kitchen', 'ingredients'],
    enabled,
    queryFn: ({ signal }) => getData<IngredientEntry[]>('/kitchen/ingredients', signal),
  });
}

function IngredientDialog({
  ingredient,
  onClose,
}: {
  ingredient?: IngredientEntry;
  onClose: () => void;
}) {
  const save = useSave();
  const shape = { name: z.string(), unit: z.string(), allergens: z.string() };
  const toBody = (values: Record<string, unknown>) => ({
    ...values,
    allergens: toList(values.allergens),
  });
  const defaults = {
    name: ingredient?.name ?? '',
    unit: ingredient?.unit ?? 'kg',
    allergens: ingredient?.allergens.join(', ') ?? '',
  };
  return (
    <EntityDialog
      title={ingredient ? 'Edit ingredient' : 'New ingredient'}
      submitLabel="Save ingredient"
      schema={
        ingredient
          ? formSchema(
              { ...shape, active: z.boolean(), version: z.number() },
              updateIngredientSchema,
              toBody,
            )
          : formSchema(shape, createIngredientSchema, toBody)
      }
      fields={[
        { name: 'name', label: 'Name' },
        { name: 'unit', label: 'Unit', hint: 'For example kg, litre or piece.' },
        {
          name: 'allergens',
          label: 'Allergens it contains',
          hint: 'Separate with commas. These are matched against recorded allergies.',
        },
        ...(ingredient
          ? [
              {
                name: 'active',
                label: 'In use',
                type: 'boolean' as const,
                options: [
                  { value: 'true', label: 'Yes' },
                  { value: 'false', label: 'No' },
                ],
              },
            ]
          : []),
      ]}
      defaults={
        ingredient
          ? { ...defaults, active: ingredient.active, version: ingredient.version }
          : defaults
      }
      onSubmit={(values) =>
        save(
          ingredient ? 'PUT' : 'POST',
          ingredient ? `/kitchen/ingredients/${ingredient.id}` : '/kitchen/ingredients',
          toBody(values as Record<string, unknown>),
          'Ingredient saved.',
        )
      }
      onClose={onClose}
    />
  );
}

interface Line {
  key: number;
  ingredientId: string;
  quantity: string;
}

function Choices({
  legend,
  options,
  chosen,
  onChange,
  error,
}: {
  legend: string;
  options: readonly string[];
  chosen: string[];
  onChange: (next: string[]) => void;
  error?: string;
}) {
  return (
    <fieldset className="grid gap-1">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="grid sm:grid-cols-2">
        {options.map((option) => (
          <CheckboxField
            key={option}
            label={humanise(option)}
            checked={chosen.includes(option)}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...chosen, option]
                  : chosen.filter((value) => value !== option),
              )
            }
          />
        ))}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function RecipeDialog({
  recipe,
  ingredients,
  onClose,
}: {
  recipe?: RecipeEntry;
  ingredients: IngredientEntry[];
  onClose: () => void;
}) {
  const save = useSave();
  const [name, setName] = useState(recipe?.name ?? '');
  const [description, setDescription] = useState(recipe?.description ?? '');
  const [instructions, setInstructions] = useState(recipe?.instructions ?? '');
  const [portions, setPortions] = useState(String(recipe?.portions ?? 10));
  const [textures, setTextures] = useState(recipe?.textures ?? ['REGULAR']);
  const [dietTypes, setDietTypes] = useState(recipe?.dietTypes ?? []);
  const [active, setActive] = useState(recipe?.active ?? true);
  const [lines, setLines] = useState<Line[]>(
    () =>
      recipe?.ingredients.map((line, key) => ({
        key,
        ingredientId: line.ingredientId,
        quantity: String(line.quantity),
      })) ?? [{ key: 0, ingredientId: '', quantity: '' }],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const body = () => ({
    name,
    description,
    instructions,
    portions: Number(portions),
    textures,
    dietTypes,
    ingredients: lines.map(({ ingredientId, quantity }) => ({
      ingredientId,
      quantity: Number(quantity),
    })),
    ...(recipe ? { active, version: recipe.version } : {}),
  });
  const submit = useMutation({
    mutationFn: () =>
      save(
        recipe ? 'PUT' : 'POST',
        recipe ? `/kitchen/recipes/${recipe.id}` : '/kitchen/recipes',
        body(),
        'Recipe saved.',
      ),
    onSuccess: onClose,
  });
  const change = (key: number, patch: Partial<Line>) =>
    setLines(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={recipe ? 'Edit recipe' : 'New recipe'}
        description={recipe ? 'Upcoming menus with this dish will need approval again.' : undefined}
      >
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const result = (recipe ? updateRecipeSchema : createRecipeSchema).safeParse(body());
            setErrors(
              Object.fromEntries(
                (result.error?.issues ?? []).map((issue) => [
                  String(issue.path[0]),
                  issue.path[0] === 'ingredients'
                    ? 'Choose each ingredient and give a quantity above zero.'
                    : issue.message,
                ]),
              ),
            );
            if (result.success) submit.mutate();
          }}
        >
          {submit.error && <Alert tone="danger">{errorMessage(submit.error)}</Alert>}
          <TextField
            label="Dish name"
            value={name}
            error={errors.name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Description"
            value={description}
            error={errors.description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <TextField
            label="Portions made"
            type="number"
            value={portions}
            error={errors.portions}
            onChange={(e) => setPortions(e.target.value)}
          />
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">Ingredients for that many portions</legend>
            {lines.map((line, index) => (
              <div key={line.key} className="grid grid-cols-[1fr_7rem_auto] items-end gap-2">
                <SelectField
                  label={`Ingredient ${index + 1}`}
                  value={line.ingredientId}
                  onChange={(e) => change(line.key, { ingredientId: e.target.value })}
                >
                  <option value="">Choose</option>
                  {ingredients
                    .filter((i) => i.active || i.id === line.ingredientId)
                    .map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                </SelectField>
                <TextField
                  label={`Quantity ${index + 1}`}
                  type="number"
                  value={line.quantity}
                  onChange={(e) => change(line.key, { quantity: e.target.value })}
                />
                <Button
                  variant="secondary"
                  size="icon"
                  aria-label={`Remove ingredient ${index + 1}`}
                  disabled={lines.length === 1}
                  onClick={() => setLines(lines.filter((l) => l.key !== line.key))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            {errors.ingredients && (
              <p role="alert" className="text-xs font-medium text-danger">
                {errors.ingredients}
              </p>
            )}
            <Button
              variant="secondary"
              className="justify-self-start"
              onClick={() =>
                setLines([
                  ...lines,
                  { key: Math.max(...lines.map((l) => l.key)) + 1, ingredientId: '', quantity: '' },
                ])
              }
            >
              <Plus aria-hidden />
              Add ingredient
            </Button>
          </fieldset>
          <Choices
            legend="Textures it can be served as"
            options={FOOD_TEXTURES}
            chosen={textures}
            onChange={setTextures}
            error={errors.textures}
          />
          <Choices
            legend="Diets it suits"
            options={DIET_TYPES}
            chosen={dietTypes}
            onChange={setDietTypes}
          />
          <TextareaField
            label="Method"
            value={instructions}
            error={errors.instructions}
            onChange={(e) => setInstructions(e.target.value)}
          />
          {recipe && (
            <CheckboxField
              label="Offer this recipe on menus"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={submit.isPending}>
              Save recipe
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Recipes() {
  const { can } = useUser();
  const kitchen = can('kitchen.manage');
  const recipes = useRecipes();
  const ingredients = useIngredients();
  const [recipe, setRecipe] = useState<RecipeEntry | 'new' | null>(null);
  const [ingredient, setIngredient] = useState<IngredientEntry | 'new' | null>(null);
  return (
    <div className="grid gap-4">
      <PageTitle title="Recipes" description="Dishes and the ingredients they are made from." />
      <Tabs
        label="Recipe catalogue"
        tabs={[
          {
            key: 'recipes',
            label: 'Recipes',
            content: (
              <div className="grid gap-3">
                {kitchen && (
                  <Button className="justify-self-start" onClick={() => setRecipe('new')}>
                    <Plus aria-hidden />
                    New recipe
                  </Button>
                )}
                <Panel title="Recipe catalogue">
                  <Loaded query={recipes}>
                    {(rows) =>
                      rows.length === 0 ? (
                        <EmptyState title="No recipes yet" />
                      ) : (
                        <ul aria-label="Recipes" className="divide-y text-sm">
                          {rows.map((row) => (
                            <li
                              key={row.id}
                              className="flex flex-wrap items-start justify-between gap-2 py-3"
                            >
                              <div className="min-w-0">
                                <p className="font-medium">{row.name}</p>
                                <p className="text-muted-foreground">
                                  {row.portions} portions · {row.textures.map(humanise).join(', ')}
                                  {row.dietTypes.length > 0 &&
                                    ` · suits ${row.dietTypes.map(humanise).join(', ')}`}
                                </p>
                                <p>
                                  {row.ingredients
                                    .map((i) => `${i.name} ${i.quantity} ${i.unit}`)
                                    .join(', ')}
                                </p>
                                {row.allergens.length > 0 && (
                                  <p className="font-medium">
                                    Allergens: {row.allergens.join(', ')}
                                  </p>
                                )}
                              </div>
                              <span className="flex items-center gap-2">
                                {!row.active && <Badge>Not offered</Badge>}
                                {kitchen && (
                                  <Button
                                    variant="secondary"
                                    aria-label={`Edit recipe: ${row.name}`}
                                    onClick={() => setRecipe(row)}
                                  >
                                    Edit
                                  </Button>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )
                    }
                  </Loaded>
                </Panel>
              </div>
            ),
          },
          {
            key: 'ingredients',
            label: 'Ingredients',
            content: (
              <div className="grid gap-3">
                {kitchen && (
                  <Button className="justify-self-start" onClick={() => setIngredient('new')}>
                    <Plus aria-hidden />
                    New ingredient
                  </Button>
                )}
                <Panel title="Ingredient list">
                  <Loaded query={ingredients}>
                    {(rows) =>
                      rows.length === 0 ? (
                        <EmptyState title="No ingredients yet" />
                      ) : (
                        <ul aria-label="Ingredients" className="divide-y text-sm">
                          {rows.map((row) => (
                            <li
                              key={row.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2"
                            >
                              <span>
                                <span className="font-medium">{row.name}</span> · {row.unit}
                                {row.allergens.length > 0 &&
                                  ` · allergens: ${row.allergens.join(', ')}`}
                              </span>
                              <span className="flex items-center gap-2">
                                {!row.active && <Badge>Not in use</Badge>}
                                {kitchen && (
                                  <Button
                                    variant="secondary"
                                    aria-label={`Edit ingredient: ${row.name}`}
                                    onClick={() => setIngredient(row)}
                                  >
                                    Edit
                                  </Button>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )
                    }
                  </Loaded>
                </Panel>
              </div>
            ),
          },
        ]}
      />
      {recipe && ingredients.data && (
        <RecipeDialog
          recipe={recipe === 'new' ? undefined : recipe}
          ingredients={ingredients.data}
          onClose={() => setRecipe(null)}
        />
      )}
      {ingredient && (
        <IngredientDialog
          ingredient={ingredient === 'new' ? undefined : ingredient}
          onClose={() => setIngredient(null)}
        />
      )}
    </div>
  );
}
