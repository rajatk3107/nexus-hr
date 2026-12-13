# Managers, Revenue, Day History, CSV Import, Punch Placement — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Manager role scoped to assigned employees, per-employee revenue entries, a day-by-day history view, CSV upload of past punches and revenue, and an org setting for where punch buttons appear.

**Architecture:** One client-safe permissions table (`src/lib/permissions.ts`) replaces scattered role checks in routes and UI. One server scope helper (`src/lib/auth/scope.ts`) decides which employees a member may see; every employee-bearing route goes through it. New features are Mongoose models + services in `src/lib/services` + App Router route handlers + React Query pages, following existing patterns.

**Tech Stack:** Next.js 16.4 App Router, React 19, TypeScript strict, Mongoose 9, Zod 4, TanStack Query 5, Tailwind 4, Vitest 5 + mongodb-memory-server, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-13-managers-revenue-day-history-import-design.md`

## Global Constraints

- Read the relevant guide in `node_modules/next/dist/docs/` before writing route handlers or pages (AGENTS.md: this Next.js differs from older versions). Route `params` are `Promise<...>` — follow existing routes.
- No new npm dependencies (CSV parser and calendar are in-house).
- Every route handler: `export const runtime = 'nodejs';`, wrap in `try { … } catch (e) { return handleApiError(e); }`, respond with `ok(data)`.
- Out-of-scope employee for a manager → **404** `NOT_FOUND` (never 403), and excluded from every list and total.
- PUNCH_OPERATOR never receives revenue, salary, KYC, or history data.
- New user-facing copy uses plain words: "Revenue", "Day history", "Upload history", "Download sample CSV", "Forgot to punch out", "Manager", "No manager".
- Dates are `YYYY-MM-DD` keys in the org timezone (`getDateKeyInTimezone`); wall-clock times convert with `zonedDateTimeToUtc`.
- Punch CSV columns: `employee_code,date,punch_in,punch_out,break_reason`. Revenue CSV columns: `employee_code,date,amount,remark`.
- CSV upload limits: ≤ 1,000,000 characters, ≤ 5,000 data rows.
- Revenue `amount` > 0, at most 2 decimal places; `remark` ≤ 500 chars.

## Review Focus

1. **Manager hitting a route by ID for someone else's employee** (payslip, KYC, correction by `dayId`, desk punch, revenue by `entryId`) — expect 404, not data. Tested in Task 3 and Task 5.
2. **Re-uploading the same revenue CSV** — expect every employee-day to be a conflict; "skip" saves nothing new. Tested in Task 9.
3. **CSV saved from Excel** (UTF-8 BOM, CRLF line endings, quoted remark containing a comma, trailing blank line) — expect it parses cleanly. Tested in Task 8.
4. **Day history for today with someone still punched in** — expect live worked time to count in their row and the total. Tested in Task 6.
5. **Manager membership disabled or role changed away from MANAGER** — expect immediate loss of access, and their employees showing "No active manager" for admins. Tested in Task 3.

---

### Task 1: Permissions table and MANAGER role

**Files:**
- Create: `src/lib/permissions.ts`
- Modify: `src/models/OrganizationMembership.ts` (type + enum), `src/lib/validators/organization.ts:32` (`addMemberSchema.role` adds `'MANAGER'`), `src/lib/auth/rbac.ts` (role arrays derive from permissions), `src/lib/kyc-roles.ts` (unchanged values; import nothing new), `src/components/ui/BadgesAndModal.tsx:41-51` (badge colour + label `Manager`), `src/hooks/useAuth.ts:63-75` (MANAGER → `/org/${orgId}/dashboard`)
- Test: `tests/unit/permissions.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const PERMISSIONS: {
    viewEmployees, punchOthers, correctAttendance, readRevenue, writeRevenue,
    uploadHistory, viewDayHistory, editProfile, editSalary, assignManager,
    downloadPayslip, exportAttendance, managePolicy, manageMembers, viewPayrollPage
  } // each: readonly OrgRole[]
  export type Permission = keyof typeof PERMISSIONS;
  export function can(role: OrgRole, permission: Permission): boolean;
  export function isScopedRole(role: OrgRole): boolean; // true only for MANAGER
  ```
  Client-safe: only `import type` from models (same as `kyc-roles.ts`).
- `rbac.ts` keeps exporting `ALL_ADMIN_ROLES`, `ATTENDANCE_ADMIN_ROLES`, `DESK_ROLES`, `EXPORT_ATTENDANCE_ROLES`, `PAYROLL_ROLES` as `[...PERMISSIONS.x]` so existing imports keep compiling.

- [ ] **Step 1: Write the failing test** `tests/unit/permissions.test.ts`, table-driven:
  ```ts
  const S='SUPER_ADMIN',H='HR_ADMIN',P='PAYROLL_ADMIN',M='MANAGER',O='PUNCH_OPERATOR',E='EMPLOYEE';
  const table: Record<Permission, OrgRole[]> = {
    viewEmployees:[S,H,P,M], punchOthers:[S,H,P,O,M], correctAttendance:[S,H,P,M],
    readRevenue:[S,H,P,M], writeRevenue:[S,H,P,M], uploadHistory:[S,H,P,M],
    viewDayHistory:[S,H,P,M], editProfile:[S,H], editSalary:[S,P,M],
    assignManager:[S,H], downloadPayslip:[S,P,M,E], exportAttendance:[S,H,P,M],
    managePolicy:[S], manageMembers:[S], viewPayrollPage:[S,H,P],
  };
  it.each(Object.entries(table))('%s', (perm, roles) => {
    for (const r of [S,H,P,M,O,E]) expect(can(r, perm)).toBe(roles.includes(r));
  });
  it('only MANAGER is scoped', () => { expect([S,H,P,M,O,E].filter(isScopedRole)).toEqual([M]); });
  it('punch operator can never read revenue or salary', () => {
    expect(can(O,'readRevenue')).toBe(false); expect(can(O,'editSalary')).toBe(false);
  });
  ```
- [ ] **Step 2:** Run `npx vitest run tests/unit/permissions.test.ts` → FAIL (module not found).
- [ ] **Step 3:** Implement `src/lib/permissions.ts` with exactly the table above; add `'MANAGER'` to `OrgRole` and the schema enum; update `rbac.ts` arrays, badge, default route.
- [ ] **Step 4:** Run `npx vitest run tests/unit/permissions.test.ts && npx tsc --noEmit` → PASS, no type errors.
- [ ] **Step 5:** Commit `feat: add MANAGER role and central permissions table`.

---

### Task 2: Manager assignment and scope helper

**Files:**
- Create: `src/lib/auth/scope.ts`, `src/lib/services/manager.service.ts`, `src/app/api/orgs/[orgId]/managers/route.ts`
- Modify: `src/models/EmployeeProfile.ts` (add `managerUserId: ObjectId|null`, default `null`, index `{ orgId: 1, managerUserId: 1 }`), `src/lib/validators/employee.ts` (`createEmployeeSchema` + `updateEmployeeSchema` gain `managerUserId: z.string().nullable().optional()`), `src/app/api/orgs/[orgId]/employees/route.ts` POST, `src/app/api/orgs/[orgId]/employees/[employeeId]/route.ts` PATCH, `src/scripts/seed-data.ts`
- Test: `tests/integration/manager-assignment.test.ts`

**Interfaces:**
- Consumes: `can`, `isScopedRole` (Task 1); `OrgAuthContext` from `rbac.ts`.
- Produces:
  ```ts
  // scope.ts
  export function employeeScopeFilter(ctx: OrgAuthContext): { orgId: Types.ObjectId; managerUserId?: Types.ObjectId };
  export async function scopedEmployeeIds(ctx: OrgAuthContext): Promise<Types.ObjectId[] | null>; // null = unrestricted
  export async function dayScopeFilter(ctx: OrgAuthContext): Promise<{ orgId: Types.ObjectId; employeeId?: { $in: Types.ObjectId[] } }>;
  export async function assertEmployeeInScope(ctx: OrgAuthContext, employeeId: string, opts?: { activeOnly?: boolean }): Promise<IEmployeeProfile>; // 400 INVALID_EMPLOYEE_ID / 404 NOT_FOUND
  // manager.service.ts
  export interface ManagerOption { userId: string; name: string; email: string }
  export async function listOrgManagers(orgId: string): Promise<ManagerOption[]>; // ACTIVE MANAGER memberships
  export async function assertAssignableManager(orgId: string, userId: string | null): Promise<void>; // 400 INVALID_MANAGER
  ```
- Seed produces: user **Arjun Rao** `manager@apextech.in`, ACTIVE `MANAGER` in Apex; `aarav` and `priya` get `managerUserId = arjun`. `SeedResult` gains `managerUserId: string`.
- `GET /api/orgs/[orgId]/managers` → `{ managers: ManagerOption[] }`, permission `assignManager`.

- [ ] **Step 1: Write failing tests** in `tests/integration/manager-assignment.test.ts` (use `setupTestDatabase`, `seedDatabase`, `loginAndGetCookies`, `authedRequest`, `orgParams` from `tests/integration/helpers.ts`):
  - `HR can assign a manager` — PATCH employee `kabir` with `{ managerUserId: seed.managerUserId }` as `sneha.hr@apextech.in` → 200; DB `managerUserId` equals it.
  - `assigning a non-manager is rejected` — PATCH with Rohan's userId → 400 `INVALID_MANAGER`.
  - `managers cannot assign` — PATCH as `manager@apextech.in` with `managerUserId` → field ignored or 403; DB unchanged.
  - `managers endpoint lists active managers` — GET as HR → `[{ name: 'Arjun Rao', email: 'manager@apextech.in' }]`; as manager → 403.
  - Unit-level: `employeeScopeFilter` for manager ctx includes `managerUserId`; for HR ctx it doesn't.
- [ ] **Step 2:** Run `npx vitest run tests/integration/manager-assignment.test.ts` → FAIL.
- [ ] **Step 3:** Implement model field, validators, scope helper, manager service, managers route, POST/PATCH handling (only `can(role,'assignManager')` may set `managerUserId`; `null` clears), seed changes.
- [ ] **Step 4:** Run that test file plus `npx vitest run tests/integration` → all PASS (existing tests still green with the new seed user).
- [ ] **Step 5:** Commit `feat: assign employees to managers`.

---

### Task 3: Scope every existing employee-bearing route

**Files:**
- Modify (each swaps `{ orgId }` employee/day queries for the scope helpers and its role list for `PERMISSIONS.*`):
  - `src/app/api/orgs/[orgId]/employees/route.ts` GET (`viewEmployees`; add `manager: { userId, name, active: boolean } | null` per row)
  - `src/app/api/orgs/[orgId]/employees/[employeeId]/route.ts` GET (`viewEmployees`, add `manager`) / PATCH (`viewEmployees`; profile fields need `editProfile`, salary needs `editSalary`)
  - `src/app/api/orgs/[orgId]/live-floor/route.ts` (`viewEmployees`; all three `AttendanceDay.find` use `dayScopeFilter`)
  - `src/app/api/orgs/[orgId]/attendance/route.ts` (`viewEmployees`)
  - `src/app/api/orgs/[orgId]/attendance/[dayId]/correct/route.ts` (`correctAttendance`; load day, then `assertEmployeeInScope(ctx, day.employeeId)`)
  - `src/app/api/orgs/[orgId]/exports/attendance.csv/route.ts` (`exportAttendance`)
  - `src/app/api/orgs/[orgId]/exports/payslip/[employeeId]/route.ts` (`downloadPayslip`; EMPLOYEE self-check unchanged)
  - `src/app/api/orgs/[orgId]/employees/[employeeId]/kyc/[docType]/route.ts` (scope check; roles unchanged — managers can't download)
  - `src/app/api/orgs/[orgId]/desk/roster/route.ts`, `desk/punch-in/route.ts`, `desk/punch-out/route.ts` (`punchOthers`; roster filtered by `employeeScopeFilter`; punch routes call `assertEmployeeInScope(ctx, id, { activeOnly: true })` before `performPunchIn/Out`)
- Test: `tests/integration/manager-scope.test.ts`

**Interfaces:**
- Consumes: Task 1 `PERMISSIONS`, Task 2 scope helpers and seed (`manager@apextech.in` owns `aarav`, `priya`; not `kabir`, `meera`).
- Produces: employee list/detail rows carry `manager: { userId: string; name: string; active: boolean } | null` (`active` = that user still holds an ACTIVE MANAGER membership).

- [ ] **Step 1: Write failing tests** — log in as `manager@apextech.in`:
  - employees GET returns exactly codes `['APX-101','APX-102']`.
  - live-floor counts and lists only Aarav and Priya; missing-punch list excludes other employees.
  - attendance GET, attendance CSV export rows only for APX-101/102.
  - `it.each` over by-ID routes with `kabir`: employee GET, employee PATCH (salary), payslip, KYC `aadhaar`, desk punch-in → each **404**.
  - correction PATCH on `seed.missingDayId` (Kabir's flagged day) → 404 for the manager; same PATCH as Payroll (`vikram.pay`) → 200.
  - manager PATCH salary for `aarav` → 200; PATCH `name` for `aarav` → name unchanged.
  - HR (`sneha.hr@apextech.in`) and Payroll (`vikram.pay@apextech.in`) desk punch-in for `kabir` → 200.
  - after setting the manager membership `status: 'DISABLED'`, manager employees GET → 403; HR employees GET shows Aarav with `manager.active === false`.
  - after changing the membership role to `EMPLOYEE`, manager calls to employees GET → 403.
- [ ] **Step 2:** Run `npx vitest run tests/integration/manager-scope.test.ts` → FAIL.
- [ ] **Step 3:** Apply the scope helpers and permissions to each route listed.
- [ ] **Step 4:** Run `npx vitest run tests/integration` → all PASS (existing `api.test.ts` / `security.test.ts` must stay green; update any assertion that encoded HR/Payroll's old desk 403).
- [ ] **Step 5:** Commit `feat: scope employee data to a manager's own people`.

