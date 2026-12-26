import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  collectErrors,
  expectAccessibleLayout,
  openPage,
  type RoleName,
  signInAs,
  unique,
} from './support';

const dialogOf = (page: Page) => page.getByRole('dialog');

async function submitDialog(page: Page, button: string) {
  await dialogOf(page).getByRole('button', { name: button, exact: true }).click();
  await expect(dialogOf(page)).toHaveCount(0);
}

async function as(browser: Browser, role: RoleName): Promise<Page> {
  const context = await browser.newContext({ ...test.info().project.use });
  const page = await context.newPage();
  await signInAs(page, role);
  return page;
}

/** Each browser project has its own day. Meals are prepared at most a day ahead. */
const dayAhead = () => (test.info().project.name === 'mobile' ? 1 : 0);
const facilityDay = (offset: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(
    new Date(Date.now() + offset * 86_400_000),
  );
const monday = (day: string) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1 - (date.getUTCDay() || 7));
  return date.toISOString().slice(0, 10);
};
const longDay = (day: string) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

test('a dish is added, put on a menu, approved, reviewed for an allergy and prepared', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  const tag = unique();
  // Sunil's seeded diet is soft and low salt, so a regular dish raises warnings.
  const dish = `Test stew ${tag}`;
  const day = facilityDay(dayAhead());

  await signInAs(page, 'Kitchen Manager');
  await openPage(page, 'Recipes');
  await page.getByRole('tab', { name: 'Ingredients' }).click();
  await page.getByRole('button', { name: 'New ingredient' }).click();
  await dialogOf(page).getByLabel('Name').fill(`Test root ${tag}`);
  await submitDialog(page, 'Save ingredient');
  await page.getByRole('tab', { name: 'Recipes' }).click();
  await page.getByRole('button', { name: 'New recipe' }).click();
  await dialogOf(page).getByLabel('Dish name').fill(dish);
  await dialogOf(page)
    .getByLabel('Ingredient 1', { exact: true })
    .selectOption({ label: `Test root ${tag} (kg)` });
  await dialogOf(page).getByLabel('Quantity 1').fill('2');
  await submitDialog(page, 'Save recipe');
  await expect(page.getByRole('list', { name: 'Recipes' })).toContainText(dish);

  await openPage(page, 'Menus');
  if (monday(day) !== monday(facilityDay(0))) {
    await page.getByRole('button', { name: 'Next week' }).click();
  }
  await page.getByRole('button', { name: `Edit menu: ${longDay(day)}` }).click();
  const lunch = dialogOf(page).getByRole('group', { name: 'Lunch' });
  await lunch.getByLabel(dish).click();
  await expect(lunch.getByLabel(dish)).toBeChecked();
  await dialogOf(page).getByLabel('Usual lunch dish').selectOption({ label: dish });
  await submitDialog(page, 'Save menu');

  const nutritionist = await as(browser, 'Nutritionist');
  await openPage(nutritionist, 'Menus');
  if (monday(day) !== monday(facilityDay(0))) {
    await nutritionist.getByRole('button', { name: 'Next week' }).click();
  }
  await nutritionist.getByRole('button', { name: `Approve menu: ${longDay(day)}` }).click();
  await expect(
    nutritionist.getByRole('button', { name: `Approve menu: ${longDay(day)}` }),
  ).toHaveCount(0);

  await openPage(page, 'Meal orders');
  await page.getByLabel('Date').fill(day);
  await page.getByRole('button', { name: 'Order usual dish for everyone' }).click();
  await expect(page.getByRole('list', { name: 'Production list' })).toContainText(dish);
  await page.getByRole('button', { name: 'Set meal times' }).click();
  await dialogOf(page).getByLabel('Ready by (HH:MM)').fill('11:30');
  await dialogOf(page).getByLabel('Served at (HH:MM)').fill('12:00');
  await submitDialog(page, 'Save times');
  await expect(page.getByText('Ready by 11:30, served at 12:00.')).toBeVisible();
  const orders = page.getByRole('list', { name: 'Meal orders' });
  const sunil = orders.locator(':scope > li').filter({ hasText: 'Sunil' });
  await expect(sunil).toContainText('Soft food');
  await expect(sunil).toContainText(dish);
  await expect(sunil).toContainText('Waiting for review');
  await sunil.getByRole('button', { name: /^Mark prepared/ }).click();
  await expect(page.getByText('A nurse or nutritionist must review')).toBeVisible();

  await openPage(nutritionist, 'Meal orders');
  await nutritionist.getByLabel('Date').fill(day);
  await nutritionist.getByRole('button', { name: /^Review warnings: Sunil/ }).click();
  await dialogOf(nutritionist)
    .getByLabel('Why this meal is acceptable')
    .fill('Fictional: kitchen will mash it');
  await submitDialog(nutritionist, 'Accept this meal');

  await page.reload();
  await page.getByLabel('Date').fill(day);
  await expect(sunil).toContainText('Accepted by');
  await sunil.getByRole('button', { name: /^Mark prepared/ }).click();
  await expect(sunil).toContainText('Prepared');

  // Preparing before the review is refused with a 409, which the browser logs.
  expect(errors.filter((message) => !message.includes('status of 409'))).toEqual([]);
  await nutritionist.context().close();
});

