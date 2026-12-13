import { beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { EmployeeProfile, OrganizationMembership, User } from '@/models';
import { POST as membersPOST } from '@/app/api/orgs/[orgId]/members/route';
import { POST as loginPOST } from '@/app/api/auth/login/route';
import {
  authedRequest,
  jsonRequest,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

const ROHAN = 'rohan@apextech.in';
const PASSWORD = 'Str0ng!Passw0rd#';

describe('Add team member as an Employee', () => {
  let seed: SeedResult;

  beforeEach(async () => {
    seed = await seedDatabase({ silent: true });
  });

  async function add(body: Record<string, unknown>, email = ROHAN) {
    const cookies = await loginAndGetCookies(email);
    return membersPOST(
      authedRequest(`http://localhost:3000/api/orgs/${seed.apexOrgId}/members`, cookies, {
        method: 'POST',
        body,
      }),
      orgParams({ orgId: seed.apexOrgId })
    );
  }

  it('creates the login, the EMPLOYEE membership and a linked employee record', async () => {
    const res = await add({
      name: 'Riya Sen',
      email: 'riya@apextech.in',
      password: PASSWORD,
      role: 'EMPLOYEE',
      employee: { code: 'APX-150', roleTitle: 'Cashier', department: 'Store' },
    });
    expect(res.status).toBe(201);
    const user = await User.findOne({ email: 'riya@apextech.in' });
    expect(user).toBeTruthy();
    const membership = await OrganizationMembership.findOne({ userId: user!._id, orgId: seed.apexOrgId });
    expect(membership!.role).toBe('EMPLOYEE');
    const profile = await EmployeeProfile.findOne({ orgId: seed.apexOrgId, code: 'APX-150' });
    expect(profile!.userId!.toString()).toBe(user!._id.toString());
    expect(profile!.roleTitle).toBe('Cashier');
    expect(profile!.department).toBe('Store');
    expect(profile!.salary.earnings.length).toBeGreaterThan(0);

    // and they can log in
    const login = await loginPOST(
      jsonRequest('http://localhost:3000/api/auth/login', {
        method: 'POST',
        body: { email: 'riya@apextech.in', password: PASSWORD },
      })
    );
    expect(login.status).toBe(200);
  });

  it('needs an employee code when there is no existing record', async () => {
    const res = await add({ name: 'Riya Sen', email: 'riya@apextech.in', password: PASSWORD, role: 'EMPLOYEE' });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('EMPLOYEE_CODE_REQUIRED');
    expect(await User.exists({ email: 'riya@apextech.in' })).toBeNull();
  });

  it('a taken employee code is refused before any login is created', async () => {
    const res = await add({
      name: 'Riya Sen',
      email: 'riya@apextech.in',
      password: PASSWORD,
      role: 'EMPLOYEE',
      employee: { code: 'APX-101' },
    });
    expect(res.status).toBe(409);
    expect(await User.exists({ email: 'riya@apextech.in' })).toBeNull();
  });

  it('links a login to an employee record that was added without one', async () => {
    const profile = await EmployeeProfile.create({
      orgId: seed.apexOrgId,
      code: 'APX-160',
      name: 'Dev Patel',
      email: 'dev@apextech.in',
    });
    const res = await add({ name: 'Dev Patel', email: 'dev@apextech.in', password: PASSWORD, role: 'EMPLOYEE' });
    expect(res.status).toBe(201);
    const user = await User.findOne({ email: 'dev@apextech.in' });
    const linked = await EmployeeProfile.findById(profile._id);
    expect(linked!.userId!.toString()).toBe(user!._id.toString());
    expect(await EmployeeProfile.countDocuments({ orgId: seed.apexOrgId, email: 'dev@apextech.in' })).toBe(1);
  });

  it('other roles are unchanged and HR still cannot add members', async () => {
    const res = await add({ name: 'Desk Two', email: 'desk2@apextech.in', password: PASSWORD, role: 'PUNCH_OPERATOR' });
    expect(res.status).toBe(201);
    expect(await EmployeeProfile.exists({ email: 'desk2@apextech.in' })).toBeNull();
    const hr = await add(
      { name: 'X', email: 'x@apextech.in', password: PASSWORD, role: 'EMPLOYEE', employee: { code: 'Z-1' } },
      'sneha.hr@apextech.in'
    );
    expect(hr.status).toBe(403);
  });
});
