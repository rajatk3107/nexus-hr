# Managers, Revenue, Day History, CSV Import, Punch-Button Placement — Design

Date: 2026-12-13
Status: Reviewed 2026-12-13 — approved with changes

## Why

NexusHR tracks attendance and payroll for multiple organizations. Org owners
want three things it can't do today:

1. **Know what happened on a given day** — who came, how long each person
   worked, and how much revenue each person brought in, individually and in
   total.
2. **Record revenue per employee** — it doesn't exist anywhere in the app.
3. **Delegate day-to-day entry to managers** who look after a group of
   employees, without exposing the whole organization to them.

They also need to bring in past punch and revenue records from spreadsheets,
and some orgs want punch buttons out of the roster list so nobody punches the
wrong person by mis-tapping a row.

A separate, later project will simplify the whole UI and rename things in
plain language (mockup agreed in brainstorming: Today / Calendar / Employees /
Salaries / Punch In / Out / Settings). **This project does not do that
redesign**, but every new screen and label added here should already use plain
words ("Revenue", "Day history", "Upload history", "Forgot to punch out"),
so it doesn't need rework later.

## Goals

- New **Manager** role, scoped to the employees assigned to them.
- **Revenue entries**: many per employee per day, each with amount + remark.
- **Day history**: pick a date → present count, per-person hours and revenue,
  combined totals, drill into a person's punches and revenue entries.
- **CSV upload** for punch history and for revenue, each with a downloadable
  sample CSV, a preview, and a single skip-or-replace decision for conflicts.
- **Org setting** for where punch buttons appear: beside each name (today's
  behaviour) or only after opening an employee.

## Non-goals

- The overall UI simplification / renaming of existing screens (later project).
- Revenue affecting salary, commission, or payroll in any way.
- Revenue CSV export, revenue charts, or targets.
- Multiple managers per employee.
- Managers editing KYC documents or org-wide policy (overtime rules, punch-button setting).

## Anti-goals (would make this a failure even if it "works")

- A manager seeing, via any screen, API, export, or total, **any** data about an
  employee not assigned to them.
- A Punch Operator ever seeing revenue (or salary, as today).
- An upload silently overwriting existing punches or revenue without the
  uploader having chosen "replace".
- Re-uploading the same revenue file silently doubling revenue.

## Roles after this change

| Role (code) | Who | Sees | Can do |
|---|---|---|---|
| SUPER_ADMIN | Org owner | Everything | Everything, incl. assigning managers, the punch-button setting |
| HR_ADMIN | HR | Everything except policy | Employees, punch anyone in/out, attendance corrections, revenue, uploads, assigning managers |
| PAYROLL_ADMIN | Accounts | Everything (KYC masked, as today) | Salary/payroll as today; punch anyone in/out; attendance corrections; add/edit/delete revenue; uploads |
| **MANAGER (new)** | Team lead | **Only assigned employees**: live status, hours, punch logs, revenue, salary, payslips, KYC masked | Punch in/out, fix forgotten punch-outs, add/edit/delete revenue, **edit salary structure**, CSV uploads — all limited to assigned employees |
| PUNCH_OPERATOR | Front desk | Roster of everyone: name, code, department, live status | Punch anyone in/out. **No revenue, salary, KYC, history** (unchanged) |
| EMPLOYEE | Staff | Own punches, hours, salary, **own revenue (read-only)** | Punch self in/out. **Cannot** add/edit revenue |

Decisions from the conversation: Punch Operator stays distinct; managers see
"everything" about their own people; employees must not add revenue.

Confirmed in review: managers can view **and edit** salary for their own
people and download their payslips; managers see KYC numbers masked and can't
download/upload ID docs (same as Payroll Admin today); Payroll Admin can add
revenue; HR Admin and Payroll Admin can punch others in/out.

Designer's calls: one manager per employee; employees see their own revenue
read-only; Super Admin and HR Admin assign managers; Payroll Admin also gets
attendance corrections and uploads, so every role that can punch others can
also fix and upload punches.