---

### Task 4: Manager and admin UI wiring

**Files:**
- Modify: `src/components/layout/AppShell.tsx` (`getNavForRole`: MANAGER → Live Floor, Employees, Attendance, Punch Desk; HR/PAYROLL get a Punch Desk nav item; replace inline role checks with `can()`), `src/app/org/[orgId]/orgs/page.tsx` (role picker gains "Manager"; types use `OrgRole`), `src/components/modals/EmployeeSalaryModal.tsx` (Manager dropdown from `/managers`, shown when `can(role,'assignManager')`; salary editable when `can(role,'editSalary')`; profile fields when `can(role,'editProfile')`), `src/app/org/[orgId]/people/page.tsx` (Manager column + filter for admins; `can()` checks), `src/components/drawers/EmployeeOverviewDrawer.tsx:104-112,245` and `src/app/org/[orgId]/attendance/page.tsx:96` (`can()` checks)
- Test: `tests/ui/employee-salary-modal.test.tsx` (extend), `tests/ui/nav-for-role.test.ts` (new; export `getNavForRole` for testing)

**Interfaces:**
- Consumes: `can` (Task 1); `GET /managers` (Task 2); `manager` field (Task 3).

- [ ] **Step 1: Write failing tests:**
  - `getNavForRole('o','MANAGER','/org/o/dashboard').items.map(i=>i.id)` equals `['dashboard','people','attendance','desk']`; for `HR_ADMIN` includes `'desk'` and `'payroll'`; for `PUNCH_OPERATOR` equals `['desk']`.
  - Salary modal, `userRole='MANAGER'`, edit mode: salary inputs enabled, name input disabled, no "Manager" select.
  - Salary modal, `userRole='HR_ADMIN'`: "Manager" select lists "No manager" + "Arjun Rao" (mock `apiFetch`).
  - People page row whose `manager.active === false` shows "No active manager"; `manager: null` shows "No manager".
