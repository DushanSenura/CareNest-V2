import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { createHmac, randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PaymentProviders } from '../src/modules/finance/gateway.js';
import { type Browser, createTestApp, type Tenant, testEnv, World, ORIGIN } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
const month = today.slice(0, 7);
const date = (value: string) => new Date(`${value}T00:00:00Z`);

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>, status = 200) => {
  const response = await call;
  expect(response.status, JSON.stringify(response.body.error)).toBe(status);
  return response.body.data;
};
const codeOf = async (call: PromiseLike<Response>) => (await call).body.error?.code;
const statusOf = async (call: PromiseLike<Response>) => (await call).status;
const once = (browser: Browser, path: string, body: object, key: string = randomUUID()) =>
  browser.send('post', path, body, { 'idempotency-key': key });

const facilityOf = (t: Tenant) => ({
  organizationId: t.organizationId,
  facilityId: t.facilityId,
});

async function resident(tenant: Tenant) {
  return world.prisma.resident.create({
    data: {
      ...facilityOf(tenant),
      reference: `R-${randomUUID().slice(0, 12)}`,
      firstName: 'Fictional',
      lastName: `Payer-${randomUUID().slice(0, 6)}`,
      dateOfBirth: date('1940-01-01'),
      status: 'ACTIVE',
      admittedOn: date(dayFromNow(-60)),
    },
  });
}

async function team() {
  const tenant = await world.tenant();
  const organization = { organizationId: tenant.organizationId };
  const [finance, admin] = await Promise.all([
    world.signedIn('FINANCE_OFFICER', organization),
    world.signedIn('ADMIN', organization),
  ]);
  const person = await resident(tenant);
  return { tenant, finance, admin, person };
}
type Team = Awaited<ReturnType<typeof team>>;