## Approaches considered (for manager scoping)

- **A. `managerUserId` on EmployeeProfile + one central scoping helper used by
  every route that returns or mutates employee data; managers reuse the
  existing admin screens, filtered.** — **Chosen.** Fewest new screens, one
  place decides visibility. Risk: forgetting a route leaks data — mitigated by
  integration tests that hit every employee-bearing route as a manager with a
  non-assigned employee.
- **B. Separate manager-only pages and APIs.** Isolated from existing routes
  but duplicates most screens and drifts; bad fit before the simplification
  project.
- **C. Separate manager↔employee assignment collection (many-to-many).** Only
  worthwhile for multiple managers per employee, which we ruled out.

## Design

### 1. Manager role and scoping

**Data**
- Add `'MANAGER'` to `OrgRole` (model enum, validators, `RoleBadge`, members
  page role picker).
- Add `managerUserId: ObjectId | null` to `EmployeeProfile`, index
  `{ orgId: 1, managerUserId: 1 }`. It references a `User` who has an ACTIVE
  `MANAGER` membership in the same org (validated on write).
- A manager is a normal member (created from Orgs & Admins by the Super
  Admin like other roles). They may or may not also have their own
  EmployeeProfile (the existing Admin / My Portal toggle keeps working).

**Central scoping helper** (new, in `src/lib/auth/`)
- `employeeScopeFilter(ctx): { orgId } | { orgId, managerUserId }` — returns
  the Mongo filter for employees this member may see.
- `assertEmployeeInScope(ctx, employeeId)` — throws 404 (not 403, to avoid
  confirming existence) when the employee is outside scope.
- Every route that lists, reads, or mutates employee-linked data uses one of
  these. That is at least: employees (list/detail/update), live-floor,
  attendance (month), attendance correction, exports (attendance CSV,
  payslip), desk roster / punch-in / punch-out, KYC read, and all new routes
  below. Totals (dashboard counts, payroll gross, day-history totals) must be
  computed over the scoped set only.
- Role lists in `rbac.ts` gain MANAGER where managers are allowed (view
  routes, desk punch, correction, revenue, upload, salary edit for scoped
  employees); MANAGER is excluded from policy, members, payroll policy
  (overtime rules), KYC upload/delete. `DESK_ROLES` and
  `ATTENDANCE_ADMIN_ROLES` widen to SUPER_ADMIN, HR_ADMIN, PAYROLL_ADMIN,
  PUNCH_OPERATOR (desk only), MANAGER (scoped).

**Assigning**
- On the employee edit form (and employee create): a "Manager" dropdown
  listing ACTIVE managers in the org, plus "No manager". Editable by
  SUPER_ADMIN and HR_ADMIN only.
- Employees list gets a "Manager" column/filter for admins.
- If a manager's membership is disabled or their role changes away from
  MANAGER, their employees keep `managerUserId` but the manager loses access
  (scoping is checked against the live membership). Admins see these
  employees as "No active manager".

**Manager navigation**: Live Floor, Employees, Attendance, Day history, Punch
Desk — all filtered. No Salary & Tax page (it holds org-wide overtime policy),
no Orgs & Admins. Salary is viewed and edited inside the employee panel,
via the existing salary modal.

**HR / Payroll admins** get a "Punch Desk" entry in their navigation (today
only Super Admin has the "Open Punch Desk" link).

### 2. Revenue entries

**Data** — new `RevenueEntry` collection:
`orgId, employeeId, dateKey ('YYYY-MM-DD', org timezone), amount (Number,
> 0, max 2 decimals, org currency), remark (string, optional, ≤ 500 chars),
createdByUserId, updatedByUserId, source ('MANUAL' | 'IMPORT'), timestamps`.
Indexes: `{ orgId, dateKey }`, `{ orgId, employeeId, dateKey }`.
Hard delete is fine; an `updatedByUserId` + timestamps is enough audit for v1.