- [ ] **Step 2:** Run `npx vitest run tests/ui` → FAIL.
- [ ] **Step 3:** Implement the UI changes.
- [ ] **Step 4:** Run `npx vitest run tests/ui && npx tsc --noEmit && npm run lint` → PASS.
- [ ] **Step 5:** Commit `feat: manager navigation and assignment UI`.

---

### Task 5: Revenue entries — model, service, API

**Files:**
- Create: `src/models/RevenueEntry.ts` (export from `src/models/index.ts`), `src/lib/validators/revenue.ts` (export from validators index), `src/lib/services/revenue.service.ts`, `src/app/api/orgs/[orgId]/revenue/route.ts` (GET, POST), `src/app/api/orgs/[orgId]/revenue/[entryId]/route.ts` (PATCH, DELETE)
- Modify: `src/app/api/orgs/[orgId]/me/attendance/route.ts` (each daily log gains `revenue: number`; response gains `monthRevenue: number`), `src/scripts/seed-data.ts` (clear RevenueEntry; seed 2–3 entries for Aarav and Priya on prior days)
- Test: `tests/integration/revenue.test.ts`

**Interfaces:**
- Consumes: `can`, scope helpers.
- Produces:
  ```ts
  // model fields: orgId, employeeId, dateKey, amount, remark, createdByUserId, updatedByUserId, source: 'MANUAL'|'IMPORT', timestamps
  // indexes: { orgId:1, dateKey:1 }, { orgId:1, employeeId:1, dateKey:1 }
  export interface RevenueEntryDTO {
    id: string; employeeId: string; dateKey: string; amount: number; remark: string;
    source: 'MANUAL' | 'IMPORT'; createdBy: { userId: string; name: string }; updatedAt: string;
  }
  export const revenueCreateSchema; // { employeeId, dateKey, amount, remark? }
  export const revenueUpdateSchema; // partial of { dateKey, amount, remark }
  export async function listRevenue(ctx, q: { dateKey: string } | { employeeId: string; month: string }): Promise<RevenueEntryDTO[]>;
  export async function createRevenueEntry(ctx, input): Promise<RevenueEntryDTO>;
  export async function updateRevenueEntry(ctx, entryId: string, patch): Promise<RevenueEntryDTO>;
  export async function deleteRevenueEntry(ctx, entryId: string): Promise<void>;
  export async function sumRevenueByEmployee(orgId: string, dateKeyFilter: string | { $gte: string; $lte: string }, employeeIds: Types.ObjectId[] | null): Promise<Map<string, { total: number; count: number }>>;
  ```
