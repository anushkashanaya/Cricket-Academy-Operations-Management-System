import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';
import { getIstMonthBounds, getIstNowComponents } from '../src/utils/ist.js';

dotenv.config({ path: process.env.ENV_FILE ?? fileURLToPath(new URL('../../.env', import.meta.url)) });

const prisma = new PrismaClient();

function requireCredentials(email, password, role) {
  if (!email && !password) return null;
  if (!email || !password || password.length < 12) {
    throw new Error(`${role}_EMAIL and ${role}_PASSWORD must both be set; password must be at least 12 characters.`);
  }
  return { email: email.trim().toLowerCase(), password };
}

async function seedUser(role, credentials, displayName) {
  const passwordHash = await bcrypt.hash(credentials.password, 12);
  return prisma.user.upsert({
    where: { email: credentials.email },
    update: { passwordHash, role, status: 'ACTIVE', displayName },
    create: { email: credentials.email, passwordHash, role, status: 'ACTIVE', displayName },
  });
}

async function seedDemoOperationalData(coach) {
  // 1. Ensure Sport, Batch, Players, Packages, Enrollments & Payments exist if database lacks them
  const sport = await prisma.sport.upsert({
    where: { name: 'Cricket' },
    update: {},
    create: { name: 'Cricket' },
  });

  const batch = await prisma.batch.upsert({
    where: { sportId_name: { sportId: sport.id, name: 'Under 14 · Cricket' } },
    update: { status: 'ACTIVE' },
    create: { name: 'Under 14 · Cricket', sportId: sport.id, status: 'ACTIVE' },
  });

  await prisma.batchCoach.upsert({
    where: { batchId_coachId: { batchId: batch.id, coachId: coach.id } },
    update: {},
    create: { batchId: batch.id, coachId: coach.id },
  });

  const existingEnrollments = await prisma.enrollment.count();
  if (existingEnrollments === 0) {
    const pkgQuarterly = await prisma.package.upsert({
      where: { name: 'U-14 Quarterly Training' },
      update: {},
      create: { name: 'U-14 Quarterly Training', durationDays: 90, listPrice: 12000, status: 'ACTIVE' },
    });

    const playersData = [
      { firstName: 'Aarav', lastName: 'Sharma', guardianName: 'Ramesh Sharma', phone: '+91 98201 11223', paid: 12000, method: 'UPI', ref: 'UPI-DEMO-1001' },
      { firstName: 'Mira', lastName: 'Patel', guardianName: 'Dhiren Patel', phone: '+91 98202 22334', paid: 6000, method: 'BANK_TRANSFER', ref: 'NEFT-DEMO-1002' },
      { firstName: 'Ishaan', lastName: 'Verma', guardianName: 'Neelam Verma', phone: '+91 98204 44556', paid: 0, method: null, ref: null },
    ];

    const now = new Date();
    const expires = new Date(now.getTime() + 60 * 86400000);

    for (const p of playersData) {
      const player = await prisma.player.create({
        data: {
          firstName: p.firstName,
          lastName: p.lastName,
          guardianName: p.guardianName,
          phone: p.phone,
          status: 'ACTIVE',
        },
      });
      await prisma.batchPlayer.create({
        data: { batchId: batch.id, playerId: player.id },
      });
      const enrollment = await prisma.enrollment.create({
        data: {
          playerId: player.id,
          packageId: pkgQuarterly.id,
          startsAt: now,
          expiresAt: expires,
          listPrice: 12000,
          discountAmount: 0,
          billedAmount: 12000,
          status: 'ACTIVE',
        },
      });
      if (p.paid > 0) {
        await prisma.playerPayment.create({
          data: {
            enrollmentId: enrollment.id,
            amount: p.paid,
            method: p.method,
            reference: p.ref,
            idempotencyKey: `seed-pay-${enrollment.id}`,
          },
        });
      }
    }
  }

  // 2. Seed realistic demo CoachAttendance records if coach has none
  const { year, month, day } = getIstNowComponents();
  const existingAtt = await prisma.coachAttendance.count({ where: { coachId: coach.id } });
  if (existingAtt === 0) {
    const sampleDays = [2, 3, 4, 6, 8, 9, 10, 12].filter((d) => d < day);
    for (const d of sampleDays) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      await prisma.coachAttendance.create({
        data: {
          coachId: coach.id,
          checkInAt: new Date(`${dateStr}T06:30:00+05:30`),
          checkOutAt: new Date(`${dateStr}T10:30:00+05:30`),
          note: '[DEMO] Morning academy shift',
        },
      });
    }
  }

  // 3. Seed realistic COMPLETED sessions for current month if coach has none
  const bounds = getIstMonthBounds();
  const existingSessions = await prisma.session.count({ where: { coachId: coach.id } });
  if (existingSessions === 0) {
    const sessionDays = [2, 4, 6].filter((d) => d < day);
    for (const d of sessionDays) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      await prisma.session.create({
        data: {
          batchId: batch.id,
          coachId: coach.id,
          scheduledStart: new Date(`${dateStr}T16:00:00+05:30`),
          scheduledEnd: new Date(`${dateStr}T17:30:00+05:30`),
          actualStart: new Date(`${dateStr}T16:00:00+05:30`),
          actualEnd: new Date(`${dateStr}T17:30:00+05:30`),
          status: 'COMPLETED',
        },
      });
    }
  }

  // 4. Seed realistic historical PAID payroll statement for previous IST month if coach has no payroll records
  const existingPayroll = await prisma.payroll.count({ where: { coachId: coach.id } });
  if (existingPayroll === 0) {
    const prevMonthNum = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    const prevMonthStr = `${prevYear}-${String(prevMonthNum).padStart(2, '0')}`;
    const prevBounds = getIstMonthBounds(prevMonthStr);
    const rateAmount = Number(coach.payRate ?? 1200);
    const completedCount = 12;
    const substituteCount = 2;
    const regularCount = 10;
    const gross = completedCount * rateAmount;

    const payroll = await prisma.payroll.create({
      data: {
        coachId: coach.id,
        type: 'PER_SESSION',
        periodStart: prevBounds.periodStart,
        periodEnd: prevBounds.periodEndDate,
        grossAmount: gross,
        adjustments: 1000,
        netAmount: gross + 1000,
        status: 'PAID',
        paidAt: new Date(prevBounds.istEndUtc),
        snapshot: {
          rateAmount,
          rateConfigured: true,
          completedSessions: completedCount,
          regularSessions: regularCount,
          substituteSessions: substituteCount,
          regularEarnings: regularCount * rateAmount,
          substituteEarnings: substituteCount * rateAmount,
          note: '[DEMO] Historical monthly settlement',
        },
      },
    });
    await prisma.coachPayment.create({
      data: {
        payrollId: payroll.id,
        amount: gross + 1000,
        method: 'BANK_TRANSFER',
        reference: `NEFT-DEMO-${prevMonthStr}`,
        paidAt: new Date(prevBounds.istEndUtc),
      },
    });
  }

  // Also touch current month bounds to ensure helper is exercised cleanly
  void bounds;
}

