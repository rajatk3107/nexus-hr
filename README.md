# NexusHR — Multi-Organization HRMS & Attendance Platform

A production-grade, full-stack **Next.js 16 (App Router) + TypeScript + MongoDB (Mongoose)** HR management system with multi-organization support, role-based access control, real-time attendance tracking, custom salary/tax structures, and PDF/CSV exports.

## Features

- **Multi-Organization** — Users can belong to multiple orgs with different roles
- **5-Role RBAC** — Super Admin, HR Admin, Payroll Admin, Employee, Punch Operator
- **Real-Time Attendance** — Multi-punch daily sessions with live timers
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
| aarav@apextech.in | EMPLOYEE | Apex Tech |
| desk@apextech.in | PUNCH_OPERATOR | Apex Tech |
| liam@velocecloud.io | EMPLOYEE | Veloce Cloud |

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

### Auto-Deployment on Push to `master` (GitHub Actions)
A workflow is configured in `.github/workflows/deploy-vercel.yml` that runs `lint`, `tsc --noEmit`, and `npm run test` before building and deploying to Vercel production on every push to `master`.

Add these 3 secrets under **GitHub Repository → Settings → Secrets and variables → Actions**:
1. `VERCEL_TOKEN` — Create at [vercel.com/account/tokens](https://vercel.com/account/tokens)
2. `VERCEL_ORG_ID` — Run `npx vercel link` locally and copy `orgId` from `.vercel/project.json`
3. `VERCEL_PROJECT_ID` — Copy `projectId` from `.vercel/project.json`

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