- API: `GET ?date=YYYY-MM-DD` or `?employeeId=…&month=YYYY-MM` → `{ entries, total }` (`readRevenue`); POST/PATCH/DELETE need `writeRevenue`; entries by ID outside scope → 404.

- [ ] **Step 1: Write failing tests:**
  - HR creates `{ employeeId: kabir, dateKey: today, amount: 5000, remark: 'Walk-in' }` → 201/200 with DTO, `createdBy.name === 'Sneha Nair'`.
  - Three entries for one employee on one day are all listed by `?date=`, `total` is their sum.
  - Payroll (`vikram.pay`) can create → 200.
  - Manager creates for `aarav` → 200; for `kabir` → 404; PATCH/DELETE of Kabir's entry by ID → 404; `GET ?date=` lists no Kabir entries.
  - Punch operator GET → 403; employee (`aarav@apextech.in`) POST → 403.
  - Validation 400s: `amount: 0`, `amount: 10.005`, future `dateKey` (tomorrow in org tz), `remark` of 501 chars.
  - `me/attendance` for `aarav` returns `monthRevenue` equal to his seeded month total and a `revenue` value on the matching daily log.
- [ ] **Step 2:** Run `npx vitest run tests/integration/revenue.test.ts` → FAIL.
- [ ] **Step 3:** Implement model, validators, service, routes, `me/attendance` additions, seed.
- [ ] **Step 4:** Run `npx vitest run tests/integration` → PASS.
- [ ] **Step 5:** Commit `feat: revenue entries API`.

---

### Task 6: Day history — service and API

**Files:**
- Create: `src/lib/services/day-history.service.ts`, `src/app/api/orgs/[orgId]/day-history/route.ts`
- Test: `tests/integration/day-history.test.ts`

