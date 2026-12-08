# RX Cricket Academy – Sports Academy Operations Management System

A role-based academy management platform for administrators and coaches. The system centralizes coaching operations, session management, attendance, fees, notifications, leave requests and coach payroll.

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, Tailwind CSS |
| Backend | Node.js, Express 5 |
| Database | MySQL 8, Prisma ORM 6 |
| Authentication | JWT, HTTP-only cookies, bcrypt |
| UI | React Router, Lucide Icons |

## Architecture

The application uses a modular monolith architecture:

- `client/` – React frontend with separate Admin and Coach workspaces.
- `server/` – Express REST API organized into feature modules.
- `server/prisma/` – Prisma schema, migrations, seed and demo-data import scripts.
- `server/data/` – Legacy JSON-backed academy data store.

**Data persistence:** The existing academy operations include a legacy JSON store, while the newer leave and payroll modules use Prisma with MySQL. The application is transitioning toward centralized database-backed persistence.

## Core Modules

### Admin
- Academy dashboard and operational overview.
- Coach and session management.
- Attendance and leave-request review.
- Substitute coach identification and assignment.
- Payroll calculation, review and payment tracking.
- Fee management, notifications and activity records.

### Coach
- Coach dashboard and personal schedule.
- Attendance records.
- Leave requests and request status.
- Notifications and profile management.
- Earnings and payroll history.

### Leave and Substitute Management
- Coaches can submit leave requests with dates and reasons.
- Administrators can approve or reject requests.
- Affected sessions can be identified for substitute allocation.
- Substitute suggestions consider leave availability, scheduling conflicts and coach workload.
- Assigned substitutes receive notifications.

### Payroll
- Supports monthly salary and per-session compensation.
- Per-session earnings account for sessions conducted by the assigned coach or substitute.
- Payroll records support adjustments, approval and paid status tracking.
- Coaches can view their earnings history.

## Prerequisites

- Node.js and npm
- MySQL 8+
- Git

## Local Setup

### 1. Clone the repository

```bash
git clone https://github.com/anushkashanaya/Cricket-Academy-Operations-Management-System.git
cd Cricket-Academy-Operations-Management-System
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` in the project root.

Configure the database connection and required secrets:

```env
DATABASE_URL="mysql://username:password@localhost:3306/sports_academy"
JWT_SECRET="your-random-secret-at-least-32-characters"
COOKIE_SECRET="your-cookie-secret"
CLIENT_ORIGIN="http://localhost:5173"
PORT=4000
```

Use URL encoding for special characters in database credentials. Never commit `.env` or expose secrets through frontend environment variables.

### 4. Create the database

Create the database in MySQL:

```sql
CREATE DATABASE sports_academy
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;
```

### 5. Generate Prisma Client and apply migrations

Run these commands from the repository root:

```bash
npm run db:generate
npm run db:migrate
```

Ensure `DATABASE_URL` points to the intended database before applying migrations.

### 6. Create staff accounts

Configure the following variables in `.env`:

```env
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="your-secure-password"
```

Optional coach account:

```env
COACH_EMAIL="coach@example.com"
COACH_PASSWORD="your-secure-password"
COACH_NAME="Academy Coach"
```

Passwords must contain at least 12 characters.

Run:

```bash
npm run db:seed
```

The seed script provisions staff accounts; it does not import the entire academy demo dataset.

### 7. Optional: Import existing demo data

To import the existing JSON academy records into MySQL:

```bash
npm run db:import-json
```

Set `DEMO_IMPORT_PASSWORD` in `.env` before importing if you want to specify the password assigned to imported demo accounts.

This is intended for local development/demo data, not production data.

### 8. Start the application

```bash
npm run dev
```

Default local addresses:

- Frontend: `http://localhost:5173`
- Backend: `http://localhost:4000`
- API health check: `http://localhost:4000/api/health`

The application uses separate Admin and Coach workspaces. Staff accounts are provisioned by the administrator.

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start frontend and backend |
| `npm run dev:client` | Start frontend only |
| `npm run dev:server` | Start backend only |
| `npm run db:generate` | Generate Prisma Client |
| `npm run db:migrate` | Apply development migrations |
| `npm run db:seed` | Create configured staff accounts |
| `npm run db:import-json` | Import legacy JSON demo data into MySQL |

## Security

- Passwords are hashed using bcrypt.
- Authentication uses JWTs delivered through HTTP-only cookies.
- Admin and Coach access is role-based.
- API authorization is enforced on the server.
- Environment secrets and database credentials must remain private.
- Use HTTPS and secure cookie settings in production.
- Back up the database regularly.

## Repository

**GitHub:** https://github.com/anushkashanaya/Cricket-Academy-Operations-Management-System

