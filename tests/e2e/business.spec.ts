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

async function chooseByText(page: Page, label: string, text: string) {
  const select = dialogOf(page).getByLabel(label, { exact: true });
  const option = select.locator('option', { hasText: text });
  await expect(option).toHaveCount(1);
  await select.selectOption((await option.getAttribute('value'))!);
}

const rowOf = (page: Page, list: string, text: string) =>
  page.getByRole('list', { name: list }).locator(':scope > li').filter({ hasText: text });

test('a purchase is requested, approved, ordered and received into stock', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  const reason = `Test restock ${unique()}`;

  const cook = await as(browser, 'Kitchen Manager');
  await openPage(cook, 'Purchase requests');
  await cook.getByRole('button', { name: 'New request' }).click();
  await dialogOf(cook).getByLabel('Why it is needed').fill(reason);
  await chooseByText(cook, 'Catalogue item', 'Examination gloves');
  await dialogOf(cook).getByLabel('Quantity', { exact: true }).fill('2');
  await submitDialog(cook, 'Send request');

  const admin = await as(browser, 'Admin');
  await openPage(admin, 'Purchase requests');
  await admin.getByLabel('Search requests').fill(reason);
  await rowOf(admin, 'Purchase requests', reason)
    .getByRole('button', { name: /^Approve/ })
    .click();
  await expect(rowOf(admin, 'Purchase requests', reason)).toContainText('Approved');

  await signInAs(page, 'Inventory Officer');
  await expect(page.getByRole('heading', { name: 'Inventory', exact: true })).toBeVisible();
  await openPage(page, 'Purchase requests');
  await page.getByLabel('Search requests').fill(reason);
  const request = rowOf(page, 'Purchase requests', reason);
  await request.getByRole('button', { name: /^Create order/ }).click();
  await chooseByText(page, 'Supplier', 'Island Care Supplies');
  await dialogOf(page).getByLabel('Currency').fill('LKR');
  await dialogOf(page).getByLabel('Price each').fill('800');
  await submitDialog(page, 'Save order');
  await expect(request).toContainText('Ordered');
  const reference = (await request.innerText()).match(/PO-\d{4}-\d+/)![0];

  await openPage(admin, 'Purchase orders');
  await admin.getByLabel('Search by reference or supplier').fill(reference);
  await admin.getByRole('link', { name: new RegExp(reference) }).click();
  await admin.getByRole('button', { name: 'Approve order' }).click();
  await expect(admin.getByRole('button', { name: 'Approve order' })).toHaveCount(0);

  await openPage(page, 'Purchase orders');
  await page.getByLabel('Search by reference or supplier').fill(reference);
  await page.getByRole('link', { name: new RegExp(reference) }).click();
  await page.getByRole('button', { name: 'Receive goods' }).click();
  await chooseByText(page, 'Into location', 'Main store');
  await dialogOf(page).getByLabel('Supplier’s delivery note number').fill(`DN-${unique()}`);
  await submitDialog(page, 'Record receipt');
  await expect(page.getByText('Received', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Goods received' })).toContainText('delivery note');

  await openPage(page, 'Stock');
  await page.getByRole('tab', { name: 'Movements' }).click();
  await expect(page.getByRole('list', { name: 'Movement history' })).toContainText('+200 piece');
  expect(errors).toEqual([]);
  await cook.context().close();
  await admin.context().close();
});

test('a fault is reported, repaired and verified by the person who reported it', async ({
  page,
  browser,
}) => {
  test.setTimeout(210_000);
  const errors = collectErrors(page);
  const title = `Test tap leak ${unique()}`;

  await signInAs(page, 'Nurse');
  await openPage(page, 'Maintenance requests');
  await page.getByRole('button', { name: 'Report a problem' }).click();
  await dialogOf(page).getByLabel('What is wrong').fill(title);
  await dialogOf(page).getByLabel('Details').fill('Fictional leak');
  await submitDialog(page, 'Send report');

  const officer = await as(browser, 'Maintenance Officer');
  await openPage(officer, 'Maintenance requests');
  await officer.getByLabel('Search requests').fill(title);
  await rowOf(officer, 'Maintenance requests', title)
    .getByRole('button', { name: /^Open work order/ })
    .click();
  await dialogOf(officer).getByLabel('Checklist').fill('No leak after test');
  await submitDialog(officer, 'Open work order');
  await rowOf(officer, 'Maintenance requests', title).getByRole('link', { name: /^WO-/ }).click();
  await officer.getByRole('button', { name: 'Start work' }).click();
  await submitDialog(officer, 'Confirm');
  await officer.getByRole('button', { name: 'Complete work' }).click();
  await dialogOf(officer).getByLabel('What was done').fill('Fictional washer replaced');
  await dialogOf(officer).getByLabel('Result').selectOption('PASS');
  await submitDialog(officer, 'Record completion');
  await expect(officer.getByRole('button', { name: 'Verify work' })).toHaveCount(0);

  await page.reload();
  await page.getByLabel('Search requests').fill(title);
  await rowOf(page, 'Maintenance requests', title).getByRole('link', { name: /^WO-/ }).click();
  await page.getByRole('button', { name: 'Verify work' }).click();
  await submitDialog(page, 'Confirm the work');
  await expect(page.getByRole('list', { name: 'Work history' })).toContainText('Verified');
  expect(errors).toEqual([]);
  await officer.context().close();
});

test('an invoice is issued, part paid and credited by two people', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  const payer = `Fictional Payer ${unique()}`;

  await signInAs(page, 'Finance Officer');
  await openPage(page, 'Invoices');
  await page.getByRole('button', { name: 'New invoice' }).click();
  await chooseByText(page, 'Resident', 'Sunil');
  await dialogOf(page).getByLabel('Currency').fill('LKR');
  await dialogOf(page).getByLabel('Who pays').fill(payer);
  await dialogOf(page).getByLabel('Description').fill('Fictional fee');
  await dialogOf(page).getByLabel('Amount each').fill('1000');
  await submitDialog(page, 'Save draft');
  await page.getByLabel('Search by number, payer or resident').fill(payer);
  // The other browser project bills the same resident: wait for the search to narrow the list.
  await expect(page.getByRole('list', { name: 'Invoices' }).locator(':scope > li')).toHaveCount(1);
  await rowOf(page, 'Invoices', 'Sunil').getByRole('link').click();
  await page.getByRole('button', { name: 'Issue invoice' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Invoice INV-/ })).toBeVisible();
  const invoicePath = new URL(page.url()).pathname;

  await page.getByRole('button', { name: 'Record payment' }).click();
  await dialogOf(page).getByLabel('Amount received').fill('400');
  await dialogOf(page).getByLabel('Bank, cheque or terminal reference').fill('4111 1111 1111 1111');
  await dialogOf(page).getByRole('button', { name: 'Record payment' }).click();
  await expect(dialogOf(page)).toContainText('Never enter a card number');
  await dialogOf(page).getByLabel('Bank, cheque or terminal reference').fill(`TX-${unique()}`);
  await submitDialog(page, 'Record payment');
  await expect(page.getByText('Part paid', { exact: true })).toBeVisible();
  await page.getByRole('list', { name: 'Payments applied' }).getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1, name: /^Receipt RCT-/ })).toBeVisible();

  await page.goto(invoicePath);
  await page.getByRole('button', { name: 'Credit or debit' }).click();
  await dialogOf(page).getByLabel('Amount').fill('100');
  await dialogOf(page).getByLabel('Reason').fill('Fictional goodwill');
  await submitDialog(page, 'Propose adjustment');
  await expect(page.getByRole('list', { name: 'Adjustments' })).toContainText('Proposed');
  await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0);

  const admin = await as(browser, 'Admin');
  await admin.goto(invoicePath.replace('/finance-officer/', '/admin/'));
  await admin.getByRole('button', { name: /^Approve/ }).click();
  await expect(admin.getByRole('list', { name: 'Adjustments' })).toContainText('Approved');
  await expect(admin.getByText('LKR 500.00')).toBeVisible();
  expect(errors).toEqual([]);
  await admin.context().close();
});

