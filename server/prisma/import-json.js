import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: process.env.ENV_FILE ?? fileURLToPath(new URL('../../.env', import.meta.url)) });

const prisma = new PrismaClient();
const jsonPath = fileURLToPath(new URL('../data/academy_store.json', import.meta.url));

function parseDateTime(dateStr, timeStr) {
  if (!dateStr) return null;
  if (!timeStr) {
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const combined = new Date(`${dateStr}T${timeStr.length === 5 ? `${timeStr}:00` : timeStr}`);
  return Number.isNaN(combined.getTime()) ? null : combined;
}

function mapSessionStatus(status) {
  const s = String(status ?? '').toUpperCase();
  if (s === 'COMPLETED') return 'COMPLETED';
  if (s === 'CANCELLED') return 'CANCELLED';
  if (s === 'RESCHEDULED') return 'RESCHEDULED';
  if (s === 'MISSED') return 'MISSED';
  return 'SCHEDULED';
}

function mapPaymentMethod(method) {
  const m = String(method ?? '').toUpperCase().replace(/\s+/g, '_');
  if (['CASH', 'UPI', 'BANK_TRANSFER', 'CARD'].includes(m)) return m;
  return 'OTHER';
}

async function main() {
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`JSON file not found at ${jsonPath}`);
  }

  const raw = fs.readFileSync(jsonPath, 'utf8');
  const data = JSON.parse(raw);

  const defaultPassword = process.env.DEMO_IMPORT_PASSWORD ?? 'DemoImport123!';
  const defaultHash = await bcrypt.hash(defaultPassword, 10);

  const summary = {
    users: 0,
    coaches: 0,
    batches: 0,
    sessions: 0,
    coachAttendance: 0,
    players: 0,
    packages: 0,
    enrollments: 0,
    payments: 0,
    notifications: 0,
    auditLogs: 0,
  };

  // 1. Users
  for (const u of data.users ?? []) {
    const email = String(u.email).trim().toLowerCase();
    const role = u.role === 'ADMIN' ? 'ADMIN' : 'COACH';
    await prisma.user.upsert({
      where: { email },
      update: { role, status: 'ACTIVE' },
      create: {
        id: u.id,
        email,
        passwordHash: defaultHash,
        role,
        status: 'ACTIVE',
      },
    });
    summary.users += 1;
  }

  // 2. Default Sport
  const sport = await prisma.sport.upsert({
    where: { name: 'Cricket' },
    update: {},
    create: { name: 'Cricket' },
  });

  // 3. Coaches & Batches
  const batchByName = new Map();
  for (const c of data.coaches ?? []) {
    const userExists = c.userId
      ? await prisma.user.findUnique({ where: { id: c.userId }, select: { id: true } })
      : null;

    await prisma.coach.upsert({
      where: { id: c.id },
      update: {
        firstName: c.firstName ?? c.name?.split(' ')[0] ?? 'Coach',
        lastName: c.lastName ?? c.name?.split(' ').slice(1).join(' ') ?? '',
        phone: c.phone ?? null,
        status: 'ACTIVE',
      },
      create: {
        id: c.id,
        userId: userExists ? c.userId : null,
        firstName: c.firstName ?? c.name?.split(' ')[0] ?? 'Coach',
        lastName: c.lastName ?? c.name?.split(' ').slice(1).join(' ') ?? '',
        phone: c.phone ?? null,
        status: 'ACTIVE',
      },
    });
    summary.coaches += 1;

    for (const batchName of c.batches ?? []) {
      let batch = batchByName.get(batchName);
      if (!batch) {
        batch = await prisma.batch.upsert({
          where: { sportId_name: { sportId: sport.id, name: batchName } },
          update: { status: 'ACTIVE' },
          create: { name: batchName, sportId: sport.id, status: 'ACTIVE' },
        });
        batchByName.set(batchName, batch);
        summary.batches += 1;
      }
      await prisma.batchCoach.upsert({
        where: { batchId_coachId: { batchId: batch.id, coachId: c.id } },
        update: {},
        create: { batchId: batch.id, coachId: c.id },
      });
    }
  }

  // 4. Sessions
  for (const s of data.sessions ?? []) {
    const batchName = s.batchName || 'General · Cricket';
    let batch = batchByName.get(batchName);
    if (!batch) {
      batch = await prisma.batch.upsert({
        where: { sportId_name: { sportId: sport.id, name: batchName } },
        update: {},
        create: { name: batchName, sportId: sport.id, status: 'ACTIVE' },
      });
      batchByName.set(batchName, batch);
      summary.batches += 1;
    }

    const scheduledStart = parseDateTime(s.date, s.startTime) ?? new Date();
    const scheduledEnd = parseDateTime(s.date, s.endTime) ?? new Date(scheduledStart.getTime() + 60 * 60 * 1000);

    const coachExists = s.coachId
      ? await prisma.coach.findUnique({ where: { id: s.coachId }, select: { id: true } })
      : null;

    await prisma.session.upsert({
      where: { id: s.id },
      update: {
        batchId: batch.id,
        coachId: coachExists ? s.coachId : null,
        scheduledStart,
        scheduledEnd,
        status: mapSessionStatus(s.status),
      },
      create: {
        id: s.id,
        batchId: batch.id,
        coachId: coachExists ? s.coachId : null,
        scheduledStart,
        scheduledEnd,
        status: mapSessionStatus(s.status),
      },
    });
    summary.sessions += 1;
  }

  // 5. Coach Attendance
  for (const a of data.attendance ?? []) {
    const coachExists = a.coachId
      ? await prisma.coach.findUnique({ where: { id: a.coachId }, select: { id: true } })
      : null;
    if (!coachExists) continue;

    const checkInAt = a.checkInAt ? new Date(a.checkInAt) : parseDateTime(a.date);
    const checkOutAt = a.checkOutAt ? new Date(a.checkOutAt) : null;

    await prisma.coachAttendance.upsert({
      where: { id: a.id },
      update: { checkInAt, checkOutAt, note: a.note ?? null },
      create: {
        id: a.id,
        coachId: a.coachId,
        checkInAt,
        checkOutAt,
        note: a.note ?? null,
      },
    });
    summary.coachAttendance += 1;
  }

  // 6. Fees -> Players, Packages, Enrollments, PlayerPayments
  for (const f of data.fees ?? []) {
    const parts = String(f.playerName ?? 'Player').trim().split(/\s+/);
    const firstName = parts[0] ?? 'Player';
    const lastName = parts.slice(1).join(' ') || '-';

    let player = await prisma.player.findFirst({
      where: { firstName, lastName, phone: f.phone ?? null },
    });
    if (!player) {
      player = await prisma.player.create({
        data: {
          firstName,
          lastName,
          guardianName: f.guardianName ?? null,
          phone: f.phone ?? null,
          status: 'ACTIVE',
        },
      });
      summary.players += 1;
    }

    const pkgName = f.package || 'Standard Package';
    const pkg = await prisma.package.upsert({
      where: { name: pkgName },
      update: {},
      create: {
        name: pkgName,
        durationDays: 90,
        listPrice: Number(f.billedAmount ?? 0),
        status: 'ACTIVE',
      },
    });
    summary.packages += 1;

    const enrollmentId = `enr-${f.id}`;
    const startsAt = new Date();
    const expiresAt = f.dueDate ? new Date(f.dueDate) : new Date(Date.now() + 90 * 86400000);
    await prisma.enrollment.upsert({
      where: { id: enrollmentId },
      update: {},
      create: {
        id: enrollmentId,
        playerId: player.id,
        packageId: pkg.id,
        startsAt,
        expiresAt: Number.isNaN(expiresAt.getTime()) ? new Date(Date.now() + 90 * 86400000) : expiresAt,
        listPrice: Number(f.billedAmount ?? 0),
        discountAmount: 0,
        billedAmount: Number(f.billedAmount ?? 0),
        status: 'ACTIVE',
      },
    });
    summary.enrollments += 1;

    for (let i = 0; i < (f.payments ?? []).length; i += 1) {
      const p = f.payments[i];
      const idempotencyKey = `json-pay-${p.id ?? `${f.id}-${i}`}`;
      await prisma.playerPayment.upsert({
        where: { idempotencyKey },
        update: {},
        create: {
          enrollmentId,
          amount: Number(p.amount ?? 0),
          method: mapPaymentMethod(p.method),
          reference: p.reference ?? null,
          idempotencyKey,
          paidAt: p.paidAt ? new Date(p.paidAt) : new Date(),
        },
      });
      summary.payments += 1;
    }
  }

  // 7. Notifications
  for (const n of data.notifications ?? []) {
    if (!n.userId) continue;
    const userExists = await prisma.user.findUnique({ where: { id: n.userId }, select: { id: true } });
    if (!userExists) continue;

    await prisma.notification.upsert({
      where: { id: n.id },
      update: {},
      create: {
        id: n.id,
        userId: n.userId,
        title: String(n.title ?? 'Notification').slice(0, 200),
        body: String(n.body ?? '').slice(0, 1000),
        readAt: n.readAt ? new Date(n.readAt) : null,
        createdAt: n.createdAt ? new Date(n.createdAt) : new Date(),
      },
    });
    summary.notifications += 1;
  }

  // 8. Activity Logs -> AuditLog
  for (const log of data.activityLogs ?? []) {
    const actorExists = log.actorId
      ? await prisma.user.findUnique({ where: { id: log.actorId }, select: { id: true } })
      : null;

    await prisma.auditLog.upsert({
      where: { id: log.id },
      update: {},
      create: {
        id: log.id,
        actorId: actorExists ? log.actorId : null,
        action: String(log.action ?? 'EVENT').slice(0, 120),
        entityType: String(log.entityType ?? log.category ?? 'System').slice(0, 100),
        entityId: log.entityId ? String(log.entityId).slice(0, 30) : null,
        details: {
          description: log.description ?? null,
          actorName: log.actorName ?? null,
          actorRole: log.actorRole ?? null,
          ...(typeof log.details === 'object' && log.details !== null ? log.details : {}),
        },
        createdAt: log.createdAt ? new Date(log.createdAt) : new Date(),
      },
    });
    summary.auditLogs += 1;
  }

  console.log('JSON-to-MySQL import completed:', summary);
}

main()
  .catch((err) => {
    console.error('Import failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