test('a nutritionist assesses a resident and drafts a plan', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Nutritionist');
  await openPage(page, 'Diet requirements');
  // One resident per browser project: a resident has only one draft plan at a time.
  const person = test.info().project.name === 'mobile' ? 'Kamala' : 'Anoma';
  await page.getByLabel('Search by name').fill(person);
  await page
    .getByRole('list', { name: 'Diet requirements' })
    .getByRole('link', { name: new RegExp(person) })
    .click();
  const findings = `Fictional findings ${unique()}`;
  await page.getByRole('button', { name: 'New assessment' }).click();
  await dialogOf(page).getByLabel('Weight (kg)').fill('55.5');
  await dialogOf(page).getByLabel('Findings').fill(findings);
  await submitDialog(page, 'Save assessment');
  await expect(page.getByRole('list', { name: 'Nutritional assessments' })).toContainText(findings);
  await expect(page.getByRole('list', { name: 'Weight history' })).toContainText('55.5 kg');

  await page.getByRole('button', { name: 'Draft diet plan' }).click();
  await dialogOf(page).getByLabel('Foods to avoid').fill('Fictional food');
  await submitDialog(page, 'Save draft');
  await expect(page.getByRole('heading', { name: 'Draft diet plan' })).toBeVisible();

  const drink = `Fictional tea ${unique()}`;
  await page.getByRole('button', { name: 'Record intake or observation' }).click();
  await dialogOf(page).getByLabel('What was taken or noticed').fill(drink);
  await dialogOf(page).getByLabel('Fluid taken (ml)').fill('150');
  await submitDialog(page, 'Save entry');
  await expect(page.getByRole('list', { name: 'Intake entries' })).toContainText(drink);
  await expectAccessibleLayout(page);

  await openPage(page, 'Diet requirements');
  const template = `Fictional template ${unique()}`;
  await page.getByRole('button', { name: 'New template' }).click();
  await dialogOf(page).getByLabel('Name', { exact: true }).fill(template);
  await dialogOf(page).getByLabel('Daily energy target (kcal)').fill('1800');
  await submitDialog(page, 'Save template');
  await expect(page.getByRole('list', { name: 'Plan templates' })).toContainText(template);
  await expectAccessibleLayout(page);

  await openPage(page, 'Menus');
  await page.getByRole('button', { name: 'Show a month' }).click();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

const PAGES: [RoleName, string, [path: string, heading: string][]][] = [
  [
    'Kitchen Manager',
    'kitchen-manager',
    [
      ['diets', 'Diet requirements'],
      ['meals', 'Meal orders'],
      ['menus', 'Menus'],
      ['recipes', 'Recipes'],
      ['kitchen-stock', 'Kitchen stock'],
      ['food-safety', 'Food safety'],
      ['meal-reports', 'Meal reports'],
    ],
  ],
];

for (const [role, slug, pages] of PAGES) {
  test(`${role} meal pages are accessible and fit the screen`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await signInAs(page, role);
    await expectAccessibleLayout(page);
    for (const [path, heading] of pages) {
      await page.goto(`/${slug}/${path}`);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expectAccessibleLayout(page);
    }
    expect(errors).toEqual([]);
  });
}
