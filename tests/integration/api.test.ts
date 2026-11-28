import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { NextRequest } from 'next/server';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { POST as loginPOST } from '@/app/api/auth/login/route';
import { GET as orgsGET, POST as orgsPOST } from '@/app/api/orgs/route';
import { GET as employeesGET } from '@/app/api/orgs/[orgId]/employees/route';
import { GET as liveFloorGET } from '@/app/api/orgs/[orgId]/live-floor/route';
import { GET as attendanceGET } from '@/app/api/orgs/[orgId]/attendance/route';
import { PATCH as correctPATCH } from '@/app/api/orgs/[orgId]/attendance/[dayId]/correct/route';
import { GET as deskRosterGET } from '@/app/api/orgs/[orgId]/desk/roster/route';
import { POST as deskPunchInPOST } from '@/app/api/orgs/[orgId]/desk/punch-in/route';
import { POST as deskPunchOutPOST } from '@/app/api/orgs/[orgId]/desk/punch-out/route';
import { GET as exportCsvGET } from '@/app/api/orgs/[orgId]/exports/attendance.csv/route';
import { GET as exportPdfGET } from '@/app/api/orgs/[orgId]/exports/payslip/[employeeId]/route';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';

let mongod: MongoMemoryServer | null = null;
let seed: SeedResult;

async function loginAndGetCookies(email: string): Promise<string> {
  const req = new NextRequest('http://localhost:3000/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Password123!' }),
    headers: { 'Content-Type': 'application/json' },
  });
  const res = await loginPOST(req);
  expect(res.status).toBe(200);

  const setCookieHeader = res.headers.getSetCookie();
  return setCookieHeader.map((c) => c.split(';')[0]).join('; ');
}

function authedRequest(
  url: string,
  cookieHeader: string,
  init?: RequestInit
): NextRequest {
  const headers = new Headers(init?.headers);
  headers.set('Cookie', cookieHeader);
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return new NextRequest(url, {
    method: init?.method || 'GET',
    body: init?.body as string | undefined,
    headers,
  });
}

