import type { NestExpressApplication } from '@nestjs/platform-express';
import { hasPermission, type Permission, ROLES } from '@carenest/permissions';
import { randomUUID } from 'node:crypto';
import request, { type Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StorageService } from '../src/infrastructure/storage/storage.service.js';
import { AnnouncementsService } from '../src/modules/messaging/announcements.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { Browser, createTestApp, ORIGIN, type Tenant, testEnv, World } from './support.js';

let app: NestExpressApplication;
let world: World;
const id = '0b0f7d43-3f0e-4b8e-9d35-4a0f2f1b6a11';

// The test facilities use UTC.
const dayFromNow = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const today = dayFromNow(0);
const date = (value: string) => new Date(`${value}T00:00:00Z`);

beforeAll(async () => {
  app = await createTestApp(testEnv());
  world = new World(app);
});
afterAll(() => app.close());

const ok = async (call: PromiseLike<Response>, status?: number) => {
  const response = await call;
  if (status) expect(response.status, JSON.stringify(response.body.error)).toBe(status);
  else expect(response.status, JSON.stringify(response.body.error)).toBeLessThan(300);
  return response.body.data;
};
const codeOf = async (call: PromiseLike<Response>) => (await call).body.error?.code;
const statusOf = async (call: PromiseLike<Response>) => (await call).status;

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
      lastName: `Person-${randomUUID().slice(0, 6)}`,
      dateOfBirth: date('1940-01-01'),
      status: 'ACTIVE',
      admittedOn: date(dayFromNow(-30)),
      statusHistory: {
        create: {
          toStatus: 'ACTIVE',
          reason: 'Fixture',
          effectiveOn: date(dayFromNow(-30)),
          changedById: randomUUID(),
        },
      },
    },
  });
}

const consent = (
  residentId: string,
  type: 'INFORMATION_SHARING' | 'PHOTOGRAPHY',
  decision: 'GRANTED' | 'WITHDRAWN' = 'GRANTED',
) =>
  world.prisma.residentConsent.create({
    data: {
      residentId,
      type,
      decision,
      givenBy: 'Fictional resident',
      effectiveOn: date(today),
      recordedById: randomUUID(),
    },
  });

async function team() {
  const tenant = await world.tenant();
  const place = facilityOf(tenant);
  const [admin, nurse, doctor, receptionist, caregiver] = await Promise.all([
    world.signedIn('ADMIN', { organizationId: tenant.organizationId }),
    world.signedIn('NURSE', place),
    world.signedIn('DOCTOR', place),
    world.signedIn('RECEPTIONIST', { ...place, branchId: undefined }),
    world.signedIn('CAREGIVER', place),
  ]);
  return { tenant, admin, nurse, doctor, receptionist, caregiver };
}
type Team = Awaited<ReturnType<typeof team>>;

/** A family member linked through the interface staff use. */
async function relative(t: Team, residentId: string, scopes: string[]) {
  const guest = await world.signedIn('GUEST', facilityOf(t.tenant));
  const { id: linkId } = await ok(
    t.admin.browser.post('/family-access/links', {
      residentId,
      userId: guest.user.id,
      relationship: 'Daughter',
      basis: 'RESIDENT_CONSENT',
      scopes,
    }),
  );
  return { ...guest, linkId: linkId as string };
}

const noticesFor = (userId: string, category?: string) =>
  world.prisma.notification.findMany({
    where: { userId, category: category as never },
    orderBy: { createdAt: 'asc' },
  });

