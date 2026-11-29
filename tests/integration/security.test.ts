import { beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import {
  GET as membersGET,
  POST as membersPOST,
} from '@/app/api/orgs/[orgId]/members/route';
import {
  GET as employeesGET,
  POST as employeesPOST,
} from '@/app/api/orgs/[orgId]/employees/route';
import {
  GET as employeeGET,
  PATCH as employeePATCH,
} from '@/app/api/orgs/[orgId]/employees/[employeeId]/route';
import { GET as kycGET } from '@/app/api/orgs/[orgId]/employees/[employeeId]/kyc/[docType]/route';
import { GET as attendanceGET } from '@/app/api/orgs/[orgId]/attendance/route';
import { GET as exportCsvGET } from '@/app/api/orgs/[orgId]/exports/attendance.csv/route';
import { GET as payslipGET } from '@/app/api/orgs/[orgId]/exports/payslip/[employeeId]/route';
import { GET as meAttendanceGET } from '@/app/api/orgs/[orgId]/me/attendance/route';
import { GET as meSalaryGET } from '@/app/api/orgs/[orgId]/me/salary/route';
import { PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { POST as registerPOST } from '@/app/api/auth/register/route';
import { POST as refreshPOST } from '@/app/api/auth/refresh/route';
import { AttendanceCorrectionLog, AttendanceDay, Organization, RefreshSession } from '@/models';
import { PATCH as correctPATCH } from '@/app/api/orgs/[orgId]/attendance/[dayId]/correct/route';
import { getDateKeyInTimezone } from '@/lib/domain/attendance';
import {
  flagPriorMissingPunchOuts,
  performPunchIn,
  performPunchOut,
} from '@/lib/services/attendance.service';
import { vi } from 'vitest';
import { EmployeeProfile, OrganizationMembership, User } from '@/models';
import {
  authedRequest,
  jsonRequest,
  login,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

let seed: SeedResult;

beforeEach(async () => {
  seed = await seedDatabase({ silent: true });
});

function membersUrl(orgId: string) {
  return `http://localhost:3000/api/orgs/${orgId}/members`;
}

describe('Members API', () => {
  it('rejects adding a new member without an explicit password (no shared default password)', async () => {
    const cookies = await loginAndGetCookies('rohan@apextech.in');
    const res = await membersPOST(
      authedRequest(membersUrl(seed.apexOrgId), cookies, {
        method: 'POST',
        body: { name: 'New Admin', email: 'new.admin@apextech.in', role: 'HR_ADMIN' },
      }),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(400);
    expect(await User.exists({ email: 'new.admin@apextech.in' })).toBeNull();

    const defaultLogin = await login('new.admin@apextech.in', 'Password123!');
    expect(defaultLogin.status).toBe(401);
  });

  it('rejects weak passwords for new members', async () => {
    const cookies = await loginAndGetCookies('rohan@apextech.in');
    const res = await membersPOST(
      authedRequest(membersUrl(seed.apexOrgId), cookies, {
        method: 'POST',
        body: {
          name: 'Weak Pass',
          email: 'weak@apextech.in',
          role: 'HR_ADMIN',
          password: 'alllowercase',
        },
      }),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(400);
  });

  it('creates a new member with a strong password and reports that a new account was created', async () => {
    const cookies = await loginAndGetCookies('rohan@apextech.in');
    const res = await membersPOST(
      authedRequest(membersUrl(seed.apexOrgId), cookies, {
        method: 'POST',
        body: {
          name: 'Strong Pass',
          email: 'strong@apextech.in',
          role: 'PAYROLL_ADMIN',
          password: 'Sup3rSecure!pass',
        },
      }),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.data.createdNewAccount).toBe(true);
    expect((await login('strong@apextech.in', 'Sup3rSecure!pass')).status).toBe(200);
  });

  it('adds an existing account without a password and reports that the account already existed', async () => {
    const cookies = await loginAndGetCookies('rohan@apextech.in');
    // Liam belongs to Veloce only; adding him to Apex must not require/alter a password
    const res = await membersPOST(
      authedRequest(membersUrl(seed.apexOrgId), cookies, {
        method: 'POST',
        body: { name: 'Ignored Name', email: 'liam@velocecloud.io', role: 'HR_ADMIN' },
      }),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.data.createdNewAccount).toBe(false);
  });

  it('never lets another Super Admin change the primary admin role via add-member', async () => {
    // Make Sneha a (non-primary) Super Admin of Apex
    const sneha = await User.findOne({ email: 'sneha.hr@apextech.in' });
    await OrganizationMembership.updateOne(
      { userId: sneha!._id, orgId: seed.apexOrgId },
      { $set: { role: 'SUPER_ADMIN' } }
    );
    const snehaCookies = await loginAndGetCookies('sneha.hr@apextech.in');

    const res = await membersPOST(
      authedRequest(membersUrl(seed.apexOrgId), snehaCookies, {
        method: 'POST',
        body: { name: 'Rohan', email: 'rohan@apextech.in', role: 'PUNCH_OPERATOR' },
      }),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(400);

    const listRes = await membersGET(
      authedRequest(membersUrl(seed.apexOrgId), snehaCookies),
      orgParams({ orgId: seed.apexOrgId })
    );
    const members = (await listRes.json()).data.members as Array<{
      email: string;
      role: string;
      isPrimaryAdmin: boolean;
    }>;
    const rohan = members.find((m) => m.email === 'rohan@apextech.in');
    expect(rohan?.isPrimaryAdmin).toBe(true);
    expect(rohan?.role).toBe('SUPER_ADMIN');
  });
});

// ─── KYC exposure & encryption ────────────────────────────────────────

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const PNG_DATA_URL = `data:image/png;base64,${PNG_BYTES.toString('base64')}`;
const AADHAAR = '234567890123';
const PAN = 'ABCDE1234F';

function employeeUrl(orgId: string, employeeId: string) {
  return `http://localhost:3000/api/orgs/${orgId}/employees/${employeeId}`;
}

async function attachKycToAarav(cookies: string) {
  const res = await employeePATCH(
    authedRequest(employeeUrl(seed.apexOrgId, seed.employees.aarav), cookies, {
      method: 'PATCH',
      body: {
        kyc: {
          aadhaarNumber: AADHAAR,
          panNumber: PAN,
          aadhaarCard: {
            fileName: 'aadhaar.png',
            mimeType: 'image/png',
            dataUrl: PNG_DATA_URL,
          },
        },
      },
    }),
    orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.aarav })
  );
  expect(res.status).toBe(200);
  return res;
}

function kycDownload(cookies: string, docType = 'aadhaarCard') {
  return kycGET(
    authedRequest(
      `${employeeUrl(seed.apexOrgId, seed.employees.aarav)}/kyc/${docType}`,
      cookies
    ),
    orgParams({
      orgId: seed.apexOrgId,
      employeeId: seed.employees.aarav,
      docType,
    })
  );
}

describe('KYC data protection', () => {
  it('never returns KYC document data or full ID numbers in the employee list', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    await attachKycToAarav(rohan);

    const res = await employeesGET(
      authedRequest(`http://localhost:3000/api/orgs/${seed.apexOrgId}/employees`, rohan),
      orgParams({ orgId: seed.apexOrgId })
    );
    const body = await res.text();
    expect(body).not.toContain(PNG_BYTES.toString('base64'));
    expect(body).not.toContain(AADHAAR);
    expect(body).not.toContain(PAN);

    const aarav = JSON.parse(body).data.employees.find(
      (e: { id: string }) => e.id === seed.employees.aarav
    );
    expect(aarav.kyc.aadhaarNumber).toBe('XXXX XXXX 0123');
    expect(aarav.kyc.aadhaarCard).toEqual(
      expect.objectContaining({ fileName: 'aadhaar.png', mimeType: 'image/png' })
    );
    expect(aarav.kyc.aadhaarCard).not.toHaveProperty('dataUrl');
  });

  it('reveals full ID numbers in the detail view only to profile editors (Super/HR Admin)', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    await attachKycToAarav(rohan);

    const detail = async (cookies: string) => {
      const res = await employeeGET(
        authedRequest(employeeUrl(seed.apexOrgId, seed.employees.aarav), cookies),
        orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.aarav })
      );
      expect(res.status).toBe(200);
      return res.text();
    };

    const hrBody = await detail(await loginAndGetCookies('sneha.hr@apextech.in'));
    expect(JSON.parse(hrBody).data.employee.kyc.aadhaarNumber).toBe(AADHAAR);
    expect(JSON.parse(hrBody).data.employee.kyc.panNumber).toBe(PAN);
    expect(hrBody).not.toContain(PNG_BYTES.toString('base64'));

    const payrollBody = await detail(await loginAndGetCookies('vikram.pay@apextech.in'));
    expect(payrollBody).not.toContain(AADHAAR);
    expect(JSON.parse(payrollBody).data.employee.kyc.panNumber).toBe('XXXXXX234F');
  });

  it('stores KYC numbers and documents encrypted at rest and still serves the original file', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    await attachKycToAarav(rohan);

    const raw = await EmployeeProfile.collection.findOne({
      _id: (await EmployeeProfile.findById(seed.employees.aarav))!._id,
    });
    const rawJson = JSON.stringify(raw?.kyc);
    expect(rawJson).not.toContain(AADHAAR);
    expect(rawJson).not.toContain(PAN);
    expect(rawJson).not.toContain(PNG_BYTES.toString('base64'));

    const fileRes = await kycDownload(rohan);
    expect(fileRes.status).toBe(200);
    expect(Buffer.from(await fileRes.arrayBuffer())).toEqual(PNG_BYTES);
    expect(fileRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(fileRes.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('keeps an existing KYC document when a profile update omits it', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    await attachKycToAarav(rohan);

    const res = await employeePATCH(
      authedRequest(employeeUrl(seed.apexOrgId, seed.employees.aarav), rohan, {
        method: 'PATCH',
        body: { roleTitle: 'Senior Engineer', kyc: { aadhaarNumber: AADHAAR, panNumber: PAN } },
      }),
      orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.aarav })
    );
    expect(res.status).toBe(200);
    expect((await kycDownload(rohan)).status).toBe(200);
  });

  it('removes a KYC document only when explicitly set to null', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    await attachKycToAarav(rohan);

    await employeePATCH(
      authedRequest(employeeUrl(seed.apexOrgId, seed.employees.aarav), rohan, {
        method: 'PATCH',
        body: { kyc: { aadhaarCard: null } },
      }),
      orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.aarav })
    );
    expect((await kycDownload(rohan)).status).toBe(404);
  });

  it('blocks Payroll Admin from downloading identity documents', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    await attachKycToAarav(rohan);
    const vikram = await loginAndGetCookies('vikram.pay@apextech.in');
    expect((await kycDownload(vikram)).status).toBe(403);
  });

  it('still serves legacy plaintext KYC records written before encryption', async () => {
    await EmployeeProfile.collection.updateOne(
      { _id: (await EmployeeProfile.findById(seed.employees.aarav))!._id },
      {
        $set: {
          'kyc.aadhaarNumber': AADHAAR,
          'kyc.aadhaarCard': {
            fileName: 'legacy.png',
            mimeType: 'image/png',
            dataUrl: PNG_DATA_URL,
            uploadedAt: new Date(),
          },
        },
      }
    );
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    const fileRes = await kycDownload(rohan);
    expect(fileRes.status).toBe(200);
    expect(Buffer.from(await fileRes.arrayBuffer())).toEqual(PNG_BYTES);
  });

  it('rejects uploads whose bytes do not match the declared file type', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const res = await employeePATCH(
      authedRequest(employeeUrl(seed.apexOrgId, seed.employees.aarav), rohan, {
        method: 'PATCH',
        body: {
          kyc: {
            aadhaarCard: {
              fileName: 'evil.png',
              mimeType: 'image/png',
              dataUrl: `data:image/png;base64,${html}`,
            },
          },
        },
      }),
      orgParams({ orgId: seed.apexOrgId, employeeId: seed.employees.aarav })
    );
    expect(res.status).toBe(400);
  });

  it('validates Aadhaar and PAN number formats', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    for (const kyc of [{ aadhaarNumber: '12345' }, { panNumber: 'NOTAPAN' }]) {
      const res = await employeesPOST(
        authedRequest(`http://localhost:3000/api/orgs/${seed.apexOrgId}/employees`, rohan, {
          method: 'POST',
          body: { name: 'Test Person', email: 'test.person@apextech.in', code: `APX-9${kyc.panNumber ? 1 : 2}`, kyc },
        }),
        orgParams({ orgId: seed.apexOrgId })
      );
      expect(res.status).toBe(400);
    }
  });
});