**API** (`/api/orgs/[orgId]/revenue`)
- `GET ?date=YYYY-MM-DD` or `?employeeId=&month=YYYY-MM` — scoped.
- `POST` create, `PATCH /[entryId]`, `DELETE /[entryId]`.
- Write and read roles: SUPER_ADMIN, HR_ADMIN, PAYROLL_ADMIN, MANAGER
  (scoped). EMPLOYEE reads only their own via the existing `me` area.
  PUNCH_OPERATOR: no access.
- Future dates rejected. Any past date allowed.

**UI**
- Employee panel (drawer): new **Revenue** section — month list of entries
  (date, amount, remark, added by), month total, "+ Add revenue",
  edit/delete per entry for writers.
- Day history (below): "+ Add revenue" per person for that date.
- Live Floor: a "Revenue today" stat (scoped) for roles that can read revenue.
- Employee "My Hours & Logs": per-day revenue column + month total,
  read-only.
- Add/edit form: date (defaults to today), amount, remark.

### 3. Day history

New page **Day history** (`/org/[orgId]/history`) in the admin nav for
SUPER_ADMIN, HR_ADMIN, PAYROLL_ADMIN, MANAGER.

- Date picker / month calendar; defaults to today; future dates disabled.
- Header line: **present X of Y** · **total hours worked** · **total revenue**.
  - Y = active employees in scope. Present = had ≥ 1 punch session that day.
  - Hours = sum of `totalWorkedSec`. For today, open sessions count live.
- Table, one row per in-scope active employee: name, first in, last out,
  hours worked, number of punches, revenue (sum + entry count), status
  (Present / Absent / Forgot to punch out / On leave).
- Footer row with totals.
- Clicking a row expands that person's punches for the day (in/out, break
  reason) and revenue entries with remarks; writers can add/edit revenue and
  fix a forgotten punch-out from here (reusing the existing correction flow).
- API: `GET /api/orgs/[orgId]/day-history?date=YYYY-MM-DD` returning rows +
  totals, scoped.

### 4. CSV upload (punches and revenue)

Button **Upload history** on the Day history page (and Attendance page) for
SUPER_ADMIN, HR_ADMIN, PAYROLL_ADMIN, MANAGER (scoped). A dialog with two choices: **Punches** or
**Revenue**. Each has **Download sample CSV**.