function upload(browser: Browser, path: string, body: string, file: Buffer, name: string) {
  return request(app.getHttpServer())
    .post(`/api/v1${path}`)
    .set({
      origin: ORIGIN,
      cookie: [...browser.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
      'x-csrf-token': browser.cookies.get('cn_csrf') ?? '',
    })
    .field('body', body)
    .attach('file', file, name);
}

type Method = 'get' | 'post' | 'put';
const LINKS: Permission[] = ['family_access.manage'];
const WRITE: Permission[] = ['family_updates.write', 'family_updates.publish'];
const SHARE: Permission[] = ['family_updates.publish', 'family_access.manage'];
const FAMILY: Permission[] = ['linked_resident.read'];
const REQUESTS: Permission[] = ['linked_resident.read', 'family_requests.handle'];
const MESSAGES: Permission[] = ['messages.use'];
const ANNOUNCE: Permission[] = ['announcements.manage'];
const NOTICES: Permission[] = ['notifications.read'];
const ROUTES: [Method, string, Permission[]][] = [
  ['get', '/family-access/options', LINKS],
  ['get', '/family-access/links', LINKS],
  ['post', '/family-access/links', LINKS],
  ['put', `/family-access/links/${id}`, LINKS],
  ['post', `/family-access/links/${id}/revocation`, LINKS],
  ['get', '/family-access/residents', WRITE],
  ['get', `/family-access/residents/${id}/photographs`, WRITE],
  ['get', '/family-access/updates', WRITE],
  ['post', '/family-access/updates', ['family_updates.write']],
  ['put', `/family-access/updates/${id}`, ['family_updates.write']],
  ['post', `/family-access/updates/${id}/publication`, ['family_updates.publish']],
  ['post', `/family-access/updates/${id}/withdrawal`, WRITE],
  ['get', `/family-access/residents/${id}/documents`, SHARE],
  ['post', `/family-access/documents/${id}/share`, SHARE],
  ['post', `/family-access/documents/${id}/unshare`, SHARE],
  ['get', '/family-requests', REQUESTS],
  ['post', '/family-requests', FAMILY],
  ['post', `/family-requests/${id}/replies`, REQUESTS],
  ['get', '/family/residents', FAMILY],
  ['get', `/family/residents/${id}`, FAMILY],
  ['post', `/family/residents/${id}/visits`, FAMILY],
  ['post', `/family/visits/${id}/cancellation`, FAMILY],
  ['get', `/family/documents/${id}/file`, FAMILY],
  ['get', '/conversations/options', MESSAGES],
  ['get', '/conversations', MESSAGES],
  ['post', '/conversations', MESSAGES],
  ['get', `/conversations/${id}`, MESSAGES],
  ['post', `/conversations/${id}/messages`, MESSAGES],
  ['get', `/conversations/${id}/messages/${id}/file`, MESSAGES],
  ['post', `/conversations/${id}/leave`, MESSAGES],
  ['get', '/announcements/options', ANNOUNCE],
  ['get', '/announcements', ['announcements.read', 'announcements.manage']],
  ['post', '/announcements', ANNOUNCE],
  ['post', `/announcements/${id}/withdrawal`, ANNOUNCE],
  ['post', `/announcements/${id}/read`, ['announcements.read']],
  ['post', `/announcements/${id}/acknowledgement`, ['announcements.read']],
  ['get', '/notifications', NOTICES],
  ['get', '/notifications/counts', NOTICES],
  ['post', '/notifications/read', NOTICES],
  ['get', '/notifications/preferences', NOTICES],
  ['put', '/notifications/preferences', NOTICES],
];

describe('communication authorization', () => {
  it('requires a session', async () => {
    for (const [method, path] of ROUTES) {
      expect((await new Browser(app).send(method, path)).status, path).toBe(401);
    }
  });

  it.each(ROLES)('applies the permission matrix to %s', async (role) => {
    const tenant = await world.tenant();
    const scope =
      role === 'SUPER_ADMIN' ? {} : { ...facilityOf(tenant), branchId: tenant.branchId };
    const { browser } = await world.signedIn(role, scope);
    for (const [method, path, permissions] of ROUTES) {
      const response = await browser.send(method, path);
      if (permissions.some((permission) => hasPermission(role, permission))) {
        expect(response.body.error?.code, `${method} ${path}`).not.toBe('FORBIDDEN');
        expect(response.status, `${method} ${path}`).not.toBe(500);
      } else {
        expect(response.body.error?.code, `${method} ${path}`).toBe('FORBIDDEN');
      }
    }
  });
});

describe('family access', () => {
  it('needs consent or legal authority and keeps tenants apart', async () => {
    const t = await team();
    const person = await resident(t.tenant);
    const email = `${randomUUID()}@example.test`;
    const body = {
      residentId: person.id,
      email,
      firstName: 'Fictional',
      lastName: 'Relative',
      relationship: 'Son',
      basis: 'RESIDENT_CONSENT',
      scopes: ['WELLBEING'],
    };
    expect(await codeOf(t.admin.browser.post('/family-access/links', body))).toBe(
      'CONSENT_REQUIRED',
    );
    expect(
      await statusOf(
        t.admin.browser.post('/family-access/links', { ...body, basis: 'LEGAL_AUTHORITY' }),
      ),
    ).toBe(400);
    await consent(person.id, 'INFORMATION_SHARING');
    expect(
      await codeOf(t.admin.browser.post('/family-access/links', { ...body, scopes: ['PHOTOS'] })),
    ).toBe('PHOTO_CONSENT_REQUIRED');

    const outsider = await team();
    expect(await statusOf(outsider.admin.browser.post('/family-access/links', body))).toBe(404);

    const created = await ok(t.admin.browser.post('/family-access/links', body));
    expect(created.temporaryPassword).toEqual(expect.any(String));
    const browser = new Browser(app);
    const signIn = await browser.login(email, created.temporaryPassword);
    expect(signIn.status).toBe(200);
    expect(await codeOf(browser.get('/family/residents'))).toBe('PASSWORD_CHANGE_REQUIRED');
    expect(await codeOf(t.admin.browser.post('/family-access/links', body))).toBe('EMAIL_IN_USE');
    const list = await ok(t.admin.browser.get('/family-access/links'));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ effective: true, status: 'ACTIVE' });
    expect(await ok(outsider.admin.browser.get('/family-access/links'))).toHaveLength(0);
    expect(JSON.stringify(list)).not.toMatch(/argon2|passwordHash/);
  });

  it('shows a relative only what is shared, and stops when consent ends', async () => {
    const t = await team();
    const [mine, other] = await Promise.all([resident(t.tenant), resident(t.tenant)]);
    await consent(mine.id, 'INFORMATION_SHARING');
    const guest = await relative(t, mine.id, ['WELLBEING']);

    expect((await ok(guest.browser.get('/family/residents'))).map((r: never) => r)).toHaveLength(1);
    expect(await statusOf(guest.browser.get(`/family/residents/${other.id}`))).toBe(404);
    // Staff records stay closed to the family.
    expect(await statusOf(guest.browser.get(`/residents/${mine.id}`))).toBe(403);

    const draft = (kind: string, title: string) =>
      ok(
        t.nurse.browser.post('/family-access/updates', {
          residentId: mine.id,
          kind,
          title,
          body: 'A fictional note for the family.',
        }),
      );
    const wellbeing = await draft('WELLBEING', 'A good week');
    const health = await draft('HEALTH', 'Check-up');
    const publish = (browser: Browser, updateId: string) =>
      browser.post(`/family-access/updates/${updateId}/publication`, { version: 1 });
    expect(await codeOf(publish(t.nurse.browser, wellbeing.id))).toBe('OWN_RECORD');
    expect(await codeOf(publish(t.admin.browser, health.id))).toBe('CLINICAL_APPROVAL_REQUIRED');
    const overview = () => ok(guest.browser.get(`/family/residents/${mine.id}`));
    expect((await overview()).updates).toHaveLength(0);
    await ok(publish(t.admin.browser, wellbeing.id));
    await ok(publish(t.doctor.browser, health.id));
    const seen = await overview();
    expect(seen.updates.map((u: { kind: string }) => u.kind)).toEqual(['WELLBEING']);
    expect(seen).toMatchObject({ billing: null, documents: null, visits: null });
    // One notice, for the update that is shared with them, and it names nobody.
    const notices = await noticesFor(guest.user.id, 'FAMILY_UPDATE');
    expect(notices).toHaveLength(1);
    expect(JSON.stringify(notices)).not.toContain(mine.lastName);

    await ok(
      t.admin.browser.put(`/family-access/links/${guest.linkId}`, {
        relationship: 'Daughter',
        basis: 'RESIDENT_CONSENT',
        scopes: ['WELLBEING', 'HEALTH'],
        version: 1,
      }),
    );
    expect((await overview()).updates).toHaveLength(2);
    await ok(
      t.admin.browser.post(`/family-access/updates/${health.id}/withdrawal`, {
        note: 'Entered in error',
        version: 2,
      }),
    );
    expect((await overview()).updates).toHaveLength(1);
    expect(
      await world.prisma.auditLog.count({
        where: { actorId: guest.user.id, action: 'family.viewed', category: 'FAMILY' },
      }),
    ).toBeGreaterThan(0);

    await consent(mine.id, 'INFORMATION_SHARING', 'WITHDRAWN');
    expect(await ok(guest.browser.get('/family/residents'))).toHaveLength(0);
    expect(await statusOf(guest.browser.get(`/family/residents/${mine.id}`))).toBe(404);
  });

  it('ends access after its last day', async () => {
    const t = await team();
    const person = await resident(t.tenant);
    await consent(person.id, 'INFORMATION_SHARING');
    const guest = await relative(t, person.id, ['WELLBEING']);
    const until = (expiresOn: string, version: number) =>
      ok(
        t.admin.browser.put(`/family-access/links/${guest.linkId}`, {
          relationship: 'Daughter',
          basis: 'RESIDENT_CONSENT',
          scopes: ['WELLBEING'],
          expiresOn,
          version,
        }),
      );

    await until(today, 1);
    expect(await ok(guest.browser.get('/family/residents'))).toHaveLength(1);
    await until(dayFromNow(-1), 2);
    expect(await ok(guest.browser.get('/family/residents'))).toHaveLength(0);
    expect(await statusOf(guest.browser.get(`/family/residents/${person.id}`))).toBe(404);
    const [link] = await ok(t.admin.browser.get('/family-access/links'));
    expect(link).toMatchObject({ expired: true, effective: false, status: 'ACTIVE' });
  });

  it('serves shared documents until sharing or access ends', async () => {
    const t = await team();
    const person = await resident(t.tenant);
    await consent(person.id, 'INFORMATION_SHARING');
    const guest = await relative(t, person.id, ['DOCUMENTS']);
    const storageKey = `test/${randomUUID()}`;
    await app.get(StorageService).put(storageKey, Buffer.from('fictional'), 'application/pdf');
    const document = await world.prisma.residentDocument.create({
      data: {
        organizationId: t.tenant.organizationId,
        residentId: person.id,
        category: 'OTHER',
        title: 'Welcome letter',
        fileName: 'welcome.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 9,
        sha256: 'a'.repeat(64),
        storageKey,
        uploadedById: t.admin.user.id,
      },
    });
    const file = () => guest.browser.get(`/family/documents/${document.id}/file`);
    expect((await file()).status).toBe(404);
    const share = `/family-access/documents/${document.id}/share`;
    await ok(t.admin.browser.post(share));
    expect(await codeOf(t.admin.browser.post(share))).toBe('ALREADY_SHARED');
    expect((await file()).status).toBe(200);
    expect((await ok(guest.browser.get(`/family/residents/${person.id}`))).documents).toHaveLength(
      1,
    );
    const stranger = await world.signedIn('GUEST', facilityOf(t.tenant));
    expect(await statusOf(stranger.browser.get(`/family/documents/${document.id}/file`))).toBe(404);
    await ok(t.admin.browser.post(`/family-access/documents/${document.id}/unshare`));
    expect((await file()).status).toBe(404);
    await ok(t.admin.browser.post(share));
    await ok(
      t.admin.browser.post(`/family-access/links/${guest.linkId}/revocation`, {
        reason: 'Requested by the resident',
        version: 1,
      }),
    );
    expect((await file()).status).toBe(404);
  });

  it('takes visit requests and enquiries and carries the answers back', async () => {
    const t = await team();
    const person = await resident(t.tenant);
    await consent(person.id, 'INFORMATION_SHARING');
    const guest = await relative(t, person.id, ['VISITS']);
    await world.prisma.facilitySettings.create({
      data: { ...facilityOf(t.tenant), visitingFrom: '09:00', visitingTo: '18:00' },
    });
    const visit = {
      visitDate: dayFromNow(2),
      startTime: '10:00',
      endTime: '11:00',
      partySize: 2,
      purpose: 'Family visit',
    };
    const path = `/family/residents/${person.id}/visits`;
    expect(await codeOf(guest.browser.post(path, { ...visit, startTime: '08:00' }))).toBe(
      'OUTSIDE_HOURS',
    );
    expect(await statusOf(guest.browser.post(path, { ...visit, visitDate: dayFromNow(-1) }))).toBe(
      400,
    );
    const { id: visitId } = await ok(guest.browser.post(path, visit));
    expect(await codeOf(guest.browser.post(path, visit))).toBe('DUPLICATE_VISIT');
    await ok(
      t.receptionist.browser.post(`/visits/${visitId}/decision`, {
        decision: 'APPROVED',
        version: 1,
      }),
    );
    const [visitRow] = (await ok(guest.browser.get(`/family/residents/${person.id}`))).visits;
    expect(visitRow).toMatchObject({ status: 'APPROVED', version: 2 });
    expect(await noticesFor(guest.user.id, 'VISIT')).toHaveLength(1);
    await ok(guest.browser.post(`/family/visits/${visitId}/cancellation`, { version: 2 }));

    const { id: requestId } = await ok(
      guest.browser.post('/family-requests', {
        residentId: person.id,
        kind: 'ENQUIRY',
        subject: 'Laundry',
        message: 'Who looks after laundry?',
      }),
    );
    const replies = `/family-requests/${requestId}/replies`;
    expect(await statusOf(t.nurse.browser.post(replies, { message: 'x', version: 1 }))).toBe(403);
    await ok(
      t.receptionist.browser.post(replies, {
        message: 'Our housekeeping team does.',
        status: 'RESOLVED',
        version: 1,
      }),
    );
    expect(await codeOf(guest.browser.post(replies, { message: 'Thank you', version: 1 }))).toBe(
      'VERSION_CONFLICT',
    );
    // A relative cannot set where a request stands; writing again reopens it.
    await ok(
      guest.browser.post(replies, { message: 'One more thing', status: 'RESOLVED', version: 2 }),
    );
    const [mine] = await ok(guest.browser.get('/family-requests'));
    expect(mine).toMatchObject({ status: 'OPEN' });
    expect(mine.replies).toHaveLength(2);
    const stranger = await relative(t, person.id, ['WELLBEING']);
    expect(await ok(stranger.browser.get('/family-requests'))).toHaveLength(0);
    expect(await statusOf(stranger.browser.post(path, visit))).toBe(403);
  });
});