// ─── Query parameter validation ───────────────────────────────────────

describe('month query parameter', () => {
  const evil = encodeURIComponent('(a+)+$|.*');

  it('rejects non YYYY-MM month values on every month-scoped endpoint', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    const aarav = await loginAndGetCookies('aarav@apextech.in');
    const base = `http://localhost:3000/api/orgs/${seed.apexOrgId}`;
    const empId = seed.employees.aarav;

    const responses = await Promise.all([
      attendanceGET(authedRequest(`${base}/attendance?month=${evil}`, rohan), orgParams({ orgId: seed.apexOrgId })),
      exportCsvGET(authedRequest(`${base}/exports/attendance.csv?month=${evil}`, rohan), orgParams({ orgId: seed.apexOrgId })),
      employeeGET(authedRequest(`${base}/employees/${empId}?month=${evil}`, rohan), orgParams({ orgId: seed.apexOrgId, employeeId: empId })),
      employeesGET(authedRequest(`${base}/employees?month=${evil}`, rohan), orgParams({ orgId: seed.apexOrgId })),
      payslipGET(authedRequest(`${base}/exports/payslip/${empId}.pdf?month=${evil}`, rohan), orgParams({ orgId: seed.apexOrgId, employeeId: `${empId}.pdf` })),
      meAttendanceGET(authedRequest(`${base}/me/attendance?month=2026-13`, aarav), orgParams({ orgId: seed.apexOrgId })),
    ]);
    expect(responses.map((r) => r.status)).toEqual([400, 400, 400, 400, 400, 400]);
  });

  it('still accepts a valid month', async () => {
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    const res = await attendanceGET(
      authedRequest(`http://localhost:3000/api/orgs/${seed.apexOrgId}/attendance?month=2026-01`, rohan),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(200);
    expect((await res.json()).data.month).toBe('2026-01');
  });
});

