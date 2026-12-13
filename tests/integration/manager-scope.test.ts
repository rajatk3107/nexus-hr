import { beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import {
  AttendanceDay,
  EmployeeProfile,
  Organization,
  OrganizationMembership,
} from '@/models';
import {
  GET as employeesGET,
  POST as employeesPOST,
} from '@/app/api/orgs/[orgId]/employees/route';
import {
  GET as employeeGET,
  PATCH as employeePATCH,
} from '@/app/api/orgs/[orgId]/employees/[employeeId]/route';
import { GET as kycGET } from '@/app/api/orgs/[orgId]/employees/[employeeId]/kyc/[docType]/route';
import { GET as liveFloorGET } from '@/app/api/orgs/[orgId]/live-floor/route';
import { GET as attendanceGET } from '@/app/api/orgs/[orgId]/attendance/route';
import { PATCH as correctPATCH } from '@/app/api/orgs/[orgId]/attendance/[dayId]/correct/route';
import { GET as exportCsvGET } from '@/app/api/orgs/[orgId]/exports/attendance.csv/route';
import { GET as payslipGET } from '@/app/api/orgs/[orgId]/exports/payslip/[employeeId]/route';
import { GET as meAttendanceGET } from '@/app/api/orgs/[orgId]/me/attendance/route';
import { POST as mePunchInPOST } from '@/app/api/orgs/[orgId]/me/punch-in/route';
import { PATCH as policyPATCH } from '@/app/api/orgs/[orgId]/policy/route';
import { GET as meGET } from '@/app/api/auth/me/route';
import { GET as deskRosterGET } from '@/app/api/orgs/[orgId]/desk/roster/route';
import { POST as deskPunchInPOST } from '@/app/api/orgs/[orgId]/desk/punch-in/route';
import { POST as deskPunchOutPOST } from '@/app/api/orgs/[orgId]/desk/punch-out/route';
import { assertEmployeeInScope, dayScopeFilter } from '@/lib/auth/scope';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import type { OrgAuthContext } from '@/lib/auth/rbac';
import {
  authedRequest,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

const MANAGER = 'manager@apextech.in';
const HR = 'sneha.hr@apextech.in';
const PAYROLL = 'vikram.pay@apextech.in';
const BASE = 'http://localhost:3000/api/orgs';

let seed: SeedResult;

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
});

function orgUrl(path = '') {
  return `${BASE}/${seed.apexOrgId}${path}`;
}

async function listEmployees(cookies: string) {
  return employeesGET(
    authedRequest(orgUrl('/employees'), cookies),
    orgParams({ orgId: seed.apexOrgId })
  );
}

async function getEmployee(cookies: string, employeeId: string) {
  return employeeGET(
    authedRequest(orgUrl(`/employees/${employeeId}`), cookies),
    orgParams({ orgId: seed.apexOrgId, employeeId })
  );
}

async function patchEmployee(cookies: string, employeeId: string, body: unknown) {
  return employeePATCH(
    authedRequest(orgUrl(`/employees/${employeeId}`), cookies, {
      method: 'PATCH',
      body,
    }),
    orgParams({ orgId: seed.apexOrgId, employeeId })
  );
}

async function punchIn(cookies: string, employeeId: string) {
  return deskPunchInPOST(
    authedRequest(orgUrl('/desk/punch-in'), cookies, {
      method: 'POST',
      body: { employeeId },
    }),
    orgParams({ orgId: seed.apexOrgId })
  );
}

async function punchOut(cookies: string, employeeId: string) {
  return deskPunchOutPOST(
    authedRequest(orgUrl('/desk/punch-out'), cookies, {
      method: 'POST',
      body: { employeeId, breakReason: 'Lunch Break' },
    }),
    orgParams({ orgId: seed.apexOrgId })
  );
}