describe('messages', () => {
  it('keeps conversations to their members and tracks reading', async () => {
    const t = await team();
    const outsider = await team();
    const start = (browser: Browser, memberIds: string[]) =>
      browser.post('/conversations', { kind: 'DIRECT', memberIds, message: 'Hello' });
    expect(await statusOf(start(t.nurse.browser, [outsider.nurse.user.id]))).toBe(400);
    const { id: conversationId } = await ok(start(t.nurse.browser, [t.caregiver.user.id]));
    expect((await ok(start(t.nurse.browser, [t.caregiver.user.id]))).id).toBe(conversationId);

    const [row] = await ok(t.caregiver.browser.get('/conversations'));
    expect(row.unread).toBe(2);
    // One notice until it is looked at.
    expect(await noticesFor(t.caregiver.user.id, 'MESSAGE')).toHaveLength(1);
    expect(await statusOf(t.doctor.browser.get(`/conversations/${conversationId}`))).toBe(404);
    expect(
      await statusOf(
        t.doctor.browser.post(`/conversations/${conversationId}/messages`, { body: 'x' }),
      ),
    ).toBe(404);
    const opened = await ok(t.caregiver.browser.get(`/conversations/${conversationId}`));
    expect(opened.messages).toHaveLength(2);
    expect((await ok(t.caregiver.browser.get('/conversations')))[0].unread).toBe(0);
    const back = await ok(t.nurse.browser.get(`/conversations/${conversationId}`));
    const them = back.members.find((m: { id: string }) => m.id === t.caregiver.user.id);
    expect(them.readAt).toEqual(expect.any(String));
    expect(await ok(t.nurse.browser.get('/conversations?search=Hello'))).toHaveLength(1);

    const files = `/conversations/${conversationId}/files`;
    expect(
      await statusOf(upload(t.nurse.browser, files, '', Buffer.from('<html>'), 'page.html')),
    ).toBeGreaterThanOrEqual(400);
    const { id: messageId } = await ok(
      upload(t.nurse.browser, files, 'See attached', Buffer.from('%PDF-1.4 fictional'), 'a.pdf'),
    );
    const download = `/conversations/${conversationId}/messages/${messageId}/file`;
    expect(await statusOf(t.caregiver.browser.get(download))).toBe(200);
    expect(await statusOf(t.doctor.browser.get(download))).toBe(404);
  });

  it('lets a family write only to the care team, while access lasts', async () => {
    const t = await team();
    const person = await resident(t.tenant);
    await consent(person.id, 'INFORMATION_SHARING');
    const guest = await relative(t, person.id, ['WELLBEING']);
    expect(await ok(guest.browser.get('/conversations/options'))).toMatchObject({ people: [] });
    expect(
      await codeOf(
        guest.browser.post('/conversations', {
          kind: 'DIRECT',
          memberIds: [t.nurse.user.id],
          message: 'Hi',
        }),
      ),
    ).toBe('FORBIDDEN');
    const { id: conversationId } = await ok(
      guest.browser.post('/conversations', {
        kind: 'FAMILY',
        residentId: person.id,
        message: 'Could someone call me?',
      }),
    );
    await ok(
      t.receptionist.browser.post(`/conversations/${conversationId}/messages`, {
        body: 'Of course.',
      }),
    );
    expect(await ok(guest.browser.get('/conversations'))).toHaveLength(1);
    await ok(
      t.admin.browser.post(`/family-access/links/${guest.linkId}/revocation`, {
        reason: 'Ended',
        version: 1,
      }),
    );
    expect(await ok(guest.browser.get('/conversations'))).toHaveLength(0);
    expect(await statusOf(guest.browser.get(`/conversations/${conversationId}`))).toBe(404);
    const before = (await noticesFor(guest.user.id)).length;
    await ok(
      t.receptionist.browser.post(`/conversations/${conversationId}/messages`, { body: 'Later' }),
    );
    expect(await noticesFor(guest.user.id)).toHaveLength(before);
  });
});