// ─── Brute-force protection ───────────────────────────────────────────

describe('login & registration rate limiting', () => {
  it('locks an email after 5 failed attempts from the same IP, even with the right password', async () => {
    const ip = { 'x-forwarded-for': '203.0.113.10' };
    for (let i = 0; i < 5; i++) {
      expect((await login('vikram.pay@apextech.in', 'WrongPass1!', ip)).status).toBe(401);
    }
    const locked = await login('vikram.pay@apextech.in', 'Password123!', ip);
    expect(locked.status).toBe(429);
    expect(locked.headers.get('retry-after')).toBeTruthy();
  });

  it('does not lock the account for a different IP', async () => {
    const attacker = { 'x-forwarded-for': '203.0.113.20' };
    for (let i = 0; i < 5; i++) {
      await login('sneha.hr@apextech.in', 'WrongPass1!', attacker);
    }
    const realUser = await login('sneha.hr@apextech.in', 'Password123!', {
      'x-forwarded-for': '198.51.100.7',
    });
    expect(realUser.status).toBe(200);
  });

  it('resets the failure count after a successful login', async () => {
    const ip = { 'x-forwarded-for': '203.0.113.30' };
    for (let i = 0; i < 4; i++) await login('aarav@apextech.in', 'WrongPass1!', ip);
    expect((await login('aarav@apextech.in', 'Password123!', ip)).status).toBe(200);
    for (let i = 0; i < 4; i++) await login('aarav@apextech.in', 'WrongPass1!', ip);
    expect((await login('aarav@apextech.in', 'Password123!', ip)).status).toBe(200);
  });

  it('limits account registrations per IP', async () => {
    const ip = { 'x-forwarded-for': '203.0.113.40' };
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await registerPOST(
        jsonRequest('http://localhost:3000/api/auth/register', {
          method: 'POST',
          headers: ip,
          body: {
            name: `Founder ${i}`,
            email: `founder${i}@startup.io`,
            password: 'Founder123!',
            orgName: `Startup ${i}`,
          },
        })
      );
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });
});