**Interfaces:**
- Consumes: scope helpers, `sumRevenueByEmployee` (Task 5), `calculateTotalWorkedSec` (`src/lib/domain/attendance.ts`).
- Produces:
  ```ts
  export type DayHistoryStatus = 'PRESENT' | 'WORKING' | 'ABSENT' | 'LEAVE' | 'MISSING_PUNCH_OUT';
  export interface DayHistoryRow {
    employeeId: string; code: string; name: string; department: string; avatarInitials: string; avatarColor: string;
    dayId: string | null; status: DayHistoryStatus; firstInAt: string | null; lastOutAt: string | null;
    workedSec: number; punchCount: number; revenueTotal: number; revenueCount: number;
    sessions: Array<{ sessionId: string; inAt: string; outAt: string | null; breakReason: string | null }>;
  }
  export interface DayHistory {
    dateKey: string;
    totals: { activeEmployees: number; present: number; workedSec: number; revenue: number };
    rows: DayHistoryRow[]; // active in-scope employees, sorted by code
  }
  export async function getDayHistory(ctx: OrgAuthContext, dateKey: string, now?: Date): Promise<DayHistory>;
  ```
- Status rules: no day / no sessions → `ABSENT` (or `LEAVE` if `dayStatus === 'LEAVE'`); `missingPunchFlag` → `MISSING_PUNCH_OUT`; open session → `WORKING`; otherwise `PRESENT`. `present` counts active rows with ≥ 1 session. `workedSec` per row uses `calculateTotalWorkedSec(sessions, now)` (live for open sessions). `totals.workedSec` and `totals.revenue` also include inactive in-scope employees' data for that date.
- API: `GET ?date=YYYY-MM-DD` (`viewDayHistory`) → `DayHistory`; missing/invalid date → 400 `INVALID_DATE`; future date → 400 `FUTURE_DATE`.

- [ ] **Step 1: Write failing tests** (insert fixed `AttendanceDay`/`RevenueEntry` docs for a past date `D`):
  - Aarav 2 sessions totalling 8h + 2 revenue entries (3000, 2000); Priya 1 session 4h; Kabir nothing → HR sees `present: 2`, `activeEmployees: 4`, `workedSec: 12*3600`, `revenue: 5000`; Kabir row `ABSENT`, `revenueTotal: 0`; Aarav `firstInAt`/`lastOutAt` match the session bounds, `revenueCount: 2`.
  - Manager on the same date → rows only APX-101/102, `activeEmployees: 2`, totals exclude Kabir/Meera data (give Meera 3h + 1000 revenue on `D` to prove it).
  - Today with Aarav punched in 2h ago (open session) → status `WORKING`, `workedSec ≈ 7200` (±5s, pass `now`).
  - Flagged missing day → `MISSING_PUNCH_OUT`.
  - Inactive employee with 1h + 500 on `D` → not in `rows`, included in `totals.workedSec` and `totals.revenue`.
  - Punch operator → 403; `?date=2026-13-40` → 400; tomorrow → 400 `FUTURE_DATE`.
