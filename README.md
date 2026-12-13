# NexusHR — Multi-Organization HRMS & Attendance Platform

A production-grade, full-stack **Next.js 16 (App Router) + TypeScript + MongoDB (Mongoose)** HR management system with multi-organization support, role-based access control, real-time attendance tracking, custom salary/tax structures, and PDF/CSV exports.

## Features

- **Multi-Organization** — Users can belong to multiple orgs with different roles
- **6-Role RBAC** — Super Admin, HR Admin, Payroll Admin, Manager, Employee, Punch Operator
- **Manager Role** — A Manager sees and works with only the employees assigned to them
- **Real-Time Attendance** — Multi-punch daily sessions with live timers
- **Revenue Entries** — Record revenue per employee per day; a day can have many entries, each with a remark
- **Day History** — Pick a date to see who was present, hours worked and revenue per person, plus totals
- **Upload History** — Import past punches and revenue from CSV. Download a sample CSV, preview the rows, and pick one choice (skip all or replace all) for any conflicts. Punch rows must be dated before today
- **Punch-Button Setting** — Choose whether punch buttons sit beside each employee's name or only inside the employee's page. Super Admin changes it in Orgs & Admins
- **Custom Salary Builder** — Arbitrary earnings, fixed/percent deductions, tax regimes
- **PDF Payslips & CSV Exports** — Pure-JS generation (no Chromium needed)
- **Responsive UI** — Desktop, Tablet (768px), Mobile (393px) with zero overflow
- **Serverless-Ready** — Designed for Vercel + MongoDB Atlas deployment

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript (strict mode) |
| Database | MongoDB Atlas via Mongoose |
| Validation | Zod (shared frontend/backend) |
| Auth | bcryptjs + jose (JWT HttpOnly cookies) |
| Styling | Tailwind CSS + shadcn/ui + Lucide React |
| Data Fetching | TanStack Query (React Query) |
| PDF | pdf-lib (pure JS) |
| Testing | Vitest + Playwright |

## Quick Start

### Prerequisites
- Node.js >= 18
- MongoDB (local or Atlas)

### Setup

```bash
# 1. Clone and install
git clone <repo-url> nexushr
cd nexushr
npm install

# 2. Configure environment
cp .env.example .env.local
# Edit .env.local with your MongoDB URI and JWT secrets

# 3. Seed demo data
npm run seed

# 4. Start development server
npm run dev
```

### Demo Credentials (after seeding)

All passwords: `Password123!`

| Email | Role | Org(s) |
|-------|------|--------|
| rohan@apextech.in | SUPER_ADMIN | Apex Tech + Veloce Cloud |
| sneha.hr@apextech.in | HR_ADMIN | Apex Tech |
| vikram.pay@apextech.in | PAYROLL_ADMIN | Apex Tech |
| manager@apextech.in | MANAGER (Arjun Rao; manages Aarav and Priya) | Apex Tech |
| aarav@apextech.in | EMPLOYEE | Apex Tech |
| desk@apextech.in | PUNCH_OPERATOR | Apex Tech |
| liam@velocecloud.io | EMPLOYEE | Veloce Cloud |

### Who Can Do What

| Action | Super Admin | HR Admin | Payroll Admin | Manager | Punch Operator | Employee |
|--------|:-:|:-:|:-:|:-:|:-:|:-:|
| View employees | Yes | Yes | Yes | Own people only | No | No |
| Punch for others | Yes | Yes | Yes | Own people only | Yes | No |
| Correct attendance | Yes | Yes | Yes | Own people only | No | No |
| View / add revenue | Yes | Yes | Yes | Own people only | No | No |
| Day history | Yes | Yes | Yes | Own people only | No | No |
| Upload history (CSV) | Yes | Yes | Yes | Own people only | No | No |
| Edit salary | Yes | No | Yes | Own people only | No | No |
| Assign managers | Yes | Yes | No | No | No | No |

Employees can see their own data, including their own revenue, but cannot add revenue.

### Commands

```bash
npm run dev          # Start dev server
npm run build        # Production build
npm run start        # Start production server
npm run seed         # Seed demo data (idempotent)
npm run lint         # ESLint
npm run test         # Vitest (unit + integration)
npm run test:e2e     # Playwright E2E tests
```

## Deployment (Vercel + MongoDB Atlas)

### MongoDB Atlas Setup
1. Create a free M0 cluster at [cloud.mongodb.com](https://cloud.mongodb.com)
2. Create a database user with read/write access
3. Add `0.0.0.0/0` to the IP Access List (required for Vercel serverless)
4. Copy the connection string

### Vercel Deployment
1. Import the repository on [vercel.com](https://vercel.com)
2. Set environment variables in Vercel Project Settings:
   - `MONGODB_URI` — your Atlas connection string
   - `JWT_ACCESS_SECRET` — `openssl rand -base64 48`
   - `JWT_REFRESH_SECRET` — `openssl rand -base64 48`
   - `NEXT_PUBLIC_APP_URL` — your Vercel domain (e.g., `https://nexushr.vercel.app`)
3. Deploy — all API routes use `runtime = 'nodejs'` for MongoDB/crypto compatibility

### Vercel Auto-Deployment & CI
- **Auto-Deploy:** Once the repository is imported on [vercel.com](https://vercel.com), Vercel automatically builds and deploys every push to `master` natively (no GitHub secrets required).
- **CI Checks:** `.github/workflows/ci.yml` runs `npm run lint`, `npx tsc --noEmit`, and `npm run test` on pushes and pull requests to `master`.

## Project Structure

```
src/
├── app/                    # Next.js App Router pages & API routes
│   ├── api/                # REST API route handlers
│   │   ├── auth/           # register, login, refresh, logout, me
│   │   └── orgs/[orgId]/   # Org-scoped endpoints
│   ├── (auth)/             # Login & Register pages
│   └── org/[orgId]/        # Protected app pages
├── components/             # React components
│   ├── ui/                 # shadcn/ui primitives
│   └── ...                 # Feature components
├── lib/
│   ├── db.ts               # MongoDB singleton connection
│   ├── auth/               # JWT, cookies, RBAC middleware
│   ├── domain/             # Pure business logic (attendance, salary)
│   └── validators/         # Shared Zod schemas
├── models/                 # Mongoose schemas & models
└── scripts/                # Seed script
```

## License

Private — All rights reserved.