// ─── Refresh token rotation ───────────────────────────────────────────

function refreshCookieFrom(res: Response): string {
  const c = res.headers.getSetCookie().find((x) => x.startsWith('nexushr_refresh='));
  return c!.split(';')[0];
}

function refreshWith(cookie: string) {
  return refreshPOST(
    jsonRequest('http://localhost:3000/api/auth/refresh', {
      method: 'POST',
      headers: { Cookie: cookie },
    })
  );
}

describe('refresh token rotation', () => {
  it('rotates a refresh token exactly once even under concurrent requests', async () => {
    const cookie = refreshCookieFrom(await login('rohan@apextech.in'));
    const results = await Promise.all([refreshWith(cookie), refreshWith(cookie), refreshWith(cookie)]);
    const winners = results.filter((r) => r.status === 200);
    expect(winners).toHaveLength(1);

    // A near-simultaneous duplicate (e.g. second tab) must not nuke the winner's session
    const next = await refreshWith(refreshCookieFrom(winners[0]));
    expect(next.status).toBe(200);
  });

  it('revokes every session when an old refresh token is replayed later (token theft)', async () => {
    const res = await login('rohan@apextech.in');
    const stolen = refreshCookieFrom(res);
    const rotated = await refreshWith(stolen);
    expect(rotated.status).toBe(200);

    // Pretend the rotation happened 5 minutes ago, then replay the stolen token
    await RefreshSession.updateMany(
      { revokedAt: { $ne: null } },
      { $set: { revokedAt: new Date(Date.now() - 5 * 60 * 1000) } }
    );
    expect((await refreshWith(stolen)).status).toBe(401);
    expect((await refreshWith(refreshCookieFrom(rotated))).status).toBe(401);
  });
});

