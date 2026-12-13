import { v4 as uuidv4 } from "uuid";
import { connectDB } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import {
  getDateKeyInTimezone,
  recomputeDayTotals,
} from "@/lib/domain/attendance";
import { getDaysInMonth, getPreviousMonthKey } from '@/lib/domain/salary';
import {
  AttendanceCorrectionLog,
  AttendanceDay,
  RateLimit,
  DeskAuditLog,
  EmployeeProfile,
  ImportLog,
  Organization,
  OrganizationMembership,
  RefreshSession,
  RevenueEntry,
  User,
} from "@/models";

export interface SeedResult {
  apexOrgId: string;
  veloceOrgId: string;
  employees: Record<string, string>;
  missingDayId: string;
  managerUserId: string;
}

export async function seedDatabase(options?: {
  silent?: boolean;
}): Promise<SeedResult> {
  await connectDB();

  // Clean existing collections for idempotent reset
  await Promise.all([
    RefreshSession.deleteMany({}),
    AttendanceCorrectionLog.deleteMany({}),
    RateLimit.deleteMany({}),
    DeskAuditLog.deleteMany({}),
    AttendanceDay.deleteMany({}),
    RevenueEntry.deleteMany({}),
    ImportLog.deleteMany({}),
    EmployeeProfile.deleteMany({}),
    OrganizationMembership.deleteMany({}),
    Organization.deleteMany({}),
    User.deleteMany({}),
  ]);

  const passwordHash = await hashPassword("Password123!");

  // 1. Create Users
  const [
    rohan,
    sneha,
    vikram,
    deskOp,
    aaravUser,
    priyaUser,
    kabirUser,
    meeraUser,
    liamUser,
    sofiaUser,
    arjunUser,
  ] = await User.create([
    { name: "Rohan Mehta", email: "rohan@apextech.in", passwordHash },
    { name: "Sneha Nair", email: "sneha.hr@apextech.in", passwordHash },
    { name: "Vikram Joshi", email: "vikram.pay@apextech.in", passwordHash },
    { name: "Desk Station #1", email: "desk@apextech.in", passwordHash },
    { name: "Aarav Sharma", email: "aarav@apextech.in", passwordHash },
    { name: "Priya Kulkarni", email: "priya@apextech.in", passwordHash },
    { name: "Kabir Verma", email: "kabir@apextech.in", passwordHash },
    { name: "Meera Iyer", email: "meera@apextech.in", passwordHash },
    { name: "Liam Carter", email: "liam@velocecloud.io", passwordHash },
    { name: "Sofia Reyes", email: "sofia@velocecloud.io", passwordHash },
    { name: "Arjun Rao", email: "manager@apextech.in", passwordHash },
  ]);

  // 2. Create Organizations
  const [apexOrg, veloceOrg] = await Organization.create([
    {
      name: "Apex Tech Pvt Ltd",
      slug: "apex-tech-pvt-ltd",
      location: "Bengaluru, IN",
      timezone: "Asia/Kolkata",
      currency: "INR",
      symbol: "₹",
      dailyTargetHours: 8,
      monthlyTargetHours: 176,
      workingDaysPerMonth: 22,
      createdBy: rohan._id,
    },
    {
      name: "Veloce Cloud Inc",
      slug: "veloce-cloud-inc",
      location: "Austin, US",
      timezone: "America/Chicago",
      currency: "USD",
      symbol: "$",
      dailyTargetHours: 8,
      monthlyTargetHours: 168,
      workingDaysPerMonth: 21,
      createdBy: rohan._id,
    },
  ]);

  // 3. Create Memberships
  await OrganizationMembership.create([
    // Apex Tech
    {
      userId: rohan._id,
      orgId: apexOrg._id,
      role: "SUPER_ADMIN",
      isPrimaryAdmin: true,
      status: "ACTIVE",
    },
    {
      userId: sneha._id,
      orgId: apexOrg._id,
      role: "HR_ADMIN",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: vikram._id,
      orgId: apexOrg._id,
      role: "PAYROLL_ADMIN",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: deskOp._id,
      orgId: apexOrg._id,
      role: "PUNCH_OPERATOR",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: aaravUser._id,
      orgId: apexOrg._id,
      role: "EMPLOYEE",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: priyaUser._id,
      orgId: apexOrg._id,
      role: "EMPLOYEE",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: kabirUser._id,
      orgId: apexOrg._id,
      role: "EMPLOYEE",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: meeraUser._id,
      orgId: apexOrg._id,
      role: "EMPLOYEE",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: arjunUser._id,
      orgId: apexOrg._id,
      role: "MANAGER",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    // Veloce Cloud
    {
      userId: rohan._id,
      orgId: veloceOrg._id,
      role: "SUPER_ADMIN",
      isPrimaryAdmin: true,
      status: "ACTIVE",
    },
    {
      userId: liamUser._id,
      orgId: veloceOrg._id,
      role: "EMPLOYEE",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
    {
      userId: sofiaUser._id,
      orgId: veloceOrg._id,
      role: "EMPLOYEE",
      isPrimaryAdmin: false,
      status: "ACTIVE",
    },
  ]);

  // 4. Create Employee Profiles
  const [aarav, priya, kabir, meera, liam, sofia] =
    await EmployeeProfile.create([
      {
        orgId: apexOrg._id,
        userId: aaravUser._id,
        managerUserId: arjunUser._id,
        code: "APX-101",
        name: "Aarav Sharma",
        email: "aarav@apextech.in",
        roleTitle: "Senior Backend Engineer",
        department: "Engineering",
        avatarInitials: "AS",
        avatarColor: "bg-indigo-100 text-indigo-700",
        dailyTargetHours: 8,
        monthlyTargetHours: 176,
        isActive: true,
        salary: {
          taxRegime: "New Regime (FY 26-27)",
          earnings: [
            { id: "e1", name: "Basic Salary", amount: 75000 },
            { id: "e2", name: "House Rent Allowance (HRA)", amount: 30000 },
            { id: "e3", name: "Special Allowance", amount: 25000 },
            { id: "e4", name: "Internet & WFH Stipend", amount: 3500 },
          ],
          deductions: [
            {
              id: "d1",
              name: "EPF (Employee Share)",
              mode: "fixed",
              value: 1800,
            },
            { id: "d2", name: "Professional Tax", mode: "fixed", value: 200 },
            {
              id: "d3",
              name: "Income Tax (TDS)",
              mode: "percent",
              value: 12.5,
            },
          ],
        },
      },
      {
        orgId: apexOrg._id,
        userId: priyaUser._id,
        managerUserId: arjunUser._id,
        code: "APX-102",
        name: "Priya Kulkarni",
        email: "priya@apextech.in",
        roleTitle: "Product Designer",
        department: "Design",
        avatarInitials: "PK",
        avatarColor: "bg-rose-100 text-rose-700",
        dailyTargetHours: 8,
        monthlyTargetHours: 176,
        isActive: true,
        salary: {
          taxRegime: "New Regime (FY 26-27)",
          earnings: [
            { id: "e1", name: "Basic Salary", amount: 62000 },
            { id: "e2", name: "House Rent Allowance (HRA)", amount: 24800 },
            { id: "e3", name: "Design Tools Allowance", amount: 6000 },
            { id: "e4", name: "Special Allowance", amount: 17200 },
          ],
          deductions: [
            {
              id: "d1",
              name: "EPF (Employee Share)",
              mode: "fixed",
              value: 1800,
            },
            { id: "d2", name: "Professional Tax", mode: "fixed", value: 200 },
            { id: "d3", name: "Income Tax (TDS)", mode: "percent", value: 9.0 },
          ],
        },
      },
      {
        orgId: apexOrg._id,
        userId: kabirUser._id,
        code: "APX-103",
        name: "Kabir Verma",
        email: "kabir@apextech.in",
        roleTitle: "DevOps Lead",
        department: "Engineering",
        avatarInitials: "KV",
        avatarColor: "bg-emerald-100 text-emerald-700",
        dailyTargetHours: 8,
        monthlyTargetHours: 176,
        isActive: true,
        salary: {
          taxRegime: "Old Regime (80C + HRA)",
          earnings: [
            { id: "e1", name: "Basic Salary", amount: 85000 },
            { id: "e2", name: "House Rent Allowance (HRA)", amount: 34000 },
            { id: "e3", name: "On-Call Shift Allowance", amount: 12000 },
            { id: "e4", name: "Special Allowance", amount: 24000 },
          ],
          deductions: [
            {
              id: "d1",
              name: "EPF (Employee Share)",
              mode: "fixed",
              value: 1800,
            },
            { id: "d2", name: "Professional Tax", mode: "fixed", value: 200 },
            {
              id: "d3",
              name: "Income Tax (TDS)",
              mode: "percent",
              value: 15.0,
            },
          ],
        },
      },
      {
        orgId: apexOrg._id,
        userId: meeraUser._id,
        code: "APX-104",
        name: "Meera Iyer",
        email: "meera@apextech.in",
        roleTitle: "Growth & Ops Analyst",
        department: "Operations",
        avatarInitials: "MI",
        avatarColor: "bg-amber-100 text-amber-700",
        dailyTargetHours: 8,
        monthlyTargetHours: 176,
        isActive: true,
        salary: {
          taxRegime: "New Regime (FY 26-27)",
          earnings: [
            { id: "e1", name: "Basic Salary", amount: 48000 },
            { id: "e2", name: "House Rent Allowance (HRA)", amount: 19200 },
            { id: "e3", name: "Special Allowance", amount: 14800 },
          ],
          deductions: [
            {
              id: "d1",
              name: "EPF (Employee Share)",
              mode: "fixed",
              value: 1800,
            },
            { id: "d2", name: "Professional Tax", mode: "fixed", value: 200 },
            { id: "d3", name: "Income Tax (TDS)", mode: "percent", value: 5.5 },
          ],
        },
      },
      {
        orgId: veloceOrg._id,
        userId: liamUser._id,
        code: "VLC-201",
        name: "Liam Carter",
        email: "liam@velocecloud.io",
        roleTitle: "Staff Systems Engineer",
        department: "Engineering",
        avatarInitials: "LC",
        avatarColor: "bg-sky-100 text-sky-700",
        dailyTargetHours: 8,
        monthlyTargetHours: 168,
        isActive: true,
        salary: {
          taxRegime: "Federal Standard + TX",
          earnings: [
            { id: "e1", name: "Base Monthly Salary", amount: 11500 },
            { id: "e2", name: "Remote Office Stipend", amount: 400 },
            { id: "e3", name: "Performance Bonus", amount: 1100 },
          ],
          deductions: [
            {
              id: "d1",
              name: "Federal Income Tax",
              mode: "percent",
              value: 22,
            },
            {
              id: "d2",
              name: "Social Security & Medicare (FICA)",
              mode: "percent",
              value: 7.65,
            },
            {
              id: "d3",
              name: "401(k) Contribution",
              mode: "fixed",
              value: 650,
            },
            { id: "d4", name: "Health Insurance", mode: "fixed", value: 240 },
          ],
        },
      },
      {
        orgId: veloceOrg._id,
        userId: sofiaUser._id,
        code: "VLC-202",
        name: "Sofia Reyes",
        email: "sofia@velocecloud.io",
        roleTitle: "Customer Success Lead",
        department: "Operations",
        avatarInitials: "SR",
        avatarColor: "bg-purple-100 text-purple-700",
        dailyTargetHours: 8,
        monthlyTargetHours: 168,
        isActive: true,
        salary: {
          taxRegime: "Federal Standard + TX",
          earnings: [
            { id: "e1", name: "Base Monthly Salary", amount: 8200 },
            { id: "e2", name: "Remote Office Stipend", amount: 300 },
          ],
          deductions: [
            {
              id: "d1",
              name: "Federal Income Tax",
              mode: "percent",
              value: 18,
            },
            {
              id: "d2",
              name: "Social Security & Medicare (FICA)",
              mode: "percent",
              value: 7.65,
            },
            { id: "d3", name: "Health Insurance", mode: "fixed", value: 240 },
          ],
        },
      },
    ]);

  // 5. Seed Attendance Days (prior days in current month + today + flagged missing punch-out)
  const now = new Date();
  const apexTodayKey = getDateKeyInTimezone(apexOrg.timezone, now);
  const veloceTodayKey = getDateKeyInTimezone(veloceOrg.timezone, now);

  const dayMinus1 = new Date(now.getTime() - 1 * 86400000);
  const dayMinus2 = new Date(now.getTime() - 2 * 86400000);
  const dayMinus3 = new Date(now.getTime() - 3 * 86400000);

  const apexYestKey = getDateKeyInTimezone(apexOrg.timezone, dayMinus1);
  const apexMinus2Key = getDateKeyInTimezone(apexOrg.timezone, dayMinus2);
  const apexMinus3Key = getDateKeyInTimezone(apexOrg.timezone, dayMinus3);
  const veloceYestKey = getDateKeyInTimezone(veloceOrg.timezone, dayMinus1);

  // Ensure prior dates fall in same month or use safe earlier day key if day === 01
  function safePriorKey(todayKey: string, daysAgo: number, tz: string): string {
    const dayNum = Number(todayKey.slice(8, 10));
    if (dayNum > daysAgo) {
      const targetDay = String(dayNum - daysAgo).padStart(2, "0");
      return `${todayKey.slice(0, 8)}${targetDay}`;
    }
    return getDateKeyInTimezone(
      tz,
      new Date(now.getTime() - daysAgo * 86400000),
    );
  }

  const prev1 = safePriorKey(apexTodayKey, 1, apexOrg.timezone);
  const prev2 = safePriorKey(apexTodayKey, 2, apexOrg.timezone);
  const prev3 = safePriorKey(apexTodayKey, 3, apexOrg.timezone);
  const vPrev1 = safePriorKey(veloceTodayKey, 1, veloceOrg.timezone);

  function makeClosedDay(
    orgId: typeof apexOrg._id,
    employeeId: typeof aarav._id,
    dateKey: string,
    hoursWorked: number,
    breakMinutes: number,
  ) {
    const in1 = new Date(`${dateKey}T09:00:00Z`);
    const out1 = new Date(in1.getTime() + (hoursWorked / 2) * 3600 * 1000);
    const in2 = new Date(out1.getTime() + breakMinutes * 60 * 1000);
    const out2 = new Date(in2.getTime() + (hoursWorked / 2) * 3600 * 1000);

    const sessions = [
      {
        sessionId: uuidv4(),
        inAt: in1,
        outAt: out1,
        workedSec: 0,
        breakReason: "Lunch Break" as const,
        breakDurationSec: 0,
        source: "SELF" as const,
      },
      {
        sessionId: uuidv4(),
        inAt: in2,
        outAt: out2,
        workedSec: 0,
        breakReason: "End of Shift" as const,
        breakDurationSec: 0,
        source: "SELF" as const,
      },
    ];
    const totals = recomputeDayTotals(sessions);
    return {
      orgId,
      employeeId,
      dateKey,
      sessions,
      dayStatus: "CLOCKED_OUT" as const,
      totalWorkedSec: totals.totalWorkedSec,
      totalUnavailableSec: totals.totalUnavailableSec,
      missingPunchFlag: false,
    };
  }

  const apexLastMonth = getPreviousMonthKey(apexTodayKey.slice(0, 7));
  const veloceLastMonth = getPreviousMonthKey(veloceTodayKey.slice(0, 7));
  const apexWorkingDays = Math.max(1, getDaysInMonth(apexLastMonth) - 4);
  const veloceWorkingDays = Math.max(1, getDaysInMonth(veloceLastMonth) - 4);

  function buildLastMonthDocs(
    orgId: typeof apexOrg._id,
    employeeId: typeof aarav._id,
    monthKey: string,
    workedDayCount: number,
    hoursPattern: number[],
    excludedDateKeys: string[] = []
  ) {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const daysInMonth = getDaysInMonth(monthKey);
    const excluded = new Set(excludedDateKeys);

    // Prefer Monday-Saturday dates first, then Sundays if more working days are needed
    const weekdays: string[] = [];
    const sundays: string[] = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${monthKey}-${String(d).padStart(2, '0')}`;
      if (excluded.has(dateKey)) continue;
      const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
      if (dow === 0) sundays.push(dateKey);
      else weekdays.push(dateKey);
    }

    const chosenDates = [...weekdays, ...sundays].slice(
      0,
      Math.max(0, workedDayCount)
    );
    return chosenDates.map((dateKey, idx) => {
      const hours = hoursPattern[idx % hoursPattern.length];
      return makeClosedDay(orgId, employeeId, dateKey, hours, 35);
    });
  }

  const missingKey = prev1 === apexTodayKey ? apexYestKey : prev1;

  await AttendanceDay.insertMany([
    // Last full month seed data across all employees:
    // - Priya: Exact 100% Full Attendance (0h OT, 0h shortfall)
    // - Aarav: Overtime (~+14.8h)
    // - Kabir: Heavy Overtime (~+22.9h)
    // - Meera: Shortfall (~-27h, missed days & shorter shifts)
    ...buildLastMonthDocs(
      apexOrg._id,
      priya._id,
      apexLastMonth,
      apexWorkingDays,
      [8.0],
      [prev2, prev1, apexTodayKey]
    ),
    ...buildLastMonthDocs(
      apexOrg._id,
      aarav._id,
      apexLastMonth,
      apexWorkingDays,
      [8.5, 8.6, 8.4, 8.7],
      [prev3, prev2, prev1, apexTodayKey]
    ),
    ...buildLastMonthDocs(
      apexOrg._id,
      kabir._id,
      apexLastMonth,
      apexWorkingDays,
      [8.8, 9.0, 8.7, 8.9],
      [prev2, missingKey, apexTodayKey]
    ),
    ...buildLastMonthDocs(
      apexOrg._id,
      meera._id,
      apexLastMonth,
      Math.max(1, apexWorkingDays - 3),
      [7.8, 8.0, 7.6, 7.8],
      [prev2, prev1]
    ),
    // Veloce Cloud last full month:
    // - Liam: Overtime (~+12.5h)
    // - Sofia: Shortfall (~-19h)
    ...buildLastMonthDocs(
      veloceOrg._id,
      liam._id,
      veloceLastMonth,
      veloceWorkingDays,
      [8.5, 8.4, 8.6, 8.5],
      [vPrev1, veloceTodayKey]
    ),
    ...buildLastMonthDocs(
      veloceOrg._id,
      sofia._id,
      veloceLastMonth,
      Math.max(1, veloceWorkingDays - 2),
      [7.8, 8.0, 7.7, 7.9],
      [vPrev1, veloceTodayKey]
    ),
    // Aarav prior days + today (working)
    makeClosedDay(apexOrg._id, aarav._id, prev3, 8.2, 40),
    makeClosedDay(apexOrg._id, aarav._id, prev2, 7.6, 55),
    makeClosedDay(apexOrg._id, aarav._id, prev1, 8.4, 45),
    {
      orgId: apexOrg._id,
      employeeId: aarav._id,
      dateKey: apexTodayKey,
      sessions: [
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 6 * 3600 * 1000),
          outAt: new Date(now.getTime() - 2.6 * 3600 * 1000),
          workedSec: Math.round(3.4 * 3600),
          breakReason: "Lunch Break",
          breakDurationSec: Math.round(0.6 * 3600),
          source: "SELF",
        },
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 2 * 3600 * 1000),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: "SELF",
        },
      ],
      dayStatus: "WORKING",
      totalWorkedSec: Math.round(3.4 * 3600),
      totalUnavailableSec: Math.round(0.6 * 3600),
      missingPunchFlag: false,
    },
    // Priya prior days + today (on Lunch Break)
    makeClosedDay(apexOrg._id, priya._id, prev2, 8.1, 35),
    makeClosedDay(apexOrg._id, priya._id, prev1, 8.5, 30),
    {
      orgId: apexOrg._id,
      employeeId: priya._id,
      dateKey: apexTodayKey,
      sessions: [
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 4.2 * 3600 * 1000),
          outAt: new Date(now.getTime() - 20 * 60 * 1000),
          workedSec: Math.round(3.86 * 3600),
          breakReason: "Lunch Break",
          breakDurationSec: 0,
          source: "SELF",
        },
      ],
      dayStatus: "BREAK",
      totalWorkedSec: Math.round(3.86 * 3600),
      totalUnavailableSec: 0,
      missingPunchFlag: false,
    },
    // Meera prior days (today not clocked in yet — ready for Punch Desk test!)
    makeClosedDay(apexOrg._id, meera._id, prev2, 8.0, 40),
    makeClosedDay(apexOrg._id, meera._id, prev1, 7.9, 45),
    // Kabir prior day + today (working)
    makeClosedDay(apexOrg._id, kabir._id, prev2, 8.6, 30),
    {
      orgId: apexOrg._id,
      employeeId: kabir._id,
      dateKey: apexTodayKey,
      sessions: [
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 5 * 3600 * 1000),
          outAt: new Date(now.getTime() - 2.5 * 3600 * 1000),
          workedSec: Math.round(2.5 * 3600),
          breakReason: "Quick Break",
          breakDurationSec: 20 * 60,
          source: "SELF",
        },
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 2.16 * 3600 * 1000),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: "SELF",
        },
      ],
      dayStatus: "WORKING",
      totalWorkedSec: Math.round(2.5 * 3600),
      totalUnavailableSec: 20 * 60,
      missingPunchFlag: false,
    },
    // Veloce employees
    makeClosedDay(veloceOrg._id, liam._id, vPrev1, 8.3, 35),
    {
      orgId: veloceOrg._id,
      employeeId: liam._id,
      dateKey: veloceTodayKey,
      sessions: [
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 3 * 3600 * 1000),
          outAt: null,
          workedSec: 0,
          breakReason: null,
          breakDurationSec: 0,
          source: "SELF",
        },
      ],
      dayStatus: "WORKING",
      totalWorkedSec: 0,
      totalUnavailableSec: 0,
      missingPunchFlag: false,
    },
    makeClosedDay(veloceOrg._id, sofia._id, vPrev1, 8.1, 30),
    {
      orgId: veloceOrg._id,
      employeeId: sofia._id,
      dateKey: veloceTodayKey,
      sessions: [
        {
          sessionId: uuidv4(),
          inAt: new Date(now.getTime() - 3.2 * 3600 * 1000),
          outAt: new Date(now.getTime() - 15 * 60 * 1000),
          workedSec: Math.round(2.95 * 3600),
          breakReason: "Stepping Out",
          breakDurationSec: 0,
          source: "SELF",
        },
      ],
      dayStatus: "BREAK",
      totalWorkedSec: Math.round(2.95 * 3600),
      totalUnavailableSec: 0,
      missingPunchFlag: false,
    },
  ]);

  // Seed Kabir's prior-day flagged Missing Punch-Out
  void apexMinus2Key;
  void apexMinus3Key;
  void veloceYestKey;

  const missingDay = await AttendanceDay.create({
    orgId: apexOrg._id,
    employeeId: kabir._id,
    dateKey: missingKey,
    sessions: [
      {
        sessionId: uuidv4(),
        inAt: new Date(`${missingKey}T09:15:00+05:30`),
        outAt: null,
        workedSec: 0,
        breakReason: null,
        breakDurationSec: 0,
        source: "SELF",
      },
    ],
    dayStatus: "MISSING_PUNCH_OUT",
    totalWorkedSec: 0,
    totalUnavailableSec: 0,
    missingPunchFlag: true,
  });

  // Revenue entries for Aarav and Priya on prior days
  const revenueRow = (
    employeeId: typeof aarav._id,
    dateKey: string,
    amount: number,
    remark: string
  ) => ({
    orgId: apexOrg._id,
    employeeId,
    dateKey,
    amount,
    remark,
    createdByUserId: sneha._id,
    updatedByUserId: sneha._id,
    source: "MANUAL" as const,
  });
  await RevenueEntry.insertMany([
    revenueRow(aarav._id, prev1, 12500, "Enterprise renewal"),
    revenueRow(aarav._id, prev2, 8200.5, "Walk-in sale"),
    revenueRow(aarav._id, prev2, 1500, "Add-on licences"),
    revenueRow(priya._id, prev1, 9800, "Retail counter"),
    revenueRow(priya._id, prev2, 4300.75, "Referral deal"),
  ]);

  if (!options?.silent) {
    console.log("\n================================================");
    console.log("NexusHR Seed Complete!");
    console.log("================================================");
    console.log("Organizations:");
    console.log(`  1. Apex Tech Pvt Ltd (INR ₹) — ID: ${apexOrg._id}`);
    console.log(`  2. Veloce Cloud Inc (USD $) — ID: ${veloceOrg._id}`);
    console.log("\nDemo Credentials (all passwords: Password123!):");
    console.log("  Super Admin (Both Orgs) : rohan@apextech.in");
    console.log("  HR Admin (Apex Tech)    : sneha.hr@apextech.in");
    console.log("  Payroll Admin (Apex)    : vikram.pay@apextech.in");
    console.log("  Punch Desk (Apex Only)  : desk@apextech.in");
    console.log("  Manager (Apex Tech)     : manager@apextech.in");
    console.log("  Employee (Apex Tech)    : aarav@apextech.in");
    console.log("  Employee (Missing Out)  : kabir@apextech.in");
    console.log("  Employee (Not In Yet)   : meera@apextech.in");
    console.log("  Employee (Veloce Cloud) : liam@velocecloud.io");
    console.log("================================================\n");
  }

  return {
    apexOrgId: apexOrg._id.toString(),
    veloceOrgId: veloceOrg._id.toString(),
    employees: {
      aarav: aarav._id.toString(),
      priya: priya._id.toString(),
      kabir: kabir._id.toString(),
      meera: meera._id.toString(),
      liam: liam._id.toString(),
      sofia: sofia._id.toString(),
    },
    missingDayId: missingDay._id.toString(),
    managerUserId: arjunUser._id.toString(),
  };
}
