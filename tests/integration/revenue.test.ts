import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { RevenueEntry } from '@/models';
import {
  GET as revenueGET,
  POST as revenuePOST,
} from '@/app/api/orgs/[orgId]/revenue/route';
import {
  DELETE as revenueDELETE,
  PATCH as revenuePATCH,
} from '@/app/api/orgs/[orgId]/revenue/[entryId]/route';
import { GET as meAttendanceGET } from '@/app/api/orgs/[orgId]/me/attendance/route';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import { sumRevenueByEmployee } from '@/lib/services/revenue.service';
import {
  authedRequest,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

const BASE = 'http://localhost:3000/api/orgs';
const HR = 'sneha.hr@apextech.in';
const PAYROLL = 'vikram.pay@apextech.in';
const MANAGER = 'manager@apextech.in';
const DESK = 'desk@apextech.in';
const AARAV = 'aarav@apextech.in';

let seed: SeedResult;
let today: string;

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
  today = getDateKeyInTimezone('Asia/Kolkata', new Date());
});

const url = (p = '') => `${BASE}/${seed.apexOrgId}/revenue${p}`;

async function post(email: string, body: unknown) {
  const c = await loginAndGetCookies(email);
  return revenuePOST(
    authedRequest(url(), c, { method: 'POST', body }),
    orgParams({ orgId: seed.apexOrgId })
  );
}
async function list(email: string, qs: string) {
  const c = await loginAndGetCookies(email);
  return revenueGET(
    authedRequest(url(qs), c),
    orgParams({ orgId: seed.apexOrgId })
  );
}
async function patch(email: string, id: string, body: unknown) {
  const c = await loginAndGetCookies(email);
  return revenuePATCH(
    authedRequest(url(`/${id}`), c, { method: 'PATCH', body }),
    orgParams({ orgId: seed.apexOrgId, entryId: id })
  );
}
async function del(email: string, id: string) {
  const c = await loginAndGetCookies(email);
  return revenueDELETE(
    authedRequest(url(`/${id}`), c, { method: 'DELETE' }),
    orgParams({ orgId: seed.apexOrgId, entryId: id })
  );
}