// ─── Concurrency ──────────────────────────────────────────────────────

describe('concurrent punches', () => {
  async function punchInTwiceConcurrently(employeeId: string) {
    const org = (await Organization.findById(seed.apexOrgId))!;
    const user = (await User.findOne({ email: 'desk@apextech.in' }))!;
    const attempt = () =>
      performPunchIn({
        org,
        employeeId,
        recordedByUserId: user._id.toString(),
        source: 'DESK',
        operatorName: 'Desk',
      }).then(
        () => 'ok' as const,
        (e: { status?: number }) => e.status
      );
    return Promise.all([attempt(), attempt(), attempt()]);
  }

  it('creates only one open session when a first punch-in of the day races', async () => {
    const results = await punchInTwiceConcurrently(seed.employees.meera);
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);
    expect(results.filter((r) => r === 409)).toHaveLength(2);

    const days = await AttendanceDay.find({ employeeId: seed.employees.meera }).lean();
    const openSessions = days.flatMap((d) => d.sessions).filter((x) => x.outAt === null);
    expect(openSessions).toHaveLength(1);
  });

  it('creates only one open session when returning from a break races', async () => {
    const org = (await Organization.findById(seed.apexOrgId))!;
    const user = (await User.findOne({ email: 'desk@apextech.in' }))!;
    const base = { org, employeeId: seed.employees.meera, recordedByUserId: user._id.toString(), source: 'DESK' as const };
    await performPunchIn(base);
    await performPunchOut({ ...base, breakReason: 'Lunch Break' });

    const results = await punchInTwiceConcurrently(seed.employees.meera);
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);

    const days = await AttendanceDay.find({ employeeId: seed.employees.meera }).lean();
    const openSessions = days.flatMap((d) => d.sessions).filter((x) => x.outAt === null);
    expect(openSessions).toHaveLength(1);
  });
});

// ─── Attendance corrections ───────────────────────────────────────────

