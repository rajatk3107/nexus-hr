import { beforeEach, describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { EmployeeProfile, OrganizationMembership, User } from '@/models';
import { PATCH as employeePATCH } from '@/app/api/orgs/[orgId]/employees/[employeeId]/route';
import { GET as managersGET } from '@/app/api/orgs/[orgId]/managers/route';
import { employeeScopeFilter } from '@/lib/auth/scope';
import type { OrgAuthContext } from '@/lib/auth/rbac';
import {
  authedRequest,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

describe('manager assignment', () => {
  let seed: SeedResult;

  beforeEach(async () => {
    seed = await seedDatabase({ silent: true });
  });

  async function patch(email: string, employeeId: string, body: unknown) {
    const cookies = await loginAndGetCookies(email);
    return employeePATCH(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/employees/${employeeId}`,
        cookies,
        { method: 'PATCH', body }
      ),
      orgParams({ orgId: seed.apexOrgId, employeeId })
    );
  }

  it('HR can assign a manager', async () => {
    const res = await patch('sneha.hr@apextech.in', seed.employees.kabir, {
      managerUserId: seed.managerUserId,
    });
    expect(res.status).toBe(200);
    const doc = await EmployeeProfile.findById(seed.employees.kabir);
    expect(doc?.managerUserId?.toString()).toBe(seed.managerUserId);
  });

  it('null clears the assignment', async () => {
    const res = await patch('sneha.hr@apextech.in', seed.employees.aarav, {
      managerUserId: null,
    });
    expect(res.status).toBe(200);
    const doc = await EmployeeProfile.findById(seed.employees.aarav);
    expect(doc?.managerUserId ?? null).toBeNull();
  });

  it('assigning a non-manager is rejected', async () => {
    const rohan = await User.findOne({ email: 'rohan@apextech.in' });
    const res = await patch('sneha.hr@apextech.in', seed.employees.kabir, {
      managerUserId: rohan!._id.toString(),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('INVALID_MANAGER');
    const doc = await EmployeeProfile.findById(seed.employees.kabir);
    expect(doc?.managerUserId ?? null).toBeNull();
  });

  it('assigning a non-active manager is rejected', async () => {
    await OrganizationMembership.updateOne(
      { userId: seed.managerUserId, orgId: seed.apexOrgId },
      { status: 'SUSPENDED' }
    );
    const res = await patch('sneha.hr@apextech.in', seed.employees.kabir, {
      managerUserId: seed.managerUserId,
    });
    expect(res.status).toBe(400);
  });

  it('editing an employee whose manager became inactive still succeeds', async () => {
    await patch('sneha.hr@apextech.in', seed.employees.kabir, {
      managerUserId: seed.managerUserId,
    });
    await OrganizationMembership.updateOne(
      { userId: seed.managerUserId, orgId: seed.apexOrgId },
      { status: 'SUSPENDED' }
    );
    const res = await patch('sneha.hr@apextech.in', seed.employees.kabir, {
      department: 'Support',
      managerUserId: seed.managerUserId,
    });
    expect(res.status).toBe(200);
    const doc = await EmployeeProfile.findById(seed.employees.kabir);
    expect(doc?.department).toBe('Support');
    expect(doc?.managerUserId?.toString()).toBe(seed.managerUserId);
  });

  it('managers cannot assign', async () => {
    // Kabir is not his: out of scope is 404 (never 403), and nothing changes.
    const res = await patch('manager@apextech.in', seed.employees.kabir, {
      managerUserId: seed.managerUserId,
    });
    expect(res.status).toBe(404);
    const doc = await EmployeeProfile.findById(seed.employees.kabir);
    expect(doc?.managerUserId ?? null).toBeNull();
  });

  it('managers endpoint lists active managers', async () => {
    const hr = await loginAndGetCookies('sneha.hr@apextech.in');
    const res = await managersGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/managers`,
        hr
      ),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    const managers = body.data.managers;
    expect(managers).toEqual([
      expect.objectContaining({
        userId: seed.managerUserId,
        name: 'Arjun Rao',
        email: 'manager@apextech.in',
      }),
    ]);
    expect(managers).toHaveLength(1);

    const mgr = await loginAndGetCookies('manager@apextech.in');
    const denied = await managersGET(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/managers`,
        mgr
      ),
      orgParams({ orgId: seed.apexOrgId })
    );
    expect(denied.status).toBe(403);
  });
});

describe('employeeScopeFilter', () => {
  const orgId = new Types.ObjectId();
  const userId = new Types.ObjectId().toString();
  const ctx = (role: string) =>
    ({
      auth: { userId, email: 'x@y.z', name: 'X' },
      membership: { role },
      org: { _id: orgId },
    }) as unknown as OrgAuthContext;

  it('includes managerUserId for manager ctx', () => {
    const f = employeeScopeFilter(ctx('MANAGER'));
    expect(f.orgId.equals(orgId)).toBe(true);
    expect(f.managerUserId?.toString()).toBe(userId);
  });

  it('omits managerUserId for HR ctx', () => {
    const f = employeeScopeFilter(ctx('HR_ADMIN'));
    expect(f.orgId.equals(orgId)).toBe(true);
    expect('managerUserId' in f).toBe(false);
  });
});
