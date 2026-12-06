# Sports Academy Operations Management System

A modular monolith for academy administrators and coaches. The current release has no student or parent sign-in.

## Stack and architecture

- `client/`: React + Vite single-page application, with distinct protected Admin and Coach layouts.
- `server/`: Express REST API, organized by business module.
- MySQL 8+: relational storage managed with Prisma migrations. Prisma provides schema-driven migrations and parameterized database operations.
- Authentication: bcrypt password hashes and short-lived JWTs delivered in HTTP-only, secure-in-production cookies. The API is the authorization boundary; client route guards are for navigation only.
- Reminder jobs and notification delivery live in the server process. In-app notifications are the first delivery channel; external providers remain optional.

Both payroll paths are separate business calculations: monthly salary and per-session pay. Unconfigured attendance, deduction, and compensation rules must not be inferred by code.

## Phase 1 setup

Prerequisites: Node.js with npm, and a running local MySQL 8+ server.

1. Create a local database and account with privileges limited to that database. Example in MySQL:

   ```sql
   CREATE DATABASE sports_academy CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER 'academy_user'@'localhost' IDENTIFIED BY 'choose-a-local-password';
   GRANT ALL PRIVILEGES ON sports_academy.* TO 'academy_user'@'localhost';
   ```

2. Copy `.env.example` to `.env`, update `DATABASE_URL` with the local credentials, and replace both secret placeholders with independent random values. Never commit `.env`.
3. Install dependencies with `npm install` from the repository root.
4. Generate Prisma Client with `npm run db:generate`.
5. Apply the development schema with `npm run db:migrate -- --name init` from the repository root. This creates a migration and applies it to the configured database.
6. To create the first staff login, set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` (at least 12 characters) in `.env`, then run `npm run db:seed`. You can also set `COACH_EMAIL`, `COACH_PASSWORD`, and `COACH_NAME` to create a Coach login. The seed script hashes passwords with bcrypt and does not print them.
7. Start the full app with `npm run dev`. The Vite client calls the API on port `4000` using the same host as the page; set `VITE_API_URL` only if your API runs elsewhere. Configure `CLIENT_ORIGIN` and `PORT` if you change the local ports.

Do not run migrations until the `.env` points to the intended local database. No credentials are included in this repository.

## Staff authentication

### Current stage: frontend-only (local demo auth)

Database and API auth are deferred for a later stage. Until then, the client uses **local demo auth** (session stored in `sessionStorage`).

1. From the repository root: `npm run dev:client`
2. Open `http://localhost:5173/login`
3. Sign in with one of these local-only accounts:

| Role  | Email                     | Password         |
|-------|---------------------------|------------------|
| Admin | `admin@rxcricket.local`   | `AdminDemo123!`  |
| Coach | `coach@rxcricket.local`   | `CoachDemo123!`  |

These credentials exist only in the frontend for UI development. They are not production accounts.

To switch to the real Express/JWT API later, set `VITE_AUTH_MODE=api` in a client env file and run the server with a configured database.

### Future stage: API authentication

When the database stage begins, `/login` will authenticate against the Express API. Passwords will be verified against bcrypt hashes in MySQL; successful login will set a short-lived JWT in an HTTP-only, same-site cookie. The API derives the role from the stored account and protects Admin and Coach routes separately. Login attempts are rate-limited. Initial Admin/Coach accounts will be provisioned through the local seed script above.

The dashboard layouts are role-specific. Until database-backed feature modules are implemented, operational counts are explicitly marked as preview data and module pages explain their setup status.

## Initial schema

See `docs/architecture.md` for entity relationships, permission boundaries, decisions still needing academy policy, and the phased delivery plan. The Prisma schema is in `server/prisma/schema.prisma`.

## Security and operations

- Keep secrets in environment variables; never expose them through Vite variables.
- Use HTTPS in production so authentication cookies can be `Secure` and `SameSite` configured appropriately.
- Back up MySQL regularly and test restore procedures before relying on them. A practical baseline is encrypted, off-host daily backups with retention and periodic restore checks.
- Seed scripts must create only development data and must not embed production credentials.