describe('attendance corrections', () => {
  const H = 3600 * 1000;

  async function makePastDay() {
    const now = Date.now();
    const in1 = new Date(now - 30 * H);
    const dateKey = getDateKeyInTimezone('Asia/Kolkata', in1);
    await AttendanceDay.deleteMany({ employeeId: seed.employees.meera, dateKey });
    const day = await AttendanceDay.create({
      orgId: seed.apexOrgId,
      employeeId: seed.employees.meera,
      dateKey,
      dayStatus: 'MISSING_PUNCH_OUT',
      missingPunchFlag: true,
      sessions: [
        { sessionId: 's1', inAt: in1, outAt: new Date(now - 27 * H), workedSec: 3 * 3600, breakReason: 'Lunch Break', source: 'SELF' },
        { sessionId: 's2', inAt: new Date(now - 26 * H), outAt: null, source: 'SELF' },
      ],
    });
    return { day, in1, in2: new Date(now - 26 * H) };
  }

  async function correct(cookies: string, dayId: string, body: Record<string, unknown>) {
    return correctPATCH(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/attendance/${dayId}/correct`,
        cookies,
        { method: 'PATCH', body: { breakReason: 'End of Shift', correctionNote: 'Checked with Meera', ...body } }
      ),
      orgParams({ orgId: seed.apexOrgId, dayId })
    );
  }

  it('rejects a punch-out time in the future', async () => {
    const { day } = await makePastDay();
    const hr = await loginAndGetCookies('sneha.hr@apextech.in');
    const res = await correct(hr, day._id.toString(), {
      sessionId: 's2',
      outAt: new Date(Date.now() + H).toISOString(),
    });
    expect(res.status).toBe(400);
  });

  it('rejects a punch-out that overlaps the next session', async () => {
    const { day, in2 } = await makePastDay();
    const hr = await loginAndGetCookies('sneha.hr@apextech.in');
    const res = await correct(hr, day._id.toString(), {
      sessionId: 's1',
      outAt: new Date(in2.getTime() + H).toISOString(),
    });
    expect(res.status).toBe(400);
  });

  it('rejects a shift longer than 24 hours', async () => {
    const { day, in2 } = await makePastDay();
    const hr = await loginAndGetCookies('sneha.hr@apextech.in');
    const res = await correct(hr, day._id.toString(), {
      sessionId: 's2',
      outAt: new Date(in2.getTime() + 25 * H).toISOString(),
    });
    expect(res.status).toBe(400);
  });

  it('records an audit entry with the previous and new values for each correction', async () => {
    const { day, in2 } = await makePastDay();
    const hr = await loginAndGetCookies('sneha.hr@apextech.in');
    const outAt = new Date(in2.getTime() + 8 * H);
    const res = await correct(hr, day._id.toString(), { sessionId: 's2', outAt: outAt.toISOString() });
    expect(res.status).toBe(200);

    const logs = await AttendanceCorrectionLog.find({ dayId: day._id }).lean();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      sessionId: 's2',
      previousOutAt: null,
      newBreakReason: 'End of Shift',
      note: 'Checked with Meera',
    });
    expect(new Date(logs[0].newOutAt).toISOString()).toBe(outAt.toISOString());
    expect(logs[0].adminUserId.toString()).toBe(
      (await User.findOne({ email: 'sneha.hr@apextech.in' }))!._id.toString()
    );
  });
});

// ─── Payslip consistency ──────────────────────────────────────────────

/** Pull the text drawn into a pdf-lib generated PDF (hex-encoded Tj strings). */
async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  const chunks: string[] = [];
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const content = Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1');
    for (const m of content.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g)) {
      chunks.push(Buffer.from(m[1], 'hex').toString('latin1'));
    }
  }
  return chunks.join('\n');
}

describe('payslip', () => {
  it('shows the same attendance-based payable amount as the salary screen', async () => {
    const aarav = await loginAndGetCookies('aarav@apextech.in');
    const month = getDateKeyInTimezone('Asia/Kolkata').slice(0, 7);
    const base = `http://localhost:3000/api/orgs/${seed.apexOrgId}`;

    const salaryRes = await meSalaryGET(
      authedRequest(`${base}/me/salary?month=${month}`, aarav),
      orgParams({ orgId: seed.apexOrgId })
    );
    const estimate = (await salaryRes.json()).data.salaryEstimate;

    const pdfRes = await payslipGET(
      authedRequest(`${base}/exports/payslip/${seed.employees.aarav}.pdf?month=${month}`, aarav),
      orgParams({ orgId: seed.apexOrgId, employeeId: `${seed.employees.aarav}.pdf` })
    );
    expect(pdfRes.status).toBe(200);
    const text = await extractPdfText(new Uint8Array(await pdfRes.arrayBuffer()));

    const expectedNet = `INR ${Math.round(estimate.estimatedNet).toLocaleString('en-IN')}`;
    expect(text).toContain('PAYABLE FOR');
    expect(text).toContain(expectedNet);
  });

  it('sanitises the employee code used in the download filename', async () => {
    await EmployeeProfile.updateOne(
      { _id: seed.employees.aarav },
      { $set: { code: 'APX"; evil=1' } }
    );
    const rohan = await loginAndGetCookies('rohan@apextech.in');
    const res = await payslipGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/exports/payslip/${seed.employees.aarav}.pdf`,
        rohan
      ),
      orgParams({ orgId: seed.apexOrgId, employeeId: `${seed.employees.aarav}.pdf` })
    );
    const disposition = res.headers.get('content-disposition')!;
    expect(disposition).toMatch(/^attachment; filename="[\w.\-]+"$/);
  });
});

// ─── Read-path writes ─────────────────────────────────────────────────

describe('missing punch-out flagging', () => {
  it('runs the org-wide flagging update at most once per org per day', async () => {
    const spy = vi.spyOn(AttendanceDay, 'updateMany');
    try {
      await flagPriorMissingPunchOuts(seed.apexOrgId, '2099-01-02');
      await flagPriorMissingPunchOuts(seed.apexOrgId, '2099-01-02');
      await flagPriorMissingPunchOuts(seed.apexOrgId, '2099-01-02', seed.employees.aarav);
      expect(spy).toHaveBeenCalledTimes(1);

      await flagPriorMissingPunchOuts(seed.apexOrgId, '2099-01-03');
      expect(spy).toHaveBeenCalledTimes(2);
    } finally {
      spy.mockRestore();
    }
  });
});