/** Seed has some people already punched in today; start them fresh. */
async function clearToday(...employeeIds: string[]) {
  const org = await Organization.findById(seed.apexOrgId).lean();
  await AttendanceDay.deleteMany({
    employeeId: { $in: employeeIds },
    dateKey: getDateKeyInTimezone(org!.timezone),
  });
}

async function salaryWithBump(employeeId: string, bump: number) {
  const emp = await EmployeeProfile.findById(employeeId).lean();
  const salary = JSON.parse(JSON.stringify(emp!.salary));
  salary.earnings[0].amount += bump;
  return salary;
}

async function correctionBody(dayId: string) {
  const day = await AttendanceDay.findById(dayId).lean();
  const session = day!.sessions[0];
  return {
    sessionId: session.sessionId,
    outAt: new Date(new Date(session.inAt).getTime() + 8 * 3600 * 1000).toISOString(),
    breakReason: 'End of Shift',
    correctionNote: 'Verified end time',
  };
}

async function correct(cookies: string, dayId: string) {
  return correctPATCH(
    authedRequest(orgUrl(`/attendance/${dayId}/correct`), cookies, {
      method: 'PATCH',
      body: await correctionBody(dayId),
    }),
    orgParams({ orgId: seed.apexOrgId, dayId })
  );
}

const OWN_CODES = ['APX-101', 'APX-102'];