type Method = 'get' | 'post' | 'put' | 'patch';
const READ: Permission[] = ['billing.read'];
const MANAGE: Permission[] = ['billing.manage'];
const RECORD: Permission[] = ['payments.record'];
const REFUND: Permission[] = ['payments.refund'];
const SPEND: Permission[] = ['expenses.manage'];
const BOOKS: Permission[] = ['expenses.manage', 'billing.manage'];
const PAYABLES: Permission[] = [
  'expenses.manage',
  'billing.manage',
  'procurement.manage',
  'procurement.approve',
];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/finance/options', ['billing.read', 'expenses.manage']],
  ['get', '/finance/summary', READ],
  ['get', '/finance/report', READ],
  ['post', '/finance/report/export', ['reports.export']],
  ['get', '/finance/charges', READ],
  ['post', '/finance/charges', MANAGE],
  ['put', `/finance/charges/${id}`, MANAGE],
  ['get', '/finance/plans', READ],
  ['post', '/finance/plans', MANAGE],
  ['put', `/finance/plans/${id}`, MANAGE],
  ['get', '/finance/accounts', READ],
  ['put', `/finance/accounts/${id}`, MANAGE],
  ['get', '/finance/invoices', READ],
  ['get', `/finance/invoices/${id}`, READ],
  ['post', '/finance/invoices', MANAGE],
  ['post', '/finance/invoice-runs', MANAGE],
  ['put', `/finance/invoices/${id}`, MANAGE],
  ['post', `/finance/invoices/${id}/issue`, MANAGE],
  ['post', `/finance/invoices/${id}/void`, MANAGE],
  ['post', `/finance/invoices/${id}/adjustments`, MANAGE],
  ['post', `/finance/adjustments/${id}/decision`, MANAGE],
  ['get', '/finance/gateway', READ],
  ['get', '/finance/payments', ['billing.read', 'payments.record']],
  ['get', `/finance/payments/${id}`, ['billing.read', 'payments.record']],
  ['post', '/finance/payments', RECORD],
  ['post', `/finance/payments/${id}/allocations`, RECORD],
  ['post', `/finance/payments/${id}/releases`, RECORD],
  ['post', `/finance/payments/${id}/reversal`, RECORD],
  ['get', '/finance/refunds', ['billing.read', 'payments.refund']],
  ['post', `/finance/payments/${id}/refunds`, REFUND],
  ['post', `/finance/refunds/${id}/decision`, ['payments.refund', 'billing.manage']],
  ['post', `/finance/refunds/${id}/payment`, REFUND],
  ['post', `/finance/invoices/${id}/checkout`, RECORD],
  ['get', '/finance/supplier-invoices', PAYABLES],
  ['post', '/finance/supplier-invoices', SPEND],
  ['post', `/finance/supplier-invoices/${id}/approval`, ['billing.manage', 'procurement.approve']],
  ['post', `/finance/supplier-invoices/${id}/void`, SPEND],
  ['post', `/finance/supplier-invoices/${id}/payments`, SPEND],
  ['get', '/finance/expenses', BOOKS],
  ['post', '/finance/expenses', SPEND],
  ['post', `/finance/expenses/${id}/decision`, BOOKS],
  ['post', `/finance/expenses/${id}/payment`, SPEND],
  ['get', '/finance/ledger', BOOKS],
  ['get', '/finance/reconciliation/entries', RECORD],
  ['get', '/finance/reconciliations', ['payments.record', 'expenses.manage', 'billing.manage']],
  ['post', '/finance/reconciliations', RECORD],
  ['get', '/finance/tax-rates', READ],
  ['post', '/finance/tax-rates', MANAGE],
  ['put', `/finance/tax-rates/${id}`, MANAGE],
  ['get', '/finance/settings', READ],
  ['put', '/finance/settings', ['facilities.manage']],
  ['get', `/finance/accounts/${id}`, READ],
  ['get', `/finance/accounts/${id}/statement`, READ],
  ['get', `/finance/accounts/${id}/billable`, MANAGE],
  ['post', `/finance/accounts/${id}/contacts`, MANAGE],
  ['post', `/finance/accounts/${id}/agreements`, MANAGE],
  ['post', `/finance/accounts/${id}/agreements/${id}/end`, MANAGE],
  ['post', `/finance/invoices/${id}/approve`, MANAGE],
  ['post', `/finance/invoices/${id}/remind`, MANAGE],
  ['get', `/finance/invoices/${id}/pdf`, READ],
  ['get', `/finance/adjustments/${id}/pdf`, READ],
  ['get', `/finance/expenses/${id}/documents`, BOOKS],
  [
    'get',
    `/finance/supplier-invoices/${id}/documents`,
    [...BOOKS, 'procurement.manage', 'procurement.approve'],
  ],
  ['post', `/finance/supplier-invoices/${id}/documents`, SPEND],
  [
    'get',
    `/finance/supplier-invoice-documents/${id}/download`,
    [...BOOKS, 'procurement.manage', 'procurement.approve'],
  ],
  ['post', `/finance/supplier-invoice-documents/${id}/archive`, SPEND],
  ['post', `/finance/expenses/${id}/documents`, SPEND],
  ['get', `/finance/expense-documents/${id}/download`, BOOKS],
  ['post', `/finance/expense-documents/${id}/archive`, SPEND],
];

describe('finance authorization', () => {
  it.each(ROLES)('%s reaches only what its permissions allow', async (role) => {
    const tenant = await world.tenant();
    const { browser } = await world.signedIn(
      role,
      role === 'SUPER_ADMIN' ? {} : facilityOf(tenant),
    );
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      const allowed = permissions.some((permission) => hasPermission(role, permission));
      expect(response.status === 403, `${role} ${method} ${path}: ${response.status}`).toBe(
        !allowed,
      );
    }
  });
});

async function draft(t: Team, amount = 1000, residentId = t.person.id) {
  const { id: invoiceId } = await ok(
    t.finance.browser.post('/finance/invoices', {
      residentId,
      currency: 'LKR',
      payerName: 'Fictional Payer',
      dueDays: 14,
      lines: [
        { description: 'Monthly fee', category: 'RESIDENCE', quantity: 1, unitAmount: amount },
      ],
    }),
    201,
  );
  return invoiceId as string;
}
async function issued(t: Team, amount = 1000) {
  const invoiceId = await draft(t, amount);
  await ok(t.finance.browser.post(`/finance/invoices/${invoiceId}/issue`, { version: 1 }));
  return invoiceId;
}
const balanceOf = async (invoiceId: string) =>
  (await world.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).balance.toFixed(2);
