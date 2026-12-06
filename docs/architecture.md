# Architecture and Phase 1 decisions

## Scope

Current roles are Admin and Coach. The application manages players administratively, but players and parents do not sign in. The relational model uses internal player records that can later be associated with accounts without changing enrollment and payment history.

## Components

```mermaid
flowchart LR
  A[React client] -->|HTTP / JSON, cookie JWT| B[Express REST API]
  B --> C[MySQL 8 / Prisma]
  B --> D[Reminder scheduler]
  D --> E[In-app notifications]
  B --> F[Audit log]
```

The client and server are workspaces in one repository. The server owns authorization, validation, and authoritative financial calculations. The client uses protected routes for user experience, but those checks do not replace API authorization.

## Entity relationships

```mermaid
erDiagram
  USER ||--o| COACH : profile
  SPORT ||--o{ BATCH : groups
  BATCH ||--o{ BATCH_COACH : assigned
  COACH ||--o{ BATCH_COACH : assigned
  BATCH ||--o{ BATCH_PLAYER : enrolls
  PLAYER ||--o{ BATCH_PLAYER : joins
  PLAYER ||--o{ ENROLLMENT : purchases
  PACKAGE ||--o{ ENROLLMENT : defines
  ENROLLMENT ||--o{ PLAYER_PAYMENT : billed
  BATCH ||--o{ SESSION : schedules
  COACH ||--o{ SESSION : leads
  SESSION ||--o{ SESSION_ATTENDANCE : records
  PLAYER ||--o{ SESSION_ATTENDANCE : attends
  COACH ||--o{ COACH_ATTENDANCE : records
  COACH ||--o{ LEAVE_REQUEST : requests
  COACH ||--o{ COMPENSATION_RATE : earns
  COACH ||--o{ PAYROLL : receives
  PAYROLL ||--o{ PAYROLL_ITEM : contains
  PAYROLL ||--o{ COACH_PAYMENT : paid_by
  ENROLLMENT ||--o{ RENEWAL_REMINDER : reminds
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ AUDIT_LOG : acts
```

Money uses fixed-precision decimal columns. Renewal creates a new enrollment, preserving prior terms; package validity and payment status are separate. Payments and reversals are append-only records. Sessions preserve scheduled and actual timing; coach attendance and session attendance are distinct.

## Roles

**Admin:** academy-wide player, package, enrollment, payment, coach, batch, session, attendance review, leave decision, payroll approval/payment, report, setting, and audit access.

**Coach:** own profile, assigned batches/players/sessions, own attendance, leave requests, notifications, and own earnings/statements. Coaches cannot access another coach's private records or approve their own payroll. Every restriction is enforced in server middleware/services.

## Business decisions awaiting policy

These are intentionally not encoded as assumptions:

1. Monthly-pay treatment of leave, late arrivals, absences, and extra hours; permitted additions and deductions.
2. Which completed session and attendance conditions qualify for session pay; handling substitutions, disputes, and corrected records.
3. Coach check-in rules, lateness threshold, and whether location/device checks apply.
4. Renewal start-date default (day after expiry, purchase date, or manually selected date).
5. Renewal reminder milestones and enabled channels. Initial delivery is in-app only.
6. Refund/reversal authorization and whether additional approval is required.

Until configured, payroll previews should flag unresolved policy inputs for Admin review and must not invent deductions or attendance rules.

## Delivery roadmap

1. Foundation: schema, local database setup, migrations, environment handling, and docs.
2. Authentication and UI shell: login, role enforcement, protected layouts, design system.
3. Players, packages, enrollments, payments, renewal follow-up/reminders.
4. Coaches, batches, scheduling, attendance, leave, and session changes.
5. Independent payroll calculators, previews, approvals, statements, and payment history.
6. API-backed dashboards, notification delivery, reports/exports, and quality checks.
7. Production configuration, deployment, backups/recovery, and complete operating guide.

