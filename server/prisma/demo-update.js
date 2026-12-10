import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';
import { getIstMonthBounds } from '../src/utils/ist.js';

dotenv.config({ path: process.env.ENV_FILE ?? fileURLToPath(new URL('../../.env', import.meta.url)) });

const prisma = new PrismaClient();

const DEMO_COACH_RATES = {
  'coach-1': { compensationType: 'PER_SESSION', payRate: 1500, specialization: 'Head Coach · Batting Specialist' },
  'coach-2': { compensationType: 'PER_SESSION', payRate: 1200, specialization: 'Fielding & Medium Pace' },
  'coach-3': { compensationType: 'MONTHLY_SALARY', payRate: 35000, specialization: 'Pace Bowling Specialist' },
  'coach-4': { compensationType: 'PER_SESSION', payRate: 1100, specialization: 'Spin Bowling & Strategy' },
  'coach-5': { compensationType: 'PER_SESSION', payRate: 1300, specialization: 'Wicket-Keeping & Agility' },
  'coach-6': { compensationType: 'MONTHLY_SALARY', payRate: 30000, specialization: 'Strength & Conditioning' },
};

async function run() {
  // 1. Admin Profile: set demo admin createdAt to 23 November 2026 (IST) without touching password/identity
  const adminUser = await prisma.user.findUnique({ where: { email: 'admin@rxcricket.local' } });
  if (adminUser) {
    await prisma.user.update({
      where: { id: adminUser.id },
      data: { createdAt: new Date('2026-11-23T10:00:00+05:30') },
    });
    console.log('Updated admin@rxcricket.local createdAt to 2026-11-23 (IST).');
  }

  // 2. Configure demo pay rates for coaches whose payRate is currently null
  const coaches = await prisma.coach.findMany({ where: { status: 'ACTIVE' } });
  for (const coach of coaches) {
    const preset = DEMO_COACH_RATES[coach.id] ?? { compensationType: 'PER_SESSION', payRate: 1200, specialization: coach.specialization };
    const data = {};
    if (coach.payRate === null || coach.payRate === undefined) {
      data.compensationType = preset.compensationType;
      data.payRate = preset.payRate;
    }
    if (!coach.specialization && preset.specialization) {
      data.specialization = preset.specialization;
    }
    if (Object.keys(data).length > 0) {
      await prisma.coach.update({ where: { id: coach.id }, data });
      console.log(`Configured demo payRate/profile for ${coach.firstName} ${coach.lastName}.`);
    }
  }

  // 3. Reusable demo student list across ALL existing active batches
  const demoStudentSpecs = [
    { firstName: 'Aarav', lastName: 'Sharma', guardianName: 'Ramesh Sharma', phone: '+91 98201 11223' },
    { firstName: 'Mira', lastName: 'Patel', guardianName: 'Dhiren Patel', phone: '+91 98202 22334' },
    { firstName: 'Dev', lastName: 'Malhotra', guardianName: 'Sanjay Malhotra', phone: '+91 98203 33445' },
    { firstName: 'Ishaan', lastName: 'Verma', guardianName: 'Neelam Verma', phone: '+91 98204 44556' },
    { firstName: 'Rohan', lastName: 'Nair', guardianName: 'Girish Nair', phone: '+91 98205 55667' },
  ];

  const demoPlayers = [];
  for (const spec of demoStudentSpecs) {
    let player = await prisma.player.findFirst({
      where: { firstName: spec.firstName, lastName: spec.lastName },
    });
    if (!player) {
      player = await prisma.player.create({ data: { ...spec, status: 'ACTIVE' } });
    }
    demoPlayers.push(player);
  }

  const allBatches = await prisma.batch.findMany({ where: { status: 'ACTIVE' } });
  for (const batch of allBatches) {
    for (const player of demoPlayers) {
      await prisma.batchPlayer.upsert({
        where: { batchId_playerId: { batchId: batch.id, playerId: player.id } },
        update: {},
        create: { batchId: batch.id, playerId: player.id },
      });
    }
  }
  console.log(`Linked ${demoPlayers.length} reusable demo students across ${allBatches.length} active batches.`);

  // 4. Coach Arjun Mehta (coach-1) specific leave update: 13 Dec 2026 – 16 Dec 2026 APPROVED, available on 10 Dec 2026
  const arjun = await prisma.coach.findUnique({ where: { id: 'coach-1' } });
  if (arjun) {
    const leaveStart = new Date('2026-12-13T00:00:00+05:30');
    const leaveEnd = new Date('2026-12-16T23:59:59.999+05:30');

    const existingApproved = await prisma.leaveRequest.findFirst({
      where: {
        coachId: arjun.id,
        status: 'APPROVED',
      },
      orderBy: { createdAt: 'asc' },
    });

    if (existingApproved) {
      await prisma.leaveRequest.update({
        where: { id: existingApproved.id },
        data: {
          startsAt: leaveStart,
          endsAt: leaveEnd,
          status: 'APPROVED',
          type: existingApproved.type || 'PERSONAL',
        },
      });
      console.log(`Updated Arjun Mehta leave ${existingApproved.id} to 13–16 Dec 2026 (APPROVED).`);
    } else {
      await prisma.leaveRequest.create({
        data: {
          coachId: arjun.id,
          type: 'PERSONAL',
          startsAt: leaveStart,
          endsAt: leaveEnd,
          reason: 'Outstation family commitment',
          status: 'APPROVED',
        },
      });
      console.log('Created Arjun Mehta approved leave for 13–16 Dec 2026.');
    }

    // Ensure Arjun has a scheduled session on 10 Dec 2026 (proving availability) and sessions in 13-16 Dec (for substitute finder)
    const u14Batch = allBatches.find((b) => b.name.includes('Under 14')) || allBatches[0];
    if (u14Batch) {
      const dec10Start = new Date('2026-12-10T16:00:00+05:30');
      const dec10End = new Date('2026-12-10T17:30:00+05:30');
      const hasDec10 = await prisma.session.findFirst({
        where: {
          coachId: arjun.id,
          scheduledStart: { gte: new Date('2026-12-10T00:00:00+05:30'), lte: new Date('2026-12-10T23:59:59+05:30') },
        },
      });
      if (!hasDec10) {
        await prisma.session.create({
          data: {
            batchId: u14Batch.id,
            coachId: arjun.id,
            scheduledStart: dec10Start,
            scheduledEnd: dec10End,
            status: 'SCHEDULED',
          },
        });
        console.log('Added Dec 10 scheduled session for Arjun Mehta (available on 10 Dec).');
      }

      const dec14Start = new Date('2026-12-14T16:00:00+05:30');
      const dec14End = new Date('2026-12-14T17:30:00+05:30');
      const hasLeavePeriodSession = await prisma.session.findFirst({
        where: {
          OR: [{ coachId: arjun.id }, { originalCoachId: arjun.id }],
          scheduledStart: { gte: leaveStart, lte: leaveEnd },
          status: { in: ['SCHEDULED', 'RESCHEDULED'] },
        },
      });
      if (!hasLeavePeriodSession) {
        await prisma.session.create({
          data: {
            batchId: u14Batch.id,
            coachId: arjun.id,
            scheduledStart: dec14Start,
            scheduledEnd: dec14End,
            status: 'SCHEDULED',
          },
        });
        console.log('Added Dec 14 scheduled session for Arjun Mehta (affected by 13–16 Dec leave).');
      }
    }

    // 5. Ensure Arjun Mehta has realistic demo attendance records in Dec 2026 (including Dec 9 check-in so Mark Complete works)
    const decCheckIns = ['2026-12-03', '2026-12-05', '2026-12-07', '2026-12-08', '2026-12-09'];
    for (const dateStr of decCheckIns) {
      const dayStart = new Date(`${dateStr}T00:00:00+05:30`);
      const dayEnd = new Date(`${dateStr}T23:59:59+05:30`);
      const exists = await prisma.coachAttendance.findFirst({
        where: { coachId: arjun.id, checkInAt: { gte: dayStart, lte: dayEnd } },
      });
      if (!exists) {
        await prisma.coachAttendance.create({
          data: {
            coachId: arjun.id,
            checkInAt: new Date(`${dateStr}T06:30:00+05:30`),
            checkOutAt: dateStr === '2026-12-09' ? null : new Date(`${dateStr}T10:30:00+05:30`),
            note: '[DEMO] Morning shift attendance',
          },
        });
      }
    }

    // 6. Recalculate Arjun's non-PAID Dec 2026 payroll if grossAmount was 0, and add Nov 2026 demo PAID statement if missing
    const decBounds = getIstMonthBounds('2026-12');
    const decPayroll = await prisma.payroll.findFirst({
      where: { coachId: arjun.id, periodStart: decBounds.periodStart, periodEnd: decBounds.periodEndDate, status: { not: 'VOID' } },
    });
    const refreshedArjun = await prisma.coach.findUnique({ where: { id: arjun.id } });
    const arjunRate = Number(refreshedArjun.payRate ?? 1500);
    const decCompleted = await prisma.session.findMany({
      where: { coachId: arjun.id, status: 'COMPLETED', scheduledStart: { gte: decBounds.istStartUtc, lte: decBounds.istEndUtc } },
    });
    if (decPayroll && decPayroll.status !== 'PAID' && Number(decPayroll.grossAmount) === 0 && decCompleted.length > 0) {
      const subCount = decCompleted.filter((s) => s.substituteCoachId === arjun.id).length;
      const regCount = decCompleted.length - subCount;
      const gross = decCompleted.length * arjunRate;
      const adj = Number(decPayroll.adjustments);
      await prisma.payroll.update({
        where: { id: decPayroll.id },
        data: {
          grossAmount: gross,
          netAmount: Math.max(0, gross + adj),
          snapshot: {
            rateAmount: arjunRate,
            rateConfigured: true,
            completedSessions: decCompleted.length,
            regularSessions: regCount,
            substituteSessions: subCount,
            regularEarnings: regCount * arjunRate,
            substituteEarnings: subCount * arjunRate,
            note: '[DEMO] Recalculated from completed sessions',
          },
        },
      });
      console.log(`Updated Arjun Mehta Dec 2026 payroll grossAmount to ₹${gross}.`);
    }

    const novBounds = getIstMonthBounds('2026-11');
    const novExisting = await prisma.payroll.findFirst({
      where: { coachId: arjun.id, periodStart: novBounds.periodStart, periodEnd: novBounds.periodEndDate, status: { not: 'VOID' } },
    });
    if (!novExisting) {
      const novGross = 10 * arjunRate;
      const novPay = await prisma.payroll.create({
        data: {
          coachId: arjun.id,
          type: 'PER_SESSION',
          periodStart: novBounds.periodStart,
          periodEnd: novBounds.periodEndDate,
          grossAmount: novGross,
          adjustments: 1000,
          netAmount: novGross + 1000,
          status: 'PAID',
          paidAt: new Date('2026-11-30T18:00:00+05:30'),
          snapshot: {
            rateAmount: arjunRate,
            rateConfigured: true,
            completedSessions: 10,
            regularSessions: 8,
            substituteSessions: 2,
            regularEarnings: 8 * arjunRate,
            substituteEarnings: 2 * arjunRate,
            note: '[DEMO] November 2026 settled payroll',
          },
        },
      });
      await prisma.coachPayment.create({
        data: {
          payrollId: novPay.id,
          amount: novGross + 1000,
          method: 'BANK_TRANSFER',
          reference: 'NEFT-DEMO-2026-11',
          paidAt: new Date('2026-11-30T18:00:00+05:30'),
        },
      });
      console.log('Created Nov 2026 demo PAID payroll statement for Arjun Mehta.');
    }
  }
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