try {
  const adminCredentials = requireCredentials(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD, 'ADMIN');
  const coachCredentials = requireCredentials(process.env.COACH_EMAIL, process.env.COACH_PASSWORD, 'COACH');
  if (!adminCredentials && !coachCredentials) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD, and optionally COACH_EMAIL and COACH_PASSWORD, before seeding accounts.');
  }

  if (adminCredentials) {
    await seedUser('ADMIN', adminCredentials, 'Academy Admin');
    console.log(`Admin account ready: ${adminCredentials.email}`);
  }
  if (coachCredentials) {
    const fullNameStr = (process.env.COACH_NAME ?? 'Academy Coach').trim();
    const user = await seedUser('COACH', coachCredentials, fullNameStr);
    const fullName = fullNameStr.split(/\s+/);
    const existingCoach = await prisma.coach.findUnique({ where: { userId: user.id } });
    const coach = await prisma.coach.upsert({
      where: { userId: user.id },
      update: {
        firstName: fullName[0],
        lastName: fullName.slice(1).join(' ') || 'Coach',
        status: 'ACTIVE',
      },
      create: {
        userId: user.id,
        firstName: fullName[0],
        lastName: fullName.slice(1).join(' ') || 'Coach',
        status: 'ACTIVE',
        compensationType: 'PER_SESSION',
        payRate: 1200,
        specialization: 'Batting & Fielding Specialist',
        experience: '8 years coaching U-14 and U-16 academy squads',
        bio: 'Focused on batting technique, athletic fielding, and match awareness.',
      },
    });
    if (existingCoach && existingCoach.payRate === null) {
      await prisma.coach.update({
        where: { id: coach.id },
        data: { compensationType: 'PER_SESSION', payRate: 1200 },
      });
    }
    await seedDemoOperationalData(coach);
    console.log(`Coach account & demo records ready: ${coachCredentials.email}`);
  }
} finally {
  await prisma.$disconnect();
}