- [ ] **Step 2:** Run `npx vitest run tests/integration/day-history.test.ts` → FAIL.
- [ ] **Step 3:** Implement service and route.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: day history API`.

---

### Task 7: Day history page and revenue UI

**Files:**
- Create: `src/app/org/[orgId]/history/page.tsx`, `src/components/revenue/RevenueEntryForm.tsx`, `src/components/revenue/RevenueList.tsx`, `src/components/ui/MonthCalendar.tsx`
- Modify: `src/components/layout/AppShell.tsx` (nav item `{ id: 'history', label: 'Day history', href: /org/${orgId}/history }` for roles with `viewDayHistory`, after Attendance; header meta for the page), `src/components/drawers/EmployeeOverviewDrawer.tsx` (Revenue section: month list via `GET /revenue?employeeId&month`, month total, "+ Add revenue", edit/delete when `can(role,'writeRevenue')`), `src/app/org/[orgId]/dashboard/page.tsx` (stat "Revenue today" when `can(role,'readRevenue')`, from `GET /revenue?date=today`), `src/app/org/[orgId]/me/logs/page.tsx` (Revenue column + month total, read-only)
- Test: `tests/ui/revenue-entry-form.test.tsx`, `tests/ui/month-calendar.test.tsx`

**Interfaces:**
- Consumes: `/revenue` (Task 5), `/day-history` (Task 6), correction flow (`MissingPunchModal`).
- Produces:
  ```ts
  export function RevenueEntryForm(props: { orgId: string; employeeId: string; defaultDateKey: string; todayKey: string; entry?: RevenueEntryDTO; onSaved: () => void; onCancel: () => void }): JSX.Element;
  export function RevenueList(props: { entries: RevenueEntryDTO[]; symbol: string; currency: string; canWrite: boolean; onEdit: (e: RevenueEntryDTO) => void; onDelete: (e: RevenueEntryDTO) => void }): JSX.Element;
  export function MonthCalendar(props: { value: string; maxDateKey: string; onChange: (dateKey: string) => void }): JSX.Element; // dates after maxDateKey disabled
  ```
- Page: `?date=` search param (default today); header line "Present X of Y · Hh Mm worked · ₹N revenue"; table columns Employee, First in, Last out, Hours, Punches, Revenue, Status; footer totals row; clicking a row expands sessions + that person's entries (from one `GET /revenue?date=` call, grouped by employee); writers get "+ Add revenue" per row and "Fix punch-out" for `MISSING_PUNCH_OUT`. Status labels: Present / Working now / Absent / On leave / Forgot to punch out.

- [ ] **Step 1: Write failing tests:**
  - `RevenueEntryForm`: submitting amount `0` shows an error and doesn't call `apiFetch`; a valid submit POSTs `{ employeeId, dateKey, amount: 5000, remark: 'Walk-in' }`; the date input's `max` equals `todayKey`.
  - `MonthCalendar`: a day after `maxDateKey` is disabled; clicking an enabled day calls `onChange('2026-12-10')`.
- [ ] **Step 2:** Run `npx vitest run tests/ui` → FAIL.
- [ ] **Step 3:** Implement components, page, drawer section, dashboard stat, my-logs column.
- [ ] **Step 4:** Run `npx vitest run tests/ui && npx tsc --noEmit && npm run lint` → PASS. Then `npm run dev`, log in as `manager@apextech.in`, open Day history: only Aarav and Priya appear; add a revenue entry and confirm the totals update.
- [ ] **Step 5:** Commit `feat: day history page and revenue UI`.

---

### Task 8: CSV parsing and row validation (pure)

**Files:**
- Create: `src/lib/imports/csv-parse.ts`, `src/lib/imports/history-rows.ts`, `src/lib/imports/samples.ts`
- Test: `tests/unit/csv-parse.test.ts`, `tests/unit/history-rows.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export function parseCsv(text: string): string[][]; // RFC 4180 quotes, "" escapes, CRLF/LF, strips UTF-8 BOM, drops fully blank lines
  export type ImportKind = 'punches' | 'revenue';
  export interface RowError { row: number; message: string } // row = file line number, header is row 1
  export interface PunchRow { row: number; employeeCode: string; dateKey: string; punchIn: string; punchOut: string; breakReason: Exclude<BreakReason, null> | null }
  export interface RevenueRow { row: number; employeeCode: string; dateKey: string; amount: number; remark: string }
  export function readPunchRows(table: string[][]): { rows: PunchRow[]; errors: RowError[]; headerError?: string };
  export function readRevenueRows(table: string[][]): { rows: RevenueRow[]; errors: RowError[]; headerError?: string };
  export function findOverlaps(rows: PunchRow[]): RowError[]; // within one employee-day
  export const SAMPLE_CSV: Record<ImportKind, string>; // exactly the two examples in the spec, header + 2 rows, '\n' line endings
  ```
- Header: required columns by name (case-insensitive, trimmed), any order, extra columns ignored; missing column → `headerError: 'Missing column: punch_out'`. Codes trimmed and upper-cased for matching. Times `H:MM` or `HH:MM` 24-hour, normalised to `HH:MM`.

- [ ] **Step 1: Write failing tests:**
  - `parseCsv('﻿a,b\r\n1,"x, y"\r\n\r\n')` → `[['a','b'],['1','x, y']]`; `'"he said ""hi"""'` → `[['he said "hi"']]`.
  - Punch rows: valid row → parsed; `punch_out` ≤ `punch_in` → error on that row "Punch out must be after punch in"; `25:00` → "Invalid time"; `2026-02-30` → "Invalid date"; `break_reason` `Coffee` → "Unknown break reason"; columns reordered + extra `notes` column → still parsed; missing `punch_out` column → `headerError`.
  - `findOverlaps`: 09:00–13:00 and 12:30–17:00 for the same code/date → error on the second row; same times for different dates → none.
  - Revenue rows: `amount` `abc`, `0`, `-5`, `10.005` → errors; `1,500` quoted as `"1500.50"` → 1500.5; remark > 500 chars → error.
  - `SAMPLE_CSV.punches` round-trips through `parseCsv` + `readPunchRows` with zero errors (same for revenue).
- [ ] **Step 2:** Run `npx vitest run tests/unit/csv-parse.test.ts tests/unit/history-rows.test.ts` → FAIL.
- [ ] **Step 3:** Implement the three modules.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: CSV parsing and row validation for history upload`.

---

### Task 9: Import service and API (preview + commit)

**Files:**
- Create: `src/models/ImportLog.ts` (export from index), `src/lib/services/import.service.ts`, `src/app/api/orgs/[orgId]/imports/[kind]/route.ts` (POST)
- Modify: `src/models/AttendanceDay.ts` (`PunchSource` adds `'IMPORT'` in type and enum), `src/scripts/seed-data.ts` (clear ImportLog)
- Test: `tests/integration/history-import.test.ts`

**Interfaces:**
- Consumes: Task 8 functions; scope helpers; `zonedDateTimeToUtc`, `recomputeDayTotals`, `getDateKeyInTimezone`.
- Produces:
  ```ts
  export type ConflictMode = 'skip' | 'replace';
  export interface ImportPreview {
    kind: ImportKind; totalRows: number;
    errors: RowError[];                 // includes "Unknown employee code", scope failures ("Unknown employee code" too — don't reveal), date rules
    heldBack: Array<{ employeeCode: string; dateKey: string }>; // employee-days with ≥1 bad row
    conflicts: Array<{ employeeCode: string; employeeName: string; dateKey: string }>;
    ready: { employeeDays: number; rows: number };              // valid, incl. conflicting ones
  }
  export interface ImportResult { preview: ImportPreview; savedEmployeeDays: number; savedRows: number; skippedEmployeeDays: number; replacedEmployeeDays: number }
  export async function previewImport(ctx: OrgAuthContext, kind: ImportKind, csv: string, now?: Date): Promise<ImportPreview>;
  export async function commitImport(ctx: OrgAuthContext, kind: ImportKind, csv: string, conflictMode: ConflictMode | undefined, now?: Date): Promise<ImportResult>;
  ```