describe('revenue entries', () => {
  it('HR creates an entry and gets the DTO back with creator name', async () => {
    const res = await post(HR, {
      employeeId: seed.employees.kabir,
      dateKey: today,
      amount: 5000,
      remark: 'Walk-in',
    });
    expect(res.status).toBe(201);
    const { entry } = (await res.json()).data;
    expect(entry).toMatchObject({
      employeeId: seed.employees.kabir,
      dateKey: today,
      amount: 5000,
      remark: 'Walk-in',
      source: 'MANUAL',
      createdBy: { name: 'Sneha Nair' },
    });
  });

  it('lists all entries for a day and totals them', async () => {
    for (const amount of [1000, 1500.5, 10.25]) {
      expect(
        (await post(HR, { employeeId: seed.employees.kabir, dateKey: today, amount })).status
      ).toBe(201);
    }
    const res = await list(HR, `?date=${today}`);
    expect(res.status).toBe(200);
    const { entries, total } = (await res.json()).data;
    expect(entries).toHaveLength(3);
    expect(total).toBe(2510.75);
  });

  it('lists by employee and month', async () => {
    const seeded = await RevenueEntry.find({ employeeId: seed.employees.aarav });
    const month = seeded[0].dateKey.slice(0, 7);
    const inMonth = seeded.filter((r) => r.dateKey.startsWith(month));
    const res = await list(HR, `?employeeId=${seed.employees.aarav}&month=${month}`);
    expect(res.status).toBe(200);
    const { entries, total } = (await res.json()).data;
    expect(entries).toHaveLength(inMonth.length);
    expect(total).toBe(inMonth.reduce((s, e) => s + e.amount, 0));
  });

  it('rejects list requests without a usable query', async () => {
    expect((await list(HR, '')).status).toBe(400);
    expect((await list(HR, '?date=nope')).status).toBe(400);
    expect((await list(HR, `?employeeId=${seed.employees.aarav}&month=2026-13`)).status).toBe(400);
  });

  it('payroll can create', async () => {
    const res = await post(PAYROLL, {
      employeeId: seed.employees.meera,
      dateKey: today,
      amount: 100,
    });
    expect(res.status).toBe(201);
  });

  it('manager is scoped to their own people', async () => {
    expect(
      (await post(MANAGER, { employeeId: seed.employees.aarav, dateKey: today, amount: 200 })).status
    ).toBe(201);

    expect(
      (await post(MANAGER, { employeeId: seed.employees.kabir, dateKey: today, amount: 200 })).status
    ).toBe(404);

    const kabirRes = await post(HR, {
      employeeId: seed.employees.kabir,
      dateKey: today,
      amount: 900,
    });
    const kabirId = (await kabirRes.json()).data.entry.id;

    expect((await patch(MANAGER, kabirId, { amount: 1 })).status).toBe(404);
    expect((await del(MANAGER, kabirId)).status).toBe(404);
    expect(await RevenueEntry.countDocuments({ _id: kabirId })).toBe(1);

    const listed = (await (await list(MANAGER, `?date=${today}`)).json()).data;
    const ids = listed.entries.map((e: { employeeId: string }) => e.employeeId);
    expect(ids).not.toContain(seed.employees.kabir);
    expect(ids).toContain(seed.employees.aarav);

    expect(
      (await list(MANAGER, `?employeeId=${seed.employees.kabir}&month=${today.slice(0, 7)}`)).status
    ).toBe(404);
  });

  it('manager can patch and delete an in-scope entry', async () => {
    const created = await post(MANAGER, {
      employeeId: seed.employees.priya,
      dateKey: today,
      amount: 300,
    });
    const id = (await created.json()).data.entry.id;
    const p = await patch(MANAGER, id, { amount: 350.5, remark: 'fixed' });
    expect(p.status).toBe(200);
    expect((await p.json()).data.entry).toMatchObject({ amount: 350.5, remark: 'fixed' });
    expect((await del(MANAGER, id)).status).toBe(200);
    expect(await RevenueEntry.countDocuments({ _id: id })).toBe(0);
  });

  it('punch operator and employees are forbidden', async () => {
    expect((await list(DESK, `?date=${today}`)).status).toBe(403);
    expect(
      (await post(AARAV, { employeeId: seed.employees.aarav, dateKey: today, amount: 5 })).status
    ).toBe(403);
  });

  it('validates input', async () => {
    const tomorrow = new Date(Date.now() + 36 * 3600 * 1000);
    let tomorrowKey = getDateKeyInTimezone('Asia/Kolkata', tomorrow);
    if (tomorrowKey <= today) {
      tomorrowKey = getDateKeyInTimezone('Asia/Kolkata', new Date(Date.now() + 60 * 3600 * 1000));
    }
    const base = { employeeId: seed.employees.kabir, dateKey: today, amount: 10 };
    expect((await post(HR, { ...base, amount: 0 })).status).toBe(400);
    expect((await post(HR, { ...base, amount: -5 })).status).toBe(400);
    expect((await post(HR, { ...base, amount: 10.005 })).status).toBe(400);
    expect((await post(HR, { ...base, remark: 'x'.repeat(501) })).status).toBe(400);
    expect((await post(HR, { ...base, dateKey: '2026-02-31' })).status).toBe(400);
    const future = await post(HR, { ...base, dateKey: tomorrowKey });
    expect(future.status).toBe(400);
    expect((await future.json()).error.code).toBe('FUTURE_DATE');
    expect((await post(HR, { ...base, remark: 'x'.repeat(500) })).status).toBe(201);
  });

  it('stores an optional time of day and returns it', async () => {
    const res = await post(HR, {
      employeeId: seed.employees.kabir,
      dateKey: today,
      time: '14:35',
      amount: 1200,
      remark: 'Afternoon sale',
    });
    expect(res.status).toBeLessThan(300);
    const created = (await res.json()).data.entry ?? (await RevenueEntry.findOne({ remark: 'Afternoon sale' }));
    const listed = await (await list(HR, `?date=${today}`)).json();
    const entry = listed.data.entries.find((e: { remark: string }) => e.remark === 'Afternoon sale');
    expect(entry.time).toBe('14:35');
    expect(created).toBeTruthy();

    const noTime = await post(HR, { employeeId: seed.employees.kabir, dateKey: today, amount: 10 });
    expect(noTime.status).toBeLessThan(300);
    const listed2 = await (await list(HR, `?date=${today}`)).json();
    expect(listed2.data.entries.find((e: { amount: number }) => e.amount === 10).time).toBeNull();

    const p = await patch(HR, entry.id, { time: '09:05' });
    expect(p.status).toBe(200);
    expect((await RevenueEntry.findById(entry.id))!.time).toBe('09:05');

    expect((await post(HR, { employeeId: seed.employees.kabir, dateKey: today, time: '25:00', amount: 5 })).status).toBe(400);
  });

  it('sumRevenueByEmployee groups and respects the employee filter', async () => {
    const seeded = await RevenueEntry.find({ orgId: seed.apexOrgId });
    const keys = seeded.map((r) => r.dateKey).sort();
    const range = { $gte: keys[0], $lte: keys[keys.length - 1] };
    const aaravTotal = seeded
      .filter((r) => r.employeeId.toString() === seed.employees.aarav)
      .reduce((s, r) => s + r.amount, 0);

    const all = await sumRevenueByEmployee(seed.apexOrgId, range, null);
    expect(all.get(seed.employees.aarav)).toMatchObject({ total: aaravTotal, count: 3 });
    expect(all.has(seed.employees.priya)).toBe(true);
    expect(all.has(seed.employees.kabir)).toBe(false);

    const only = await sumRevenueByEmployee(seed.apexOrgId, range, [
      new mongoose.Types.ObjectId(seed.employees.aarav),
    ]);
    expect([...only.keys()]).toEqual([seed.employees.aarav]);

    const none = await sumRevenueByEmployee(seed.apexOrgId, range, []);
    expect(none.size).toBe(0);

    const single = await sumRevenueByEmployee(seed.apexOrgId, keys[0], null);
    expect(single.size).toBeGreaterThan(0);
  });

  it('me/attendance exposes revenue per day and the month total', async () => {
    const all = await RevenueEntry.find({ employeeId: seed.employees.aarav });
    const sample = all.find((r) => r.dateKey !== today)!;
    const month = sample.dateKey.slice(0, 7);
    const rows = all.filter((r) => r.dateKey.startsWith(month));
    const c = await loginAndGetCookies(AARAV);
    const res = await meAttendanceGET(
      authedRequest(`${BASE}/${seed.apexOrgId}/me/attendance?month=${month}`, c),
      orgParams({ orgId: seed.apexOrgId })
    );
    const data = (await res.json()).data;
    expect(data.month).toBe(month);
    expect(data.monthRevenue).toBe(rows.reduce((s, r) => s + r.amount, 0));
    for (const l of data.dailyLogs) expect(typeof l.revenue).toBe('number');
    const log = data.dailyLogs.find((l: { dateKey: string }) => l.dateKey === sample.dateKey);
    expect(log.revenue).toBe(
      rows.filter((r) => r.dateKey === sample.dateKey).reduce((s, r) => s + r.amount, 0)
    );
  });
});