describe('announcements and notifications', () => {
  it('reaches only its audience, acknowledges, schedules and withdraws', async () => {
    const t = await team();
    const outsider = await team();
    const guest = await world.signedIn('GUEST', facilityOf(t.tenant));
    const publish = (extra: object = {}) =>
      ok(
        t.admin.browser.post('/announcements', {
          title: 'Fire drill',
          body: 'On Tuesday.',
          requiresAck: true,
          ...extra,
        }),
      );
    const titles = async (browser: Browser) =>
      (await ok(browser.get('/announcements?pageSize=100')))
        .filter((a: { by: string }) => a.by === 'Fictional ADMIN')
        .map((a: { title: string }) => a.title)
        .sort();
    const { id: staffId } = await publish();
    await publish({ title: 'For families', roles: ['GUEST'] });
    expect(await titles(t.nurse.browser)).toEqual(['Fire drill']);
    expect(await titles(guest.browser)).toEqual(['For families']);
    expect(
      (await ok(outsider.nurse.browser.get('/announcements?pageSize=100'))).map(
        (a: { id: string }) => a.id,
      ),
    ).not.toContain(staffId);
    expect(await noticesFor(guest.user.id, 'ANNOUNCEMENT')).toHaveLength(1);
    expect(await noticesFor(outsider.nurse.user.id)).toHaveLength(0);

    await ok(t.nurse.browser.post(`/announcements/${staffId}/acknowledgement`));
    expect(await statusOf(guest.browser.post(`/announcements/${staffId}/read`))).toBe(404);
    const managed = await ok(t.admin.browser.get('/announcements?view=managed'));
    expect(managed.find((a: { id: string }) => a.id === staffId).reach).toEqual({
      read: 1,
      acknowledged: 1,
    });
    expect(await statusOf(t.nurse.browser.get('/announcements?view=managed'))).toBe(403);

    const later = new Date(Date.now() + 3_600_000).toISOString();
    const { id: laterId } = await publish({ title: 'Later', publishAt: later });
    expect(await titles(t.nurse.browser)).toEqual(['Fire drill']);
    const count = (await noticesFor(t.nurse.user.id, 'ANNOUNCEMENT')).length;
    await world.prisma.announcement.update({
      where: { id: laterId },
      data: { publishAt: new Date(Date.now() - 1000) },
    });
    await app.get(AnnouncementsService).dispatchDue();
    await app.get(AnnouncementsService).dispatchDue();
    expect(await noticesFor(t.nurse.user.id, 'ANNOUNCEMENT')).toHaveLength(count + 1);

    await ok(t.admin.browser.post(`/announcements/${staffId}/withdrawal`, { version: 1 }));
    expect(await titles(t.nurse.browser)).toEqual(['Later']);
  });

  it('emails only those who ask, records delivery and keeps notices private', async () => {
    const t = await team();
    await ok(
      t.nurse.browser.put('/notifications/preferences', {
        preferences: [{ category: 'MESSAGE', email: true, push: false }],
      }),
    );
    await ok(
      t.doctor.browser.post('/conversations', {
        kind: 'GROUP',
        title: 'Handover',
        memberIds: [t.nurse.user.id, t.caregiver.user.id],
        message: 'A fictional private detail',
      }),
    );
    const [email] = await world.emails(t.nurse.user.email);
    expect(email).toMatchObject({ template: 'notification' });
    expect(JSON.stringify(email)).not.toContain('private detail');
    expect(await world.emails(t.caregiver.user.email)).toHaveLength(0);

    const [notice] = await ok(t.nurse.browser.get('/notifications'));
    expect(notice).toMatchObject({ category: 'MESSAGE', email: 'QUEUED', readAt: null });
    const delivery = await world.prisma.notificationDelivery.findFirstOrThrow({
      where: { notificationId: notice.id },
    });
    await app.get(NotificationsService).delivered(delivery.id, 'SENT');
    expect((await ok(t.nurse.browser.get('/notifications')))[0].email).toBe('SENT');

    // Somebody else's notice is not theirs to change.
    await ok(t.caregiver.browser.post('/notifications/read', { id: notice.id }));
    expect(await ok(t.nurse.browser.get('/notifications/counts'))).toMatchObject({ unread: 1 });
    await ok(t.nurse.browser.post('/notifications/read', {}));
    expect(await ok(t.nurse.browser.get('/notifications/counts'))).toMatchObject({ unread: 0 });
  });
});