test('tax, billing accounts, statements and platform billing have usable screens', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const errors = collectErrors(page);
  const code = `T${unique()}`;

  await signInAs(page, 'Finance Officer');
  await openPage(page, 'Billing plans');
  await page.getByRole('tab', { name: 'Tax and rules' }).click();
  await page.getByRole('button', { name: 'Add tax rate' }).click();
  await dialogOf(page).getByLabel('Code').fill(code);
  await dialogOf(page).getByLabel('Name on the invoice').fill('Fictional tax');
  await dialogOf(page).getByLabel('Rate (%)').fill('5');
  await submitDialog(page, 'Save tax rate');
  await expect(page.getByRole('list', { name: 'Tax rates' })).toContainText(code.toUpperCase());
  await expectAccessibleLayout(page);

  await openPage(page, 'Resident billing');
  await page.getByRole('link', { name: /^Account and statement: Sunil/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: /^Account of Sunil/ })).toBeVisible();
  const contact = `Fictional Contact ${unique()}`;
  await page.getByRole('button', { name: 'Add contact' }).click();
  await dialogOf(page).getByLabel('Name', { exact: true }).fill(contact);
  await dialogOf(page).getByLabel('Telephone').fill('0110000000');
  await submitDialog(page, 'Save contact');
  await expect(page.getByRole('list', { name: 'Billing contacts' })).toContainText(contact);
  await expectAccessibleLayout(page);

  await openPage(page, 'Financial reports');
  await expect(page.getByRole('button', { name: 'Export by resident' })).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);

  const platform = await as(browser, 'Super Admin');
  await openPage(platform, 'Plans & subscriptions');
  await platform
    .getByRole('link', { name: /^Billing of / })
    .first()
    .click();
  await expect(platform.getByRole('button', { name: /^Grace period/ })).toBeVisible();
  await expectAccessibleLayout(platform);
  await platform.context().close();
});