- API: `POST /api/orgs/[orgId]/imports/punches|revenue` body `{ csv: string; mode: 'preview' | 'commit'; conflictMode?: 'skip' | 'replace' }` (`uploadHistory`). Unknown kind → 404. `csv.length > 1_000_000` → 413 `FILE_TOO_LARGE`; > 5,000 data rows → 400 `TOO_MANY_ROWS`; `headerError` → 400 `BAD_HEADER`. Commit with conflicts and no `conflictMode` → 400 `CONFLICT_CHOICE_REQUIRED`. Commit with nothing ready → 400 `NOTHING_TO_SAVE`.
- Rules: punches need `dateKey < today` (org tz) → else row error "Punch history must be before today"; revenue allows `dateKey ≤ today`. Conflict = employee-day already has ≥ 1 session (punches) / ≥ 1 revenue entry (revenue). Punch save per employee-day: sessions sorted by `inAt`, `source: 'IMPORT'`, `recordedByUserId: ctx.auth.userId`, blank `break_reason` → `'End of Shift'` for the last session and `'Quick Break'` for earlier ones, `breakDurationSec` of a non-last session = next `inAt` − its `outAt`; totals from `recomputeDayTotals`; `dayStatus: 'CLOCKED_OUT'`, `missingPunchFlag: false`. Replace on punches overwrites `sessions` on the existing day doc (keeps `_id`, correction logs untouched). Replace on revenue deletes that employee-day's entries, then inserts with `source: 'IMPORT'`. Writes via `bulkWrite`/`insertMany`. One `ImportLog` per commit: `orgId, userId, kind, totalRows, savedRows, savedEmployeeDays, errorRows, conflictCount, conflictMode, createdAt`.

- [ ] **Step 1: Write failing tests:**
  - Preview of a 4-row punch CSV for Kabir on two past days with no existing data → `conflicts: []`, `ready: { employeeDays: 2, rows: 4 }`, nothing written.
  - Commit → two `AttendanceDay` docs with `source: 'IMPORT'` sessions, `totalWorkedSec` matching the file (Asia/Kolkata times stored as correct UTC instants), one `ImportLog`.
  - Upload again → preview `conflicts.length === 2`; commit without `conflictMode` → 400 `CONFLICT_CHOICE_REQUIRED`; `skip` → `savedRows: 0`, docs unchanged; file edited (different times) + `replace` → sessions equal the new file, same `_id`.
  - Mixed file: one employee-day with a bad row and a good row → both held back (`heldBack` has it, `ready` excludes it); a separate clean day still saves.
  - Punch row dated today → row error; revenue row dated today → accepted.
  - **Revenue re-upload:** commit a 3-row revenue file, re-upload the identical file → every employee-day conflicts; `skip` → revenue totals unchanged (no doubling); `replace` → totals equal the file (not double).
  - Manager uploads rows for `APX-101` and `APX-103` → APX-103 rows error "Unknown employee code", APX-101 saves.
  - Codes ` apx-101 ` match APX-101. Inactive employee code is accepted.
  - Punch operator → 403; `kind=salary` → 404; 5,001 rows → 400 `TOO_MANY_ROWS`.
- [ ] **Step 2:** Run `npx vitest run tests/integration/history-import.test.ts` → FAIL.
- [ ] **Step 3:** Implement model, service, route, `PunchSource` value.
- [ ] **Step 4:** Run `npx vitest run tests/integration` → PASS.
- [ ] **Step 5:** Commit `feat: CSV import for punch and revenue history`.

---

### Task 10: Upload history dialog

**Files:**
- Create: `src/components/modals/UploadHistoryModal.tsx`
- Modify: `src/app/org/[orgId]/history/page.tsx` and `src/app/org/[orgId]/attendance/page.tsx` (button "Upload history" when `can(role,'uploadHistory')`; on success invalidate `day-history`, `attendance`, `revenue` queries)
- Test: `tests/ui/upload-history-modal.test.tsx`

**Interfaces:**
- Consumes: `POST /imports/[kind]` (Task 9), `SAMPLE_CSV` (Task 8).
- Produces: `export function UploadHistoryModal(props: { open: boolean; onClose: () => void; orgId: string; onImported: () => void }): JSX.Element`.
- Flow: choose **Punches** or **Revenue** → "Download sample CSV" (Blob download of `SAMPLE_CSV[kind]`, filename `sample-punches.csv` / `sample-revenue.csv`) + file input (`accept=".csv,text/csv"`, read with `file.text()`) → preview: "N rows ready to save", errors listed as "Row 7: Invalid time", held-back days listed → if conflicts: one question, exact copy **"{n} employee-days already have punches. What should happen to all of them?"** (revenue: "already have revenue") with two radio options **"Skip all {n} — keep what's already saved"** and **"Replace all {n} with the file"**, no default → **Save** disabled until chosen (or when nothing is ready) → success toast "Saved {rows} rows for {days} employee-days".