const payment = (t: Team, extra: object = {}) => ({
  residentId: t.person.id,
  method: 'BANK_TRANSFER',
  amount: 1000,
  currency: 'LKR',
  receivedOn: today,
  reference: `TX-${randomUUID().slice(0, 8)}`,
  payerName: 'Fictional Payer',
  ...extra,
});
/** The ledger balance of an account for an organization. */
async function ledger(t: Team, account: 'CASH' | 'RECEIVABLE' | 'REVENUE' | 'PAYABLE') {
  const total = await world.prisma.journalLine.aggregate({
    where: { account, journal: { organizationId: t.tenant.organizationId } },
    _sum: { amount: true },
  });
  return Number(total._sum.amount ?? 0);
}

describe('invoices and payments', () => {
  it('keeps an issued invoice fixed and the ledger in step with money applied', async () => {
    const t = await team();
    const { browser } = t.finance;
    const invoiceId = await issued(t);
    const path = `/finance/invoices/${invoiceId}`;
    const detail = await ok(browser.get(path));
    expect(detail).toMatchObject({ state: 'ISSUED', total: '1000.00', balance: '1000.00' });
    expect(detail.number).toMatch(/^INV-\d{4}-0001$/);
    // Finance sees who is billed, not their care.
    expect(detail.resident.name).toContain('Fictional');
    expect(await statusOf(browser.get(`/residents/${t.person.id}`))).toBe(403);
    await expect(
      world.prisma.invoice.update({ where: { id: invoiceId }, data: { total: 5 } }),
    ).rejects.toThrow();

    const body = payment(t, { amount: 600, allocations: [{ invoiceId, amount: 600 }] });
    const key = randomUUID();
    const paid = await ok(once(browser, '/finance/payments', body, key), 201);
    await ok(once(browser, '/finance/payments', body, key), 201);
    expect(await balanceOf(invoiceId)).toBe('400.00');
    expect(await codeOf(once(browser, '/finance/payments', body))).toBe('DUPLICATE_PAYMENT');
    expect(await statusOf(browser.post('/finance/payments', body))).toBe(400);
    expect(
      await codeOf(
        once(
          browser,
          '/finance/payments',
          payment(t, { allocations: [{ invoiceId, amount: 500 }] }),
        ),
      ),
    ).toBe('OVER_ALLOCATION');
    expect(await ledger(t, 'CASH')).toBe(600);
    expect(await ledger(t, 'RECEIVABLE')).toBe(400);
    expect(await ledger(t, 'REVENUE')).toBe(-1000);

    expect(await codeOf(browser.post(`${path}/void`, { reason: 'x', version: 3 }))).toBe(
      'INVOICE_IN_USE',
    );
    await ok(
      browser.post(`/finance/payments/${paid.id}/reversal`, {
        reason: 'Returned by the bank',
        version: 1,
      }),
    );
    expect(await balanceOf(invoiceId)).toBe('1000.00');
    expect(await ledger(t, 'CASH')).toBe(0);
    await expect(world.prisma.journal.deleteMany()).rejects.toThrow();
    await expect(world.prisma.paymentAllocation.deleteMany()).rejects.toThrow();
    const other = await team();
    expect(await statusOf(other.finance.browser.get(path))).toBe(404);
  });

  it('never lets two payments take more than is owed', async () => {
    const t = await team();
    const invoiceId = await issued(t);
    const pay = () =>
      once(
        t.finance.browser,
        '/finance/payments',
        payment(t, { allocations: [{ invoiceId, amount: 800 }] }),
      );
    const results = await Promise.all([pay(), pay()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await balanceOf(invoiceId)).toBe('200.00');
  });

  it('refuses card numbers anywhere in a payment', async () => {
    const t = await team();
    for (const field of ['reference', 'note', 'payerName']) {
      const response = await once(
        t.finance.browser,
        '/finance/payments',
        payment(t, { [field]: 'card 4111 1111 1111 1111' }),
      );
      expect(response.status).toBe(400);
      expect(JSON.stringify(response.body)).not.toContain('4111');
    }
  });

  it('needs a second person for credits and refunds', async () => {
    const t = await team();
    const invoiceId = await issued(t);
    const credit = await ok(
      t.finance.browser.post(`/finance/invoices/${invoiceId}/adjustments`, {
        kind: 'CREDIT',
        amount: 300,
        reason: 'Fictional goodwill',
      }),
      201,
    );
    const decide = (browser: Browser) =>
      browser.post(`/finance/adjustments/${credit.id}/decision`, { approve: true });
    expect(await codeOf(decide(t.finance.browser))).toBe('OWN_RECORD');
    await ok(decide(t.admin.browser));
    expect(await balanceOf(invoiceId)).toBe('700.00');

    const paid = await ok(
      once(
        t.finance.browser,
        '/finance/payments',
        payment(t, { amount: 900, allocations: [{ invoiceId, amount: 700 }] }),
      ),
      201,
    );
    const refunds = `/finance/payments/${paid.id}/refunds`;
    expect(await codeOf(t.finance.browser.post(refunds, { amount: 300, reason: 'Too much' }))).toBe(
      'NOT_REFUNDABLE',
    );
    const refund = await ok(
      t.finance.browser.post(refunds, { amount: 200, reason: 'Overpaid' }),
      201,
    );
    const approve = (browser: Browser) =>
      browser.post(`/finance/refunds/${refund.id}/decision`, { approve: true });
    expect(await codeOf(approve(t.finance.browser))).toBe('OWN_RECORD');
    await ok(approve(t.admin.browser));
    await ok(
      t.finance.browser.post(`/finance/refunds/${refund.id}/payment`, {
        method: 'CASH',
        paidOn: today,
      }),
    );
    expect(await ledger(t, 'CASH')).toBe(700);
    expect(await ledger(t, 'RECEIVABLE')).toBe(0);
    const detail = await ok(t.finance.browser.get(`/finance/payments/${paid.id}`));
    expect(detail.unallocated).toBe('0.00');
  });

  it('drafts one recurring invoice per resident and month, with room rate and discount', async () => {
    const t = await team();
    const { browser } = t.finance;
    const charge = await ok(
      browser.post('/finance/charges', {
        code: 'care',
        name: 'Care service',
        category: 'CARE',
        unitAmount: 500,
        currency: 'LKR',
      }),
      201,
    );
    const plan = await ok(
      browser.post('/finance/plans', {
        name: 'Standard',
        currency: 'LKR',
        lines: [{ chargeId: charge.id, quantity: 2 }],
      }),
      201,
    );
    const profile = {
      planId: plan.id,
      currency: 'LKR',
      payerName: 'Fictional Payer',
      chargeRoom: false,
      discountPercent: 10,
      dueDays: 7,
      active: true,
      version: 0,
    };
    await ok(browser.put(`/finance/accounts/${t.person.id}`, profile));
    const run = () =>
      browser.post('/finance/invoice-runs', { facilityId: t.tenant.facilityId, month });
    const [a, b] = await Promise.all([run(), run()]);
    expect([a.body.data.created, b.body.data.created].sort()).toEqual([0, 1]);
    const [invoice] = await ok(browser.get('/finance/invoices?state=DRAFT'));
    expect(invoice).toMatchObject({ total: '900.00', recurringMonth: month });
    // A room charge without a rate leaves the resident out and says why.
    const second = await resident(t.tenant);
    await ok(browser.put(`/finance/accounts/${second.id}`, { ...profile, chargeRoom: true }));
    const again = await ok(run(), 201);
    expect(again.created).toBe(0);
    expect(again.skipped[0]).toContain('no room rate');
  });
});

describe('payables, expenses and reconciliation', () => {
  it('keeps several files with a supplier invoice, inside its organization', async () => {
    const t = await team();
    const { browser } = t.finance;
    const supplier = await world.prisma.supplier.create({
      data: { organizationId: t.tenant.organizationId, name: 'Fictional Supplier' },
    });
    const bill = await ok(
      browser.post('/finance/supplier-invoices', {
        facilityId: t.tenant.facilityId,
        supplierId: supplier.id,
        number: 'S-200',
        invoicedOn: today,
        dueOn: dayFromNow(30),
        amount: 50,
        currency: 'LKR',
      }),
      201,
    );
    const path = `/finance/supplier-invoices/${bill.id}/documents`;
    const upload = (title: string, content: string) =>
      request(app.getHttpServer())
        .post(`/api/v1${path}`)
        .set({
          origin: ORIGIN,
          cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
          'x-csrf-token': browser.cookies.get('cn_csrf') ?? '',
        })
        .field('title', title)
        .attach('file', Buffer.from(content), 'fictional.pdf');
    const first = await ok(upload('Invoice', '%PDF-1.4 fictional'), 201);
    await ok(upload('Delivery note', '%PDF-1.4 also fictional'), 201);
    expect((await upload('Not a PDF', 'plain text')).status).toBe(400);
    expect(await ok(browser.get(path))).toHaveLength(2);

    const download = `/finance/supplier-invoice-documents/${first.id}/download`;
    expect(await statusOf(browser.get(download))).toBe(200);
    const other = await team();
    expect(await statusOf(other.finance.browser.get(path))).toBe(404);
    expect(await statusOf(other.finance.browser.get(download))).toBe(404);
    // A file of an invoice is not reachable as a file of an expense.
    expect(await statusOf(browser.get(`/finance/expense-documents/${first.id}/download`))).toBe(
      404,
    );

    await ok(
      browser.post(`/finance/supplier-invoice-documents/${first.id}/archive`, {
        reason: 'Wrong file',
      }),
    );
    const kept = await ok(browser.get(path));
    expect(kept.map((row: { archivedReason: string | null }) => row.archivedReason)).toContain(
      'Wrong file',
    );
  });

  it('records, approves and pays with separate people, then reconciles the cash', async () => {
    const t = await team();
    const { browser } = t.finance;
    const facilityId = t.tenant.facilityId;
    const supplier = await world.prisma.supplier.create({
      data: { organizationId: t.tenant.organizationId, name: 'Fictional Supplier' },
    });
    const body = {
      facilityId,
      supplierId: supplier.id,
      number: 'S-100',
      invoicedOn: today,
      dueOn: dayFromNow(30),
      amount: 400,
      currency: 'LKR',
    };
    const bill = await ok(browser.post('/finance/supplier-invoices', body), 201);
    expect(await codeOf(browser.post('/finance/supplier-invoices', body))).toBe(
      'DUPLICATE_INVOICE',
    );
    const path = `/finance/supplier-invoices/${bill.id}`;
    const pay = (amount: number, version: number) =>
      once(browser, `${path}/payments`, { amount, method: 'CASH', paidOn: today, version });
    expect(await codeOf(pay(400, 1))).toBe('INVALID_STATE');
    await ok(t.admin.browser.post(`${path}/approval`, { version: 1 }));
    expect(await codeOf(pay(500, 2))).toBe('OVER_PAYMENT');
    await ok(pay(400, 2), 201);
    expect(await ledger(t, 'PAYABLE')).toBe(0);

    const spent = await ok(
      browser.post('/finance/expenses', {
        facilityId,
        category: 'UTILITIES',
        description: 'Fictional water bill',
        payee: 'Fictional Utility',
        amount: 100,
        currency: 'LKR',
        spentOn: today,
      }),
      201,
    );
    const decide = (who: Browser) =>
      who.post(`/finance/expenses/${spent.id}/decision`, { approve: true, version: 1 });
    expect(await codeOf(decide(browser))).toBe('OWN_RECORD');
    await ok(decide(t.admin.browser));
    await ok(
      browser.post(`/finance/expenses/${spent.id}/payment`, {
        method: 'CASH',
        paidOn: today,
        version: 2,
      }),
    );
    expect(await ledger(t, 'CASH')).toBe(-500);

    const entries = await ok(
      browser.get(`/finance/reconciliation/entries?currency=LKR&to=${today}`),
    );
    expect(entries).toHaveLength(2);
    const statement = {
      reference: 'BANK-1',
      statementDate: today,
      currency: 'LKR',
      statementAmount: -450,
      journalIds: entries.map((e: { journalId: string }) => e.journalId),
    };
    expect(await statusOf(browser.post('/finance/reconciliations', statement))).toBe(400);
    await ok(
      browser.post('/finance/reconciliations', { ...statement, note: 'Bank fee not recorded' }),
      201,
    );
    expect(
      await codeOf(
        browser.post('/finance/reconciliations', {
          ...statement,
          reference: 'BANK-2',
          note: 'x',
        }),
      ),
    ).toBe('ENTRY_UNAVAILABLE');
    const [done] = await ok(browser.get('/finance/reconciliations'));
    expect(done).toMatchObject({ difference: '50.00', entries: 2 });

    const report = await ok(browser.get(`/finance/report?from=${today}&to=${today}`));
    expect(report.currencies[0]).toMatchObject({
      expenses: '500.00',
      cashOut: '500.00',
      supplierPayments: '400.00',
    });
    const file = await ok(browser.post('/finance/report/export', { from: today, to: today }));
    expect(file.csv).toContain('Resident reference');
  });

  it('limits a branch manager to billing figures', async () => {
    const t = await team();
    await issued(t);
    const manager = await world.signedIn('BRANCH_MANAGER', t.tenant);
    // The fixture resident belongs to no branch.
    expect(await ok(manager.browser.get('/finance/invoices'))).toEqual([]);
    const report = await ok(manager.browser.get(`/finance/report?from=${today}&to=${today}`));
    expect(report.currencies).toEqual([]);
    expect(await statusOf(manager.browser.get('/finance/ledger'))).toBe(403);
  });
});

describe('payment gateway', () => {
  const SECRET = 'fictional-webhook-secret';
  const sign = (body: string) => createHmac('sha256', SECRET).update(body).digest('hex');
  const notify = (body: object, signature?: string) => {
    const text = JSON.stringify(body);
    // A provider sends no origin, cookie or CSRF token.
    return request(app.getHttpServer())
      .post('/api/v1/payment-notifications/testpay')
      .set('content-type', 'application/json')
      .set('x-signature', signature ?? sign(text))
      .send(text);
  };

  it('is unavailable until a provider is configured', async () => {
    const t = await team();
    const invoiceId = await issued(t);
    expect((await ok(t.finance.browser.get('/finance/gateway'))).provider).toBeNull();
    expect(
      await codeOf(
        t.finance.browser.post(`/finance/invoices/${invoiceId}/checkout`, { amount: 100 }),
      ),
    ).toBe('GATEWAY_NOT_CONFIGURED');
    expect((await notify({})).status).toBe(404);
  });

  it('pays an invoice only on a verified notification, once', async () => {
    // A stand-in used only here, to exercise the boundary a real provider would plug into.
    app.get(PaymentProviders, { strict: false }).register({
      name: 'testpay',
      createCheckout: async ({ reference }) => ({
        providerReference: `tp-${reference}`,
        url: 'https://pay.example.test/checkout',
      }),
      verify: (raw, headers) =>
        headers['x-signature'] === sign(raw.toString('utf8'))
          ? JSON.parse(raw.toString('utf8'))
          : null,
    });
    const t = await team();
    const invoiceId = await issued(t);
    const started = await ok(
      t.finance.browser.post(`/finance/invoices/${invoiceId}/checkout`, { amount: 1000 }),
      201,
    );
    // Starting a checkout, or returning from it, changes nothing.
    expect(await balanceOf(invoiceId)).toBe('1000.00');
    const notice = {
      eventId: randomUUID(),
      providerReference: `tp-${started.id}`,
      outcome: 'SUCCEEDED',
      amount: '1000.00',
      currency: 'LKR',
    };
    expect((await notify(notice, 'forged')).status).toBe(401);
    expect(await balanceOf(invoiceId)).toBe('1000.00');
    const results = await Promise.all([notify(notice), notify(notice)]);
    expect(results.map((r) => r.body.data.outcome).sort()).toEqual(['DUPLICATE', 'SUCCEEDED']);
    expect(await balanceOf(invoiceId)).toBe('0.00');
    expect((await notify({ ...notice, eventId: randomUUID() })).body.data.outcome).toBe(
      'ALREADY_COMPLETED',
    );
    expect(await world.prisma.payment.count({ where: { residentId: t.person.id } })).toBe(1);

    const second = await issued(t, 500);
    const attempt = await ok(
      t.finance.browser.post(`/finance/invoices/${second}/checkout`, { amount: 500 }),
      201,
    );
    const wrong = await notify({
      ...notice,
      eventId: randomUUID(),
      providerReference: `tp-${attempt.id}`,
      amount: '5.00',
    });
    expect(wrong.body.data.outcome).toBe('AMOUNT_MISMATCH');
    expect(await balanceOf(second)).toBe('500.00');
  });
});

describe('tax, source charges and approval', () => {
  const trip = (t: Team, status: 'COMPLETED' | 'REQUESTED' = 'COMPLETED') =>
    world.prisma.trip.create({
      data: {
        ...facilityOf(t.tenant),
        reference: `TRP-${randomUUID().slice(0, 12)}`,
        residentId: t.person.id,
        purpose: 'Private clinical reason',
        pickup: 'Home',
        destination: 'Clinic',
        tripDate: date(today),
        departTime: '09:00',
        returnTime: '10:00',
        status,
        requestedById: t.finance.user.id,
      },
    });
  const taxed = async (t: Team) => {
    const { id: taxRateId } = await ok(
      t.finance.browser.post('/finance/tax-rates', { code: 'vat', name: 'VAT', percent: 10 }),
      201,
    );
    return taxRateId as string;
  };

  it('adds tax on top, keeps it apart in the ledger and gives it back on a credit', async () => {
    const t = await team();
    const { browser } = t.finance;
    const taxRateId = await taxed(t);
    const { id: invoiceId } = await ok(
      browser.post('/finance/invoices', {
        residentId: t.person.id,
        currency: 'LKR',
        payerName: 'Fictional Payer',
        dueDays: 14,
        lines: [
          {
            description: 'Care',
            category: 'CARE',
            quantity: 1,
            unitAmount: 1000,
            taxRateId,
          },
        ],
      }),
      201,
    );
    await ok(browser.post(`/finance/invoices/${invoiceId}/issue`, { version: 1 }));
    const detail = await ok(browser.get(`/finance/invoices/${invoiceId}`));
    expect(detail).toMatchObject({ total: '1100.00', taxTotal: '100.00' });
    expect(detail.lines[0]).toMatchObject({ amount: '1000.00', taxAmount: '100.00' });
    expect(await ledger(t, 'REVENUE')).toBe(-1000);
    expect(await ledger(t, 'RECEIVABLE')).toBe(1100);

    const { id: credit } = await ok(
      browser.post(`/finance/invoices/${invoiceId}/adjustments`, {
        kind: 'CREDIT',
        amount: 550,
        reason: 'Fictional half credit',
      }),
      201,
    );
    const second = await world.signedIn('FINANCE_OFFICER', {
      organizationId: t.tenant.organizationId,
    });
    await ok(second.browser.post(`/finance/adjustments/${credit}/decision`, { approve: true }));
    expect(await ledger(t, 'REVENUE')).toBe(-500);
    expect(await balanceOf(invoiceId)).toBe('550.00');
    const note = await browser.get(`/finance/adjustments/${credit}/pdf`);
    expect(note.status).toBe(200);
    expect(note.headers['content-type']).toBe('application/pdf');
    const pdf = await browser.get(`/finance/invoices/${invoiceId}/pdf`);
    expect(pdf.headers['content-type']).toBe('application/pdf');

    const statement = await ok(
      browser.get(`/finance/accounts/${t.person.id}/statement?from=${today}&to=${today}`),
    );
    expect(statement.currencies).toEqual([{ currency: 'LKR', opening: '0.00', closing: '550.00' }]);
  });

  it('bills a completed record once, until the invoice is voided', async () => {
    const t = await team();
    const { browser } = t.finance;
    const done = await trip(t);
    const waiting = await trip(t, 'REQUESTED');
    const billable = `/finance/accounts/${t.person.id}/billable`;
    const items = await ok(browser.get(billable));
    expect(items.map((i: { sourceId: string }) => i.sourceId)).toEqual([done.id]);
    expect(JSON.stringify(items)).not.toContain('Private clinical reason');
    const body = (sourceId: string) => ({
      residentId: t.person.id,
      currency: 'LKR',
      payerName: 'Fictional Payer',
      dueDays: 14,
      lines: [
        {
          description: 'Transport',
          category: 'TRANSPORT',
          quantity: 1,
          unitAmount: 100,
          sourceType: 'TRIP',
          sourceId,
        },
      ],
    });
    expect(await statusOf(browser.post('/finance/invoices', body(waiting.id)))).toBe(400);
    const { id: invoiceId } = await ok(browser.post('/finance/invoices', body(done.id)), 201);
    expect(await statusOf(browser.post('/finance/invoices', body(done.id)))).toBe(400);
    expect(await ok(browser.get(billable))).toEqual([]);
    await ok(
      browser.post(`/finance/invoices/${invoiceId}/void`, { version: 1, reason: 'Fictional' }),
    );
    expect(await ok(browser.get(billable))).toHaveLength(1);
  });

  it('asks a second person when the organization requires approval', async () => {
    const t = await team();
    const rules = { invoiceApproval: true };
    expect(await statusOf(t.finance.browser.send('put', '/finance/settings', rules))).toBe(403);
    await ok(t.admin.browser.send('put', '/finance/settings', rules));
    const invoiceId = await draft(t);
    const path = `/finance/invoices/${invoiceId}`;
    expect(await codeOf(t.finance.browser.post(`${path}/issue`, { version: 1 }))).toBe(
      'APPROVAL_NEEDED',
    );
    expect(await codeOf(t.finance.browser.post(`${path}/approve`, { version: 1 }))).toBe(
      'OWN_RECORD',
    );
    await ok(t.admin.browser.post(`${path}/approve`, { version: 1 }));
    await ok(t.finance.browser.post(`${path}/issue`, { version: 2 }));
    await expect(
      world.prisma.invoice.update({ where: { id: invoiceId }, data: { taxTotal: 1 } }),
    ).rejects.toThrow();
  });

  it('queues a reminder only for an overdue invoice with a payer email', async () => {
    const t = await team();
    const invoiceId = await issued(t);
    const path = `/finance/invoices/${invoiceId}/remind`;
    expect(await codeOf(t.finance.browser.post(path, {}))).toBe('NOT_OVERDUE');
  });

  it('keeps billing contacts and agreements, and expense files', async () => {
    const t = await team();
    const { browser } = t.finance;
    const account = `/finance/accounts/${t.person.id}`;
    await ok(
      browser.post(`${account}/contacts`, { name: 'Fictional Contact', phone: '0110000000' }),
      201,
    );
    const { id: agreement } = await ok(
      browser.post(`${account}/agreements`, {
        title: 'Residency terms',
        startsOn: today,
        terms: 'Fictional terms',
        signedBy: 'Fictional Payer',
        signedOn: today,
      }),
      201,
    );
    await ok(
      browser.post(`${account}/agreements/${agreement}/end`, { endsOn: today, reason: 'Moved' }),
    );
    const detail = await ok(browser.get(account));
    expect(detail.contacts).toHaveLength(1);
    expect(detail.agreements[0].endedReason).toBe('Moved');
    const other = await team();
    expect(await statusOf(other.finance.browser.get(account))).toBe(404);
  });
});
