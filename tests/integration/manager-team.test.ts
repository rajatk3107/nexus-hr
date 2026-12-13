import { beforeEach, describe, expect, it } from 'vitest';
import { seedDatabase, type SeedResult } from '@/scripts/seed-data';
import { EmployeeProfile, User } from '@/models';
import { PUT as teamPUT } from '@/app/api/orgs/[orgId]/managers/[userId]/team/route';
import {
  authedRequest,
  loginAndGetCookies,
  orgParams,
  setupTestDatabase,
} from './helpers';

setupTestDatabase();

const HR = 'sneha.hr@apextech.in';
const MANAGER = 'manager@apextech.in';

describe("setting a manager's team in one go", () => {
  let seed: SeedResult;

  beforeEach(async () => {
    seed = await seedDatabase({ silent: true });
  });

  async function putTeam(email: string, userId: string, employeeIds: string[]) {
    const cookies = await loginAndGetCookies(email);
    return teamPUT(
      authedRequest(
        `http://localhost:3000/api/orgs/${seed.apexOrgId}/managers/${userId}/team`,
        cookies,
        { method: 'PUT', body: { employeeIds } }
      ),
      orgParams({ orgId: seed.apexOrgId, userId })
    );
  }

  async function teamOf(userId: string) {
    const docs = await EmployeeProfile.find({ managerUserId: userId }).select('_id').lean();
    return docs.map((d) => d._id.toString()).sort();
  }

  it('adds the listed employees and removes ones no longer listed', async () => {
    // Arjun starts with Aarav + Priya; give him Priya + Kabir + Meera instead.
    const ids = [seed.employees.priya, seed.employees.kabir, seed.employees.meera];
    const res = await putTeam(HR, seed.managerUserId, ids);
    expect(res.status).toBe(200);
    expect((await res.json()).data.team.sort()).toEqual([...ids].sort());
    expect(await teamOf(seed.managerUserId)).toEqual([...ids].sort());
    const aarav = await EmployeeProfile.findById(seed.employees.aarav);
    expect(aarav!.managerUserId ?? null).toBeNull();
  });

  it('an empty list clears the whole team', async () => {
    expect((await putTeam(HR, seed.managerUserId, [])).status).toBe(200);
    expect(await teamOf(seed.managerUserId)).toEqual([]);
  });

  it('rejects someone who is not a manager and employees from another org', async () => {
    const rohan = await User.findOne({ email: 'rohan@apextech.in' });
    expect((await putTeam(HR, rohan!._id.toString(), [seed.employees.kabir])).status).toBe(400);

    const res = await putTeam(HR, seed.managerUserId, [seed.employees.kabir, seed.employees.liam]);
    expect(res.status).toBe(400);
    // nothing changed
    expect(await teamOf(seed.managerUserId)).toEqual(
      [seed.employees.aarav, seed.employees.priya].sort()
    );
  });

  it('managers cannot change teams', async () => {
    expect((await putTeam(MANAGER, seed.managerUserId, [seed.employees.kabir])).status).toBe(403);
  });
});