const PAGES: [RoleName, string, [path: string, heading: string][]][] = [
  [
    'Inventory Officer',
    'inventory-officer',
    [
      ['inventory-stock', 'Stock'],
      ['inventory-items', 'Item catalogue'],
      ['inventory-locations', 'Stock locations'],
      ['inventory-counts', 'Stock counts'],
      ['purchase-requests', 'Purchase requests'],
      ['purchase-orders', 'Purchase orders'],
      ['suppliers', 'Suppliers'],
      ['inventory-reports', 'Inventory reports'],
      ['procurement-reports', 'Procurement reports'],
    ],
  ],
  [
    'Maintenance Officer',
    'maintenance-officer',
    [
      ['maintenance-requests', 'Maintenance requests'],
      ['work-orders', 'Work orders'],
      ['assets', 'Asset register'],
      ['maintenance-planning', 'Maintenance planning'],
      ['maintenance-reports', 'Maintenance reports'],
    ],
  ],
  [
    'Finance Officer',
    'finance-officer',
    [
      ['billing', 'Resident billing'],
      ['billing-plans', 'Billing plans'],
      ['invoices', 'Invoices'],
      ['payments', 'Payments'],
      ['refunds', 'Refunds'],
      ['payables', 'Accounts payable'],
      ['expenses', 'Expenses'],
      ['ledger', 'Ledger'],
      ['finance-reports', 'Financial reports'],
      ['payment-settings', 'Payment settings'],
    ],
  ],
];

for (const [role, slug, pages] of PAGES) {
  test(`${role} business pages are accessible and fit the screen`, async ({ page }) => {
    test.setTimeout(240_000);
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

test('a supplier record holds products, contracts and documents', async ({ page }) => {
  const errors = collectErrors(page);
  const stamp = unique();
  await signInAs(page, 'Inventory Officer');
  await openPage(page, 'Suppliers');
  await page.getByRole('link', { name: 'Island Care Supplies' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Island Care Supplies' })).toBeVisible();
  await page.getByRole('button', { name: 'Add product' }).click();
  await dialogOf(page).getByLabel('Product', { exact: true }).fill(`Test product ${stamp}`);
  await submitDialog(page, 'Save product');
  await expect(page.getByRole('list', { name: 'Products' })).toContainText(stamp);
  await page.getByRole('button', { name: 'Add contract' }).click();
  await dialogOf(page).getByLabel('Contract reference').fill(`TC-${stamp}`);
  await dialogOf(page).getByLabel('What it covers').fill('Fictional supply');
  await submitDialog(page, 'Save contract');
  await expect(page.getByRole('list', { name: 'Contracts' })).toContainText(stamp);
  await page.getByLabel('Document title').fill(`Test agreement ${stamp}`);
  await page.getByLabel(/^Upload a PDF/).setInputFiles({
    name: 'fictional.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 fictional'),
  });
  await expect(page.getByRole('list', { name: 'Documents' })).toContainText(stamp);
  await expectAccessibleLayout(page);

  await openPage(page, 'Purchase orders');
  await page.getByRole('link', { name: 'Procurement report' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Procurement reports' })).toBeVisible();
  await expect(page.getByText('Deliveries received')).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});

test('an asset shows its printable tag', async ({ page }) => {
  const errors = collectErrors(page);
  await signInAs(page, 'Maintenance Officer');
  await openPage(page, 'Asset register');
  await page.getByRole('link', { name: /LS-HOIST-01/ }).click();
  await expect(page.getByRole('img', { name: 'QR code for asset tag LS-HOIST-01' })).toBeVisible();
  await expectAccessibleLayout(page);
  expect(errors).toEqual([]);
});