**Formats** (times in the org's timezone, 24-hour):

Punches — one row per punch session; several rows per person per day allowed:
```
employee_code,date,punch_in,punch_out,break_reason
EMP001,2026-12-10,09:02,13:00,Lunch Break
EMP001,2026-12-10,13:45,18:10,End of Shift
```
`break_reason` optional; must be one of the existing reasons when given.

Revenue — one row per entry:
```
employee_code,date,time,amount,remark
EMP001,2026-12-10,11:30,5000,Walk-in customer
EMP001,2026-12-10,16:45,4500,Repeat order
```
`time` (24-hour HH:MM, org timezone) and `remark` are optional columns. Each
revenue entry may carry an optional time of day (added 2026-12-13 at the
user's request); entries are listed by date, then time.

**Flow**
1. Upload file → server parses and validates (dry run, nothing saved) and
   returns a **preview**: rows OK, rows with errors (row number + reason),
   and **conflicts**.
2. If there are conflicts, the dialog asks **once**: *"N employee-days already
   have punches (or revenue). Skip all of them, or replace all of them?"* The
   choice applies to every conflict in the file.
3. Confirm → server re-validates and saves in one operation.

**Conflict** = an employee-day in the file that already has data of that type
in the app. Rows are grouped by (employee, date):
- **Skip**: that employee-day's rows from the file are ignored; existing data
  kept.
- **Replace**: existing punches (or all existing revenue entries) for that
  employee-day are removed and replaced by the file's rows.
Same rule for revenue — this is what prevents a re-uploaded file from doubling
revenue.

**Validation errors** (row rejected): unknown employee code; employee outside
the uploader's scope (managers); bad date/time format; future date or today
(punches only — see below); punch_out not after punch_in; sessions
overlapping within the same employee-day; amount ≤ 0 or non-numeric; unknown
break reason.

Designer's calls:
- Punch uploads are for **history**: date must be **before today**, and every
  row needs both punch_in and punch_out. This avoids an import clobbering a
  live open session. Revenue uploads may include today.
- A session crossing midnight is not supported in import (punch_out must be on
  the same date).
- Rows with errors are listed and never saved; the uploader may still save the
  valid rows, or fix the file and upload again. If an employee-day has *any*
  invalid row, the whole employee-day is held back (so a day isn't saved half
  right).
- Limits: CSV only, ≤ 1 MB, ≤ 5,000 rows.
- Imported punch sessions get `source: 'IMPORT'` (new `PunchSource` value)
  with `recordedByUserId`; days are recomputed with the existing
  `recomputeDayTotals`. A single import audit record (who, when, type, counts,
  conflict choice) is stored.
- Header row required; column order free; extra columns ignored; codes
  matched case-insensitively and trimmed.

### 5. Punch-button placement setting

- New `Organization.punchButtonPlacement: 'BESIDE_NAME' | 'INSIDE_EMPLOYEE'`,
  default `'BESIDE_NAME'` (today's behaviour). Editable by SUPER_ADMIN in the
  existing policy/settings area.
- **BESIDE_NAME**: Punch Desk unchanged.
- **INSIDE_EMPLOYEE**: Punch Desk rows show name, status, and timers only.
  Tapping a row opens a small panel for that person — name, status, today's
  punches, and the Punch in / Punch out button. For PUNCH_OPERATOR this panel
  contains nothing beyond what the roster already shows (no revenue/salary).
- For roles that open the full employee panel (SUPER_ADMIN, HR_ADMIN,
  PAYROLL_ADMIN, MANAGER), the employee panel also shows the Punch in / Punch
  out button in both modes.
- The server doesn't enforce placement (it's a UI choice); punch permissions
  stay as they are plus MANAGER scope.

## Testing

- Integration (existing `tests/integration` with mongodb-memory-server): for
  each employee-bearing route, a MANAGER request for a non-assigned employee
  returns 404 / is excluded from lists and totals; PUNCH_OPERATOR gets 403 on
  revenue and day-history; EMPLOYEE gets 403 on revenue writes.
- Unit: CSV parsing/validation, conflict grouping, skip vs replace outcomes,
  day-history aggregation (present, totals, live open session).
- UI tests for the upload dialog's single conflict question and the punch
  placement modes.

## Smaller calls settled during review (designer's calls)

- A manager's own EmployeeProfile is not in their scope unless it is assigned
  to them; they use My Portal for themselves.
- Imports may target inactive employees (it's history); the day-history table
  lists only active employees but totals include any data recorded that day.
- Revenue can be recorded for a day the employee was absent.
- "Absent" in day history simply means no punches that day; there is no
  per-employee schedule of off days to consult.
- On "replace", the employee-day's `missingPunchFlag` and status are
  recomputed from the new sessions; past correction logs are kept as history.

## Left to the builder

- Exact component structure, query keys, and file placement following existing
  patterns (`lib/services`, `lib/validators`, route handlers, React Query).
- Calendar widget implementation (no new dependency required; a simple month
  grid is fine).
- CSV parsing implementation (small in-house parser handling quotes is fine;
  no new dependency needed).
- Seed data: add a manager and some revenue entries to `seed-data.ts`.
- Read `node_modules/next/dist/docs/` before writing route handlers/pages
  (per AGENTS.md: this Next.js version differs from older conventions).

## Build order

1. Manager role + scoping helper + route updates + tests.
2. Revenue entries (model, API, drawer section, employee read-only view).
3. Day history page.
4. CSV upload (punches, revenue).
5. Punch-button placement setting.