- [ ] **Step 1: Write failing tests** (mock `apiFetch`):
  - Preview with 3 conflicts renders the question exactly once with `3`; Save is disabled; choosing "Replace all 3" enables Save; clicking Save calls `apiFetch` with body `{ csv, mode: 'commit', conflictMode: 'replace' }`.
  - Preview with 0 conflicts shows no question and Save is enabled.
  - Clicking "Download sample CSV" with Revenue selected creates a Blob whose text equals `SAMPLE_CSV.revenue`.
  - Errors render as "Row 7: Invalid time".
- [ ] **Step 2:** Run `npx vitest run tests/ui/upload-history-modal.test.tsx` → FAIL.
- [ ] **Step 3:** Implement modal and buttons.
- [ ] **Step 4:** Run `npx vitest run tests/ui && npx tsc --noEmit && npm run lint` → PASS. Manual: `npm run dev`, upload the downloaded sample after editing codes to `APX-101`, confirm Day history shows it.
- [ ] **Step 5:** Commit `feat: upload history dialog with sample CSVs`.

---

### Task 11: Punch-button placement setting

**Files:**
- Create: `src/components/drawers/DeskPunchPanel.tsx`
- Modify: `src/models/Organization.ts` (`punchButtonPlacement: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE'`, default `'BESIDE_NAME'`), `src/lib/validators/organization.ts` (`updateOrgPolicySchema` adds the enum, optional), `src/app/api/orgs/[orgId]/policy/route.ts` (save + return it), org serializers in `src/app/api/auth/me/route.ts:57-78`, `src/app/api/auth/login/route.ts:76-95`, `src/app/api/orgs/route.ts:50-62,155`, `src/hooks/useAuth.ts` (`OrgSummary.punchButtonPlacement?`), `src/app/api/orgs/[orgId]/desk/roster/route.ts` (each item gains `todaySessions: Array<{ inAt: string; outAt: string | null; breakReason: string | null }>`), `src/app/org/[orgId]/desk/page.tsx:340-395` (mode switch), `src/app/org/[orgId]/orgs/page.tsx` ("Punch buttons" setting card, SUPER_ADMIN only, two radios: "Beside each name" / "Only inside the employee"), `src/components/drawers/EmployeeOverviewDrawer.tsx` (Punch in / Punch out button when `can(role,'punchOthers')`, both modes, using desk punch endpoints + `PunchOutReasonModal`)
- Test: `tests/ui/desk-punch-placement.test.tsx`, plus a case in `tests/integration/manager-scope.test.ts` (policy PATCH by SUPER_ADMIN persists `INSIDE_EMPLOYEE`; by HR → 403)

**Interfaces:**
- Produces: `export function DeskPunchPanel(props: { employee: DeskRosterItem | null; onClose: () => void; onPunchIn: (e: DeskRosterItem) => void; onPunchOut: (e: DeskRosterItem) => void; pending: boolean }): JSX.Element` — shows name, code, department, status, today's punches, and one Punch in or Punch out button; nothing else. Export `DeskRosterItem` from the desk page module or move it to `src/components/drawers/DeskPunchPanel.tsx` and import it in the page.

- [ ] **Step 1: Write failing tests:**
  - Desk roster rendered with `punchButtonPlacement: 'BESIDE_NAME'` → each row has a "Punch In"/"Punch Out" button (today's behaviour).
  - With `'INSIDE_EMPLOYEE'` → no punch buttons in rows; clicking "Aarav Sharma" opens the panel with a "Punch in" button; clicking it calls the punch-in mutation for Aarav.
  - Panel never renders salary or revenue text (assert no "₹" and no "Revenue" within it).
  - Integration: policy PATCH cases above; `GET /api/auth/me` includes `punchButtonPlacement`.
- [ ] **Step 2:** Run `npx vitest run tests/ui/desk-punch-placement.test.tsx tests/integration/manager-scope.test.ts` → FAIL.
- [ ] **Step 3:** Implement model, validator, policy route, serializers, roster sessions, desk modes, panel, settings card, drawer punch button.
- [ ] **Step 4:** Run `npx vitest run && npx tsc --noEmit && npm run lint && npm run build` → all PASS.
- [ ] **Step 5:** Commit `feat: setting for where punch buttons appear`.

---

### Task 12: Final verification and docs

**Files:**
- Modify: `README.md` (roles table gains Manager with `manager@apextech.in`; features list gains Revenue, Day history, Upload history; punch-button setting)

- [ ] **Step 1:** Run `npx vitest run` → all PASS; `npx tsc --noEmit` → no errors; `npm run lint` → clean; `npm run build` → succeeds.
- [ ] **Step 2:** `npm run seed && npm run dev`; walk through as each seeded role: Owner (all features, setting toggle), HR (assign Kabir to Arjun, punch from desk), Payroll (add revenue), Manager (only Aarav + Priya everywhere, edit Aarav's salary, upload), Front Desk (no revenue anywhere, panel mode works), Employee (sees own revenue, can't add).
- [ ] **Step 3:** Update README; commit `docs: document manager role, revenue, day history, uploads`.