describe('manager scope: lists and totals', () => {
  it('employees GET returns only the manager’s own people', async () => {
    const cookies = await loginAndGetCookies(MANAGER);
    const res = await listEmployees(cookies);
    expect(res.status).toBe(200);
    const body = await res.json();
    const codes = body.data.employees.map((e: { code: string }) => e.code).sort();
    expect(codes).toEqual(OWN_CODES);
  });

  it('employee list and detail rows carry the manager reference', async () => {
    const hr = await loginAndGetCookies(HR);
    const list = await (await listEmployees(hr)).json();
    const byCode = new Map(
      list.data.employees.map((e: { code: string }) => [e.code, e])
    );
    expect((byCode.get('APX-101') as { manager: unknown }).manager).toEqual({
      userId: seed.managerUserId,
      name: 'Arjun Rao',
      active: true,
    });
    expect((byCode.get('APX-103') as { manager: unknown }).manager).toBeNull();

    const detail = await (await getEmployee(hr, seed.employees.aarav)).json();
    expect(detail.data.employee.manager).toEqual({
      userId: seed.managerUserId,
      name: 'Arjun Rao',
      active: true,
    });
    const kabir = await (await getEmployee(hr, seed.employees.kabir)).json();
    expect(kabir.data.employee.manager).toBeNull();
  });

  it('live-floor counts, lists and alerts only cover Aarav and Priya', async () => {
    // Give Aarav a flagged day so the manager has something to see.
    const aaravDay = await AttendanceDay.create({
      orgId: seed.apexOrgId,
      employeeId: seed.employees.aarav,
      dateKey: '2026-01-05',
      sessions: [
        {
          sessionId: 'aarav-missing',
          inAt: new Date('2026-01-05T09:00:00+05:30'),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: 'SELF',
        },
      ],
      dayStatus: 'MISSING_PUNCH_OUT',
      totalWorkedSec: 0,
      totalUnavailableSec: 0,
      missingPunchFlag: true,
    });

    const cookies = await loginAndGetCookies(MANAGER);
    const res = await liveFloorGET(
      authedRequest(orgUrl('/live-floor'), cookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(200);
    const { data } = await res.json();

    expect(data.employees.map((e: { code: string }) => e.code).sort()).toEqual(OWN_CODES);
    expect(data.summary.totalEmployees).toBe(2);
    expect(
      data.summary.workingCount + data.summary.breakCount + data.summary.outCount
    ).toBe(2);

    const alertEmployees = data.missingPunchAlerts.map(
      (a: { employeeId: string }) => a.employeeId
    );
    expect(alertEmployees).toContain(seed.employees.aarav);
    expect(alertEmployees).not.toContain(seed.employees.kabir);
    expect(
      data.missingPunchAlerts.map((a: { dayId: string }) => a.dayId)
    ).not.toContain(seed.missingDayId);
    expect(
      data.missingPunchAlerts.find((a: { dayId: string }) => a.dayId === aaravDay._id.toString())
    ).toBeTruthy();

    // Payroll snapshot is summed over the scoped set only.
    const hr = await loginAndGetCookies(HR);
    const hrData = (
      await (
        await liveFloorGET(
          authedRequest(orgUrl('/live-floor'), hr),
          orgParams({ orgId: seed.apexOrgId })
        )
      ).json()
    ).data;
    expect(hrData.summary.totalEmployees).toBeGreaterThan(2);
    expect(data.payrollSnapshot.gross).toBeLessThan(hrData.payrollSnapshot.gross);
  });

  it('attendance GET has records only for APX-101/102', async () => {
    const cookies = await loginAndGetCookies(MANAGER);
    const res = await attendanceGET(
      authedRequest(orgUrl('/attendance'), cookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.records.map((r: { code: string }) => r.code).sort()).toEqual(OWN_CODES);
    const missing = data.records.flatMap(
      (r: { missingDays: { dayId: string }[] }) => r.missingDays.map((d) => d.dayId)
    );
    expect(missing).not.toContain(seed.missingDayId);
  });

  it('attendance CSV export rows only for APX-101/102', async () => {
    const month = '2026-02';
    for (const key of ['aarav', 'kabir', 'meera'] as const) {
      await AttendanceDay.create({
        orgId: seed.apexOrgId,
        employeeId: seed.employees[key],
        dateKey: `${month}-10`,
        sessions: [],
        dayStatus: 'ABSENT',
        totalWorkedSec: 0,
        totalUnavailableSec: 0,
        missingPunchFlag: false,
      });
    }
    const cookies = await loginAndGetCookies(MANAGER);
    const res = await exportCsvGET(
      authedRequest(orgUrl(`/exports/attendance.csv?month=${month}`), cookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(200);
    const lines = (await res.text()).trim().split('\n').slice(1);
    expect(lines.length).toBeGreaterThan(0);
    const codes = new Set(lines.map((l) => l.split(',')[0].replace(/"/g, '')));
    for (const c of codes) expect(OWN_CODES).toContain(c);
    expect(codes.has('APX-101')).toBe(true);
  });

  it('desk roster and its activity feed only cover the manager’s people', async () => {
    await clearToday(seed.employees.kabir, seed.employees.aarav);
    const hr = await loginAndGetCookies(HR);
    expect((await punchIn(hr, seed.employees.kabir)).status).toBe(200);
    expect((await punchIn(hr, seed.employees.aarav)).status).toBe(200);

    const cookies = await loginAndGetCookies(MANAGER);
    const res = await deskRosterGET(
      authedRequest(orgUrl('/desk/roster'), cookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data.roster.map((r: { code: string }) => r.code).sort()).toEqual(OWN_CODES);
    const activityEmployees = data.recentActivity.map(
      (a: { employeeId: string }) => a.employeeId
    );
    expect(activityEmployees).toContain(seed.employees.aarav);
    expect(activityEmployees).not.toContain(seed.employees.kabir);
  });
});

describe('manager scope: by-ID routes for someone else’s employee', () => {
  const cases: [string, number, (cookies: string) => Promise<Response>][] = [
    ['employee GET', 404, (c) => getEmployee(c, seed.employees.kabir)],
    [
      'employee PATCH (salary)',
      404,
      async (c) =>
        patchEmployee(c, seed.employees.kabir, {
          salary: await salaryWithBump(seed.employees.kabir, 1000),
        }),
    ],
    [
      'payslip',
      404,
      (c) =>
        payslipGET(
          authedRequest(orgUrl(`/exports/payslip/${seed.employees.kabir}`), c),
          orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.kabir })
        ),
    ],
    // R2: managers are not allowed KYC downloads at all (role gate).
    [
      'KYC aadhaar',
      403,
      (c) =>
        kycGET(
          authedRequest(
            orgUrl(`/employees/${seed.employees.kabir}/kyc/aadhaarCard`),
            c
          ),
          orgParams({
            orgId: seed.apexOrgId,
            employeeId: seed.employees.kabir,
            docType: 'aadhaarCard',
          })
        ),
    ],
    ['desk punch-in', 404, (c) => punchIn(c, seed.employees.kabir)],
    ['desk punch-out', 404, (c) => punchOut(c, seed.employees.kabir)],
  ];

  it.each(cases)('%s -> %i', async (_name, status, call) => {
    const cookies = await loginAndGetCookies(MANAGER);
    const res = await call(cookies);
    expect(res.status).toBe(status);
  });

  it('salary PATCH on kabir leaves his salary untouched', async () => {
    const before = await EmployeeProfile.findById(seed.employees.kabir).lean();
    const cookies = await loginAndGetCookies(MANAGER);
    await patchEmployee(cookies, seed.employees.kabir, {
      salary: await salaryWithBump(seed.employees.kabir, 1000),
    });
    const after = await EmployeeProfile.findById(seed.employees.kabir).lean();
    expect(after!.salary.earnings[0].amount).toBe(before!.salary.earnings[0].amount);
  });

  async function kabirToday() {
    const org = await Organization.findById(seed.apexOrgId).lean();
    return AttendanceDay.findOne({
      employeeId: seed.employees.kabir,
      dateKey: getDateKeyInTimezone(org!.timezone),
    }).lean();
  }

  it('desk punch-in on kabir records nothing', async () => {
    // Start Kabir with no day today so an unguarded punch-in would create one.
    await clearToday(seed.employees.kabir);
    const cookies = await loginAndGetCookies(MANAGER);
    expect((await punchIn(cookies, seed.employees.kabir)).status).toBe(404);
    expect(await kabirToday()).toBeNull();
  });

  it('desk punch-out on kabir leaves his open session open', async () => {
    // Seed has Kabir punched in today; an unguarded punch-out would close it.
    const before = await kabirToday();
    expect(before!.sessions.some((s) => s.outAt === null)).toBe(true);
    const cookies = await loginAndGetCookies(MANAGER);
    expect((await punchOut(cookies, seed.employees.kabir)).status).toBe(404);
    const after = await kabirToday();
    expect(after!.sessions).toHaveLength(before!.sessions.length);
    expect(after!.sessions.map((s) => s.outAt)).toEqual(before!.sessions.map((s) => s.outAt));
  });

  it('correction on Kabir’s flagged day: 404 for the manager, 200 for Payroll', async () => {
    const mgr = await loginAndGetCookies(MANAGER);
    const denied = await correct(mgr, seed.missingDayId);
    expect(denied.status).toBe(404);
    const stillFlagged = await AttendanceDay.findById(seed.missingDayId).lean();
    expect(stillFlagged!.missingPunchFlag).toBe(true);

    const payroll = await loginAndGetCookies(PAYROLL);
    const okRes = await correct(payroll, seed.missingDayId);
    expect(okRes.status).toBe(200);
  });
});

describe('manager scope: own employees', () => {
  it('manager can view, punch and download payslip for Aarav', async () => {
    await clearToday(seed.employees.aarav);
    const cookies = await loginAndGetCookies(MANAGER);
    expect((await getEmployee(cookies, seed.employees.aarav)).status).toBe(200);
    expect((await punchIn(cookies, seed.employees.aarav)).status).toBe(200);
    const pdf = await payslipGET(
      authedRequest(orgUrl(`/exports/payslip/${seed.employees.aarav}`), cookies),
      orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.aarav })
    );
    expect(pdf.status).toBe(200);
  });

  it('manager PATCH salary for Aarav -> 200 and saved', async () => {
    const cookies = await loginAndGetCookies(MANAGER);
    const salary = await salaryWithBump(seed.employees.aarav, 1234);
    const res = await patchEmployee(cookies, seed.employees.aarav, { salary });
    expect(res.status).toBe(200);
    const after = await EmployeeProfile.findById(seed.employees.aarav).lean();
    expect(after!.salary.earnings[0].amount).toBe(salary.earnings[0].amount);
  });

  it('manager PATCH name for Aarav -> 200 with name unchanged', async () => {
    const before = await EmployeeProfile.findById(seed.employees.aarav).lean();
    const cookies = await loginAndGetCookies(MANAGER);
    const res = await patchEmployee(cookies, seed.employees.aarav, { name: 'Hacked Name' });
    expect(res.status).toBe(200);
    expect((await res.json()).data.employee.name).toBe(before!.name);
    const after = await EmployeeProfile.findById(seed.employees.aarav).lean();
    expect(after!.name).toBe(before!.name);
  });

  it('manager PATCH managerUserId for Aarav is ignored', async () => {
    const cookies = await loginAndGetCookies(MANAGER);
    const res = await patchEmployee(cookies, seed.employees.aarav, { managerUserId: null });
    expect(res.status).toBe(200);
    const after = await EmployeeProfile.findById(seed.employees.aarav).lean();
    expect(after!.managerUserId?.toString()).toBe(seed.managerUserId);
  });

  it('manager correction on Aarav’s flagged day -> 200', async () => {
    const day = await AttendanceDay.create({
      orgId: seed.apexOrgId,
      employeeId: seed.employees.aarav,
      dateKey: '2026-01-06',
      sessions: [
        {
          sessionId: 'aarav-fix',
          inAt: new Date('2026-01-06T09:00:00+05:30'),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: 'SELF',
        },
      ],
      dayStatus: 'MISSING_PUNCH_OUT',
      totalWorkedSec: 0,
      totalUnavailableSec: 0,
      missingPunchFlag: true,
    });
    const cookies = await loginAndGetCookies(MANAGER);
    expect((await correct(cookies, day._id.toString())).status).toBe(200);
  });
});

describe('other roles on the desk', () => {
  it.each([HR, PAYROLL])('%s can punch in Kabir', async (email) => {
    await clearToday(seed.employees.kabir);
    const cookies = await loginAndGetCookies(email);
    expect((await punchIn(cookies, seed.employees.kabir)).status).toBe(200);
  });
});

describe('manager access is revoked with the membership', () => {
  it('DISABLED manager gets 403; HR sees Aarav’s manager as inactive', async () => {
    const cookies = await loginAndGetCookies(MANAGER);
    await OrganizationMembership.updateOne(
      { userId: seed.managerUserId, orgId: seed.apexOrgId },
      { status: 'DISABLED' }
    );
    expect((await listEmployees(cookies)).status).toBe(403);

    const hr = await loginAndGetCookies(HR);
    const list = await (await listEmployees(hr)).json();
    const aarav = list.data.employees.find((e: { code: string }) => e.code === 'APX-101');
    expect(aarav.manager).toEqual({
      userId: seed.managerUserId,
      name: 'Arjun Rao',
      active: false,
    });
  });

  it('manager demoted to EMPLOYEE gets 403 on employees GET', async () => {
    const cookies = await loginAndGetCookies(MANAGER);
    await OrganizationMembership.updateOne(
      { userId: seed.managerUserId, orgId: seed.apexOrgId },
      { role: 'EMPLOYEE' }
    );
    expect((await listEmployees(cookies)).status).toBe(403);
  });
});

describe('manager assignment carry-ins', () => {
  it('PAYROLL_ADMIN PATCH with managerUserId is ignored', async () => {
    const cookies = await loginAndGetCookies(PAYROLL);
    const res = await patchEmployee(cookies, seed.employees.kabir, {
      managerUserId: seed.managerUserId,
    });
    expect(res.status).toBe(200);
    const after = await EmployeeProfile.findById(seed.employees.kabir).lean();
    expect(after!.managerUserId ?? null).toBeNull();
  });

  it.each([PAYROLL, MANAGER])(
    '%s (no assignManager) cannot create an employee with a manager',
    async (email) => {
      const cookies = await loginAndGetCookies(email);
      const res = await employeesPOST(
        authedRequest(orgUrl('/employees'), cookies, {
          method: 'POST',
          body: {
            code: 'APX-199',
            name: 'New Person',
            email: 'new.person@apextech.in',
            roleTitle: 'Engineer',
            department: 'Engineering',
            managerUserId: seed.managerUserId,
          },
        }),
        orgParams({ orgId: seed.apexOrgId })
      );
      expect(res.status).toBe(403);
      expect(await EmployeeProfile.exists({ code: 'APX-199' })).toBeNull();
    }
  );
});

describe('scope helpers (direct)', () => {
  async function managerCtx(): Promise<OrgAuthContext> {
    const membership = await OrganizationMembership.findOne({
      userId: seed.managerUserId,
      orgId: seed.apexOrgId,
    });
    const org = await Organization.findById(seed.apexOrgId);
    return {
      auth: { userId: seed.managerUserId, email: MANAGER, name: 'Arjun Rao' },
      membership,
      org,
    } as unknown as OrgAuthContext;
  }

  it('assertEmployeeInScope: 404 out of scope, 400 malformed, returns own', async () => {
    const ctx = await managerCtx();
    await expect(assertEmployeeInScope(ctx, seed.employees.kabir)).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
    });
    await expect(assertEmployeeInScope(ctx, 'not-an-id')).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_EMPLOYEE_ID',
    });
    const own = await assertEmployeeInScope(ctx, seed.employees.aarav);
    expect(own._id.toString()).toBe(seed.employees.aarav);
  });

  it('dayScopeFilter restricts a manager to his two employees', async () => {
    const f = await dayScopeFilter(await managerCtx());
    expect(f.orgId.toString()).toBe(seed.apexOrgId);
    expect(f.employeeId!.$in.map((id) => id.toString()).sort()).toEqual(
      [seed.employees.aarav, seed.employees.priya].sort()
    );
  });
});

describe('punch button placement setting', () => {
  const ROHAN = 'rohan@apextech.in';

  async function patchPolicy(cookies: string, body: unknown) {
    return policyPATCH(
      authedRequest(orgUrl('/policy'), cookies, { method: 'PATCH', body }),
      orgParams({ orgId: seed.apexOrgId })
    );
  }

  it('SUPER_ADMIN saves INSIDE_EMPLOYEE; auth/me reports it; default is BESIDE_NAME', async () => {
    const cookies = await loginAndGetCookies(ROHAN);
    const before = await meGET(
      authedRequest('http://localhost:3000/api/auth/me', cookies)
    );
    const beforeJson = await before.json();
    const apex = (m: { orgId: string }) => m.orgId === seed.apexOrgId;
    expect(
      beforeJson.data.memberships.find(apex).organization.punchButtonPlacement
    ).toBe('BESIDE_NAME');

    const res = await patchPolicy(cookies, { punchButtonPlacement: 'INSIDE_EMPLOYEE' });
    expect(res.status).toBe(200);
    expect((await res.json()).data.organization.punchButtonPlacement).toBe('INSIDE_EMPLOYEE');
    const stored = await Organization.findById(seed.apexOrgId);
    expect(stored!.punchButtonPlacement).toBe('INSIDE_EMPLOYEE');

    const after = await (
      await meGET(authedRequest('http://localhost:3000/api/auth/me', cookies))
    ).json();
    expect(after.data.memberships.find(apex).organization.punchButtonPlacement).toBe(
      'INSIDE_EMPLOYEE'
    );
  });

  it('rejects an unknown value and HR gets 403', async () => {
    const rohan = await loginAndGetCookies(ROHAN);
    expect((await patchPolicy(rohan, { punchButtonPlacement: 'NOWHERE' })).status).toBe(400);
    const hr = await loginAndGetCookies(HR);
    const res = await patchPolicy(hr, { punchButtonPlacement: 'INSIDE_EMPLOYEE' });
    expect(res.status).toBe(403);
    const stored = await Organization.findById(seed.apexOrgId);
    expect(stored!.punchButtonPlacement ?? 'BESIDE_NAME').toBe('BESIDE_NAME');
  });

  it('SUPER_ADMIN changes the currency; the symbol follows; HR gets 403', async () => {
    const rohan = await loginAndGetCookies(ROHAN);
    const res = await policyPATCH(
      authedRequest(`http://localhost:3000/api/orgs/${seed.veloceOrgId}/policy`, rohan, {
        method: 'PATCH',
        body: { currency: 'INR' },
      }),
      orgParams({ orgId: seed.veloceOrgId })
    );
    expect(res.status).toBe(200);
    const org = (await res.json()).data.organization;
    expect(org.currency).toBe('INR');
    expect(org.symbol).toBe('₹');
    const stored = await Organization.findById(seed.veloceOrgId);
    expect(stored!.currency).toBe('INR');
    expect(stored!.symbol).toBe('₹');

    expect((await patchPolicy(rohan, { currency: 'YEN' })).status).toBe(400);
    const hr = await loginAndGetCookies(HR);
    expect((await patchPolicy(hr, { currency: 'USD' })).status).toBe(403);
  });

  it('roster rows carry todaySessions with only inAt/outAt/breakReason', async () => {
    const cookies = await loginAndGetCookies(HR);
    const res = await deskRosterGET(
      authedRequest(orgUrl('/desk/roster'), cookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    const roster = (await res.json()).data.roster as Array<{
      id: string;
      todaySessions: Array<Record<string, unknown>>;
    }>;
    const withSessions = roster.filter((r) => r.todaySessions.length > 0);
    expect(withSessions.length).toBeGreaterThan(0);
    for (const r of withSessions) {
      expect(Object.keys(r.todaySessions[0]).sort()).toEqual([
        'breakReason',
        'inAt',
        'outAt',
      ]);
    }
  });
});

describe('manager with their own employee profile (My Portal)', () => {
  it('can use me/attendance, me/punch-in and download their own payslip', async () => {
    const aarav = await EmployeeProfile.findById(seed.employees.aarav).lean();
    const { _id, userId, managerUserId, ...rest } = aarav!;
    void _id; void userId; void managerUserId;
    const own = await EmployeeProfile.create({
      ...rest,
      userId: seed.managerUserId,
      managerUserId: null,
      code: 'APX-900',
      name: 'Arjun Rao',
      email: 'manager@apextech.in',
    });
    const cookies = await loginAndGetCookies(MANAGER);
    const att = await meAttendanceGET(
      authedRequest(orgUrl('/me/attendance'), cookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(att.status).toBe(200);
    const pin = await mePunchInPOST(
      authedRequest(orgUrl('/me/punch-in'), cookies, { method: 'POST', body: {} }),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(pin.status).toBe(200);
    const pdf = await payslipGET(
      authedRequest(orgUrl(`/exports/payslip/${own._id}`), cookies),
      orgParams({ orgId: seed.apexOrgId, employeeId: own._id.toString() })
    );
    expect(pdf.status).toBe(200);
    // Others outside their scope stay 404.
    const other = await payslipGET(
      authedRequest(orgUrl(`/exports/payslip/${seed.employees.kabir}`), cookies),
      orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.kabir })
    );
    expect(other.status).toBe(404);
  });
});