describe('NexusHR API Integration & RBAC Tests', () => {
  beforeAll(async () => {
    if (process.env.MONGODB_TEST_URI) {
      process.env.MONGODB_URI = process.env.MONGODB_TEST_URI;
    } else {
      mongod = await MongoMemoryServer.create();
      process.env.MONGODB_URI = mongod.getUri();
    }
    process.env.JWT_ACCESS_SECRET =
      'test-access-secret-minimum-32-characters-long';
    process.env.JWT_REFRESH_SECRET =
      'test-refresh-secret-minimum-32-characters-long';
  });

  beforeEach(async () => {
    seed = await seedDatabase({ silent: true });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('enforces multi-org membership switching and strict tenant isolation', async () => {
    const rohanCookies = await loginAndGetCookies('rohan@apextech.in');
    const snehaCookies = await loginAndGetCookies('sneha.hr@apextech.in');

    // Rohan has access to both Apex and Veloce
    const rohanOrgsRes = await orgsGET(
      authedRequest('http://localhost:3000/api/orgs', rohanCookies)
    );
    expect(rohanOrgsRes.status).toBe(200);
    const rohanOrgsJson = await rohanOrgsRes.json();
    expect(rohanOrgsJson.data.organizations).toHaveLength(2);

    // Sneha (Apex HR Admin) succeeds on Apex, gets 403 on Veloce
    const apexLiveRes = await liveFloorGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/live-floor`,
        snehaCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(apexLiveRes.status).toBe(200);

    const veloceLiveRes = await liveFloorGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.veloceOrgId}/live-floor`,
        snehaCookies
      ),
      { params: Promise.resolve({ orgId: seed.veloceOrgId }) }
    );
    expect(veloceLiveRes.status).toBe(403);
  });

  it('strictly isolates PUNCH_OPERATOR: succeeds on desk, 403 on admin/salary/exports, zero salary leakage', async () => {
    const deskCookies = await loginAndGetCookies('desk@apextech.in');

    // 1. Desk roster succeeds and leaks zero salary/tax/email fields
    const rosterRes = await deskRosterGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/desk/roster`,
        deskCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(rosterRes.status).toBe(200);
    const rosterJson = await rosterRes.json();
    expect(rosterJson.data.roster.length).toBeGreaterThanOrEqual(4);
    for (const emp of rosterJson.data.roster) {
      expect(emp).not.toHaveProperty('salary');
      expect(emp).not.toHaveProperty('computedSalary');
      expect(emp).not.toHaveProperty('taxRegime');
      expect(emp).not.toHaveProperty('email');
      expect(emp).not.toHaveProperty('earnings');
      expect(emp).not.toHaveProperty('deductions');
    }

    // 2. Desk punch-in & punch-out succeed for today (Meera is initially out)
    const punchInRes = await deskPunchInPOST(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/desk/punch-in`,
        deskCookies,
        {
          method: 'POST',
          body: JSON.stringify({ employeeId: seed.employees.meera }),
        }
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(punchInRes.status).toBe(200);

    const punchOutRes = await deskPunchOutPOST(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/desk/punch-out`,
        deskCookies,
        {
          method: 'POST',
          body: JSON.stringify({
            employeeId: seed.employees.meera,
            breakReason: 'Lunch Break',
          }),
        }
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(punchOutRes.status).toBe(200);

    // 3. Rejects past/future date overrides on Desk
    const forgedDateRes = await deskPunchInPOST(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/desk/punch-in`,
        deskCookies,
        {
          method: 'POST',
          body: JSON.stringify({
            employeeId: seed.employees.meera,
            dateKey: '2026-01-01',
          }),
        }
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(forgedDateRes.status).toBe(400);

    // 4. Hard 403 Forbidden on ALL admin, salary, attendance, org, and export endpoints
    const empRes = await employeesGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/employees`,
        deskCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(empRes.status).toBe(403);

    const liveRes = await liveFloorGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/live-floor`,
        deskCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(liveRes.status).toBe(403);

    const attRes = await attendanceGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/attendance`,
        deskCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(attRes.status).toBe(403);

    const createOrgRes = await orgsPOST(
      authedRequest('http://localhost:3000/api/orgs', deskCookies, {
        method: 'POST',
        body: JSON.stringify({ name: 'Unauthorized Org' }),
      })
    );
    expect(createOrgRes.status).toBe(403);

    const csvRes = await exportCsvGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/exports/attendance.csv`,
        deskCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(csvRes.status).toBe(403);

    const pdfRes = await exportPdfGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/exports/payslip/${seed.employees.aarav}.pdf`,
        deskCookies
      ),
      {
        params: Promise.resolve({
          orgId: seed.apexOrgId,
          employeeId: `${seed.employees.aarav}.pdf`,
        }),
      }
    );
    expect(pdfRes.status).toBe(403);
  });

  it('allows EMPLOYEE to download own PDF payslip and rejects downloading another employee payslip', async () => {
    const aaravCookies = await loginAndGetCookies('aarav@apextech.in');

    const ownPdfRes = await exportPdfGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/exports/payslip/${seed.employees.aarav}.pdf`,
        aaravCookies
      ),
      {
        params: Promise.resolve({
          orgId: seed.apexOrgId,
          employeeId: `${seed.employees.aarav}.pdf`,
        }),
      }
    );
    expect(ownPdfRes.status).toBe(200);
    expect(ownPdfRes.headers.get('content-type')).toBe('application/pdf');
    const pdfBuf = Buffer.from(await ownPdfRes.arrayBuffer());
    expect(pdfBuf.subarray(0, 4).toString()).toBe('%PDF');

    const otherPdfRes = await exportPdfGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/exports/payslip/${seed.employees.priya}.pdf`,
        aaravCookies
      ),
      {
        params: Promise.resolve({
          orgId: seed.apexOrgId,
          employeeId: `${seed.employees.priya}.pdf`,
        }),
      }
    );
    expect(otherPdfRes.status).toBe(403);
  });

  it('allows HR Admin to resolve flagged MISSING_PUNCH_OUT and exports valid CSV', async () => {
    const snehaCookies = await loginAndGetCookies('sneha.hr@apextech.in');

    // Fetch live floor to inspect missing punch alert
    const liveRes = await liveFloorGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/live-floor`,
        snehaCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(liveRes.status).toBe(200);
    const liveJson = await liveRes.json();
    expect(liveJson.data.missingPunchAlerts).toHaveLength(1);
    const alert = liveJson.data.missingPunchAlerts[0];

    const outAt = new Date(
      new Date(alert.inAt).getTime() + 8 * 3600 * 1000
    ).toISOString();

    const correctRes = await correctPATCH(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/attendance/${alert.dayId}/correct`,
        snehaCookies,
        {
          method: 'PATCH',
          body: JSON.stringify({
            sessionId: alert.sessionId,
            outAt,
            breakReason: 'End of Shift',
            correctionNote: 'Verified end time with Kabir',
          }),
        }
      ),
      {
        params: Promise.resolve({
          orgId: seed.apexOrgId,
          dayId: alert.dayId,
        }),
      }
    );
    expect(correctRes.status).toBe(200);
    const correctJson = await correctRes.json();
    expect(correctJson.data.attendanceDay.missingPunchFlag).toBe(false);
    expect(correctJson.data.attendanceDay.totalWorkedSec).toBe(8 * 3600);
    expect(correctJson.data.attendanceDay.sessions[0].source).toBe(
      'ADMIN_CORRECTION'
    );

    // Export CSV for current month
    const month = getDateKeyInTimezone('Asia/Kolkata').slice(0, 7);
    const csvRes = await exportCsvGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/exports/attendance.csv?month=${month}`,
        snehaCookies
      ),
      { params: Promise.resolve({ orgId: seed.apexOrgId }) }
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get('content-type')).toContain('text/csv');
    const csvText = await csvRes.text();
    expect(csvText).toContain('Employee Code,Employee Name,Department');
    expect(csvText).toContain('APX-101');
    expect(csvText).toContain('Aarav Sharma');
  });
});
