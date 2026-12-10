import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { createLeaveRouter } from '../src/modules/leave/leave.routes.js';
import { createSessionsRouter } from '../src/modules/sessions/sessions.routes.js';
import { createAttendanceRouter } from '../src/modules/attendance/attendance.routes.js';
import { createPayrollRouter, calculateCoachPayrollData } from '../src/modules/payroll/payroll.routes.js';
import { getIstMonthBounds } from '../src/utils/ist.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret';

function makeToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });
}

async function request(app, method, path, { body, token } = {}) {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, body: json };
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

function createApp(mountPath, router) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(mountPath, router);
  return app;
}

/**
 * In-memory stateful Prisma test double supporting full end-to-end
 * leave -> substitute recommendation -> assignment -> schedule -> attendance -> completion -> payroll flows.
 */
function createStatefulPrisma() {
  const state = {
    users: [
      { id: 'u-admin', email: 'admin@test.com', role: 'ADMIN', status: 'ACTIVE' },
      { id: 'u-c1', email: 'c1@test.com', role: 'COACH', status: 'ACTIVE' },
      { id: 'u-c2', email: 'c2@test.com', role: 'COACH', status: 'ACTIVE' },
      { id: 'u-c3', email: 'c3@test.com', role: 'COACH', status: 'ACTIVE' },
      { id: 'u-c4', email: 'c4@test.com', role: 'COACH', status: 'ACTIVE' },
      { id: 'u-c5', email: 'c5@test.com', role: 'COACH', status: 'INACTIVE' },
    ],
    coaches: [
      { id: 'c1', userId: 'u-c1', firstName: 'Arjun', lastName: 'Mehta', status: 'ACTIVE', compensationType: 'PER_SESSION', payRate: 1500, specialization: 'Batting', batchAssignments: [{ batchId: 'b1' }] },
      { id: 'c2', userId: 'u-c2', firstName: 'Karan', lastName: 'Singh', status: 'ACTIVE', compensationType: 'PER_SESSION', payRate: 1200, specialization: 'Fielding', batchAssignments: [] },
      { id: 'c3', userId: 'u-c3', firstName: 'Amit', lastName: 'Mishra', status: 'ACTIVE', compensationType: 'PER_SESSION', payRate: 1300, specialization: 'Wicket-Keeping', batchAssignments: [{ batchId: 'b1' }] },
      { id: 'c4', userId: 'u-c4', firstName: 'Vikram', lastName: 'Sen', status: 'ACTIVE', compensationType: 'MONTHLY_SALARY', payRate: 35000, specialization: 'Pace', batchAssignments: [] },
      { id: 'c5', userId: 'u-c5', firstName: 'Inactive', lastName: 'Coach', status: 'INACTIVE', compensationType: 'PER_SESSION', payRate: 1000, specialization: 'Spin', batchAssignments: [{ batchId: 'b1' }] },
    ],
    batches: [
      { id: 'b1', name: 'Under 14 · Cricket', sport: { name: 'Cricket' }, status: 'ACTIVE' },
    ],
    batchPlayers: [
      { batchId: 'b1', playerId: 'p1', player: { id: 'p1', firstName: 'Aarav', lastName: 'Sharma', status: 'ACTIVE' } },
      { batchId: 'b1', playerId: 'p2', player: { id: 'p2', firstName: 'Mira', lastName: 'Patel', status: 'ACTIVE' } },
    ],
    leaveRequests: [
      // c1 has APPROVED leave on Dec 14
      {
        id: 'lr1',
        coachId: 'c1',
        type: 'PERSONAL',
        startsAt: new Date('2026-12-14T00:00:00+05:30'),
        endsAt: new Date('2026-12-14T23:59:59.999+05:30'),
        reason: 'Family event',
        status: 'APPROVED',
        createdAt: new Date('2026-12-10T00:00:00Z'),
      },
      // c4 has APPROVED leave on Dec 14 too (must be excluded)
      {
        id: 'lr2',
        coachId: 'c4',
        type: 'SICK',
        startsAt: new Date('2026-12-14T00:00:00+05:30'),
        endsAt: new Date('2026-12-14T23:59:59.999+05:30'),
        reason: 'Fever',
        status: 'APPROVED',
        createdAt: new Date('2026-12-10T01:00:00Z'),
      },
      // c2 has PENDING leave on Dec 14 (should NOT exclude c2 until approved)
      {
        id: 'lr3',
        coachId: 'c2',
        type: 'PERSONAL',
        startsAt: new Date('2026-12-14T00:00:00+05:30'),
        endsAt: new Date('2026-12-14T23:59:59.999+05:30'),
        reason: 'Pending request',
        status: 'PENDING',
        createdAt: new Date('2026-12-10T02:00:00Z'),
      },
    ],
    sessions: [
      // Target session for c1 on Dec 14 16:00-17:30 IST
      {
        id: 's1',
        batchId: 'b1',
        coachId: 'c1',
        originalCoachId: null,
        substituteCoachId: null,
        substituteAssignedAt: null,
        substituteAssignedById: null,
        scheduledStart: new Date('2026-12-14T16:00:00+05:30'),
        scheduledEnd: new Date('2026-12-14T17:30:00+05:30'),
        actualStart: null,
        actualEnd: null,
        status: 'SCHEDULED',
      },
      // c2 has an earlier non-overlapping session on Dec 14 14:30-16:00 IST (back-to-back, 1 day session)
      {
        id: 's2',
        batchId: 'b1',
        coachId: 'c2',
        originalCoachId: null,
        substituteCoachId: null,
        substituteAssignedAt: null,
        substituteAssignedById: null,
        scheduledStart: new Date('2026-12-14T14:30:00+05:30'),
        scheduledEnd: new Date('2026-12-14T16:00:00+05:30'),
        actualStart: null,
        actualEnd: null,
        status: 'SCHEDULED',
      },
      // Second session on Dec 14 16:30-18:00 IST for c1 (overlaps s1!)
      {
        id: 's3',
        batchId: 'b1',
        coachId: 'c1',
        originalCoachId: null,
        substituteCoachId: null,
        substituteAssignedAt: null,
        substituteAssignedById: null,
        scheduledStart: new Date('2026-12-14T16:30:00+05:30'),
        scheduledEnd: new Date('2026-12-14T18:00:00+05:30'),
        actualStart: null,
        actualEnd: null,
        status: 'SCHEDULED',
      },
    ],
    coachAttendance: [],
    sessionAttendance: [],
    notifications: [],
    auditLogs: [],
    payrolls: [],
    coachPayments: [],
  };

  function hydrateSession(s) {
    if (!s) return null;
    const batch = state.batches.find((b) => b.id === s.batchId) || null;
    const coach = state.coaches.find((c) => c.id === s.coachId) || null;
    const originalCoach = state.coaches.find((c) => c.id === s.originalCoachId) || null;
    const substituteCoach = state.coaches.find((c) => c.id === s.substituteCoachId) || null;
    return {
      ...s,
      batch,
      coach: coach ? { id: coach.id, userId: coach.userId, firstName: coach.firstName, lastName: coach.lastName } : null,
      originalCoach: originalCoach ? { id: originalCoach.id, firstName: originalCoach.firstName, lastName: originalCoach.lastName } : null,
      substituteCoach: substituteCoach ? { id: substituteCoach.id, firstName: substituteCoach.firstName, lastName: substituteCoach.lastName } : null,
      _count: { attendance: state.sessionAttendance.filter((a) => a.sessionId === s.id).length },
      notes: [],
    };
  }

  function matchWhereSession(s, where = {}) {
    if (!where) return true;
    if (where.id) {
      if (typeof where.id === 'string' && s.id !== where.id) return false;
      if (where.id.not && s.id === where.id.not) return false;
    }
    if (where.coachId !== undefined && s.coachId !== where.coachId) return false;
    if (where.originalCoachId !== undefined && s.originalCoachId !== where.originalCoachId) return false;
    if (where.substituteCoachId !== undefined && s.substituteCoachId !== where.substituteCoachId) return false;
    if (where.status) {
      if (typeof where.status === 'string' && s.status !== where.status) return false;
      if (where.status.in && !where.status.in.includes(s.status)) return false;
    }
    if (where.OR) {
      const ok = where.OR.some((clause) => matchWhereSession(s, clause));
      if (!ok) return false;
    }
    if (where.scheduledStart) {
      if (where.scheduledStart.gte && s.scheduledStart < where.scheduledStart.gte) return false;
      if (where.scheduledStart.lte && s.scheduledStart > where.scheduledStart.lte) return false;
      if (where.scheduledStart.lt && !(s.scheduledStart < where.scheduledStart.lt)) return false;
    }
    if (where.scheduledEnd) {
      if (where.scheduledEnd.gte && s.scheduledEnd < where.scheduledEnd.gte) return false;
      if (where.scheduledEnd.gt && !(s.scheduledEnd > where.scheduledEnd.gt)) return false;
    }
    return true;
  }

  function matchWhereLeave(lr, where = {}) {
    if (where.coachId) {
      if (typeof where.coachId === 'string' && lr.coachId !== where.coachId) return false;
      if (where.coachId.in && !where.coachId.in.includes(lr.coachId)) return false;
    }
    if (where.status) {
      if (typeof where.status === 'string' && lr.status !== where.status) return false;
      if (where.status.in && !where.status.in.includes(lr.status)) return false;
    }
    if (where.startsAt?.lte && !(lr.startsAt <= where.startsAt.lte)) return false;
    if (where.endsAt?.gte && !(lr.endsAt >= where.endsAt.gte)) return false;
    return true;
  }

  const prisma = {
    state,
    user: {
      findMany: async ({ where }) => state.users.filter((u) => (!where?.role || u.role === where.role) && (!where?.status || u.status === where.status)),
    },
    coach: {
      findUnique: async ({ where }) => {
        const c = state.coaches.find((item) => (where.id ? item.id === where.id : item.userId === where.userId));
        if (!c) return null;
        const user = state.users.find((u) => u.id === c.userId) || null;
        return { ...c, user };
      },
      findMany: async ({ where } = {}) => {
        return state.coaches.filter((c) => {
          if (where?.status && c.status !== where.status) return false;
          if (where?.id?.not && c.id === where.id.not) return false;
          return true;
        });
      },
    },
    leaveRequest: {
      findUnique: async ({ where }) => {
        const lr = state.leaveRequests.find((l) => l.id === where.id);
        if (!lr) return null;
        const coach = state.coaches.find((c) => c.id === lr.coachId);
        return { ...lr, coach };
      },
      findFirst: async ({ where }) => state.leaveRequests.find((lr) => matchWhereLeave(lr, where)) || null,
      findMany: async ({ where } = {}) => {
        return state.leaveRequests
          .filter((lr) => matchWhereLeave(lr, where))
          .map((lr) => {
            const coach = state.coaches.find((c) => c.id === lr.coachId);
            const user = state.users.find((u) => u.id === coach?.userId);
            return { ...lr, coach: coach ? { ...coach, user } : null };
          });
      },
      update: async ({ where, data }) => {
        const idx = state.leaveRequests.findIndex((l) => l.id === where.id);
        state.leaveRequests[idx] = { ...state.leaveRequests[idx], ...data };
        return state.leaveRequests[idx];
      },
    },
    session: {
      findUnique: async ({ where }) => hydrateSession(state.sessions.find((s) => s.id === where.id)),
      findFirst: async ({ where }) => hydrateSession(state.sessions.find((s) => matchWhereSession(s, where))),
      findMany: async ({ where } = {}) => state.sessions.filter((s) => matchWhereSession(s, where)).map(hydrateSession),
      count: async ({ where } = {}) => state.sessions.filter((s) => matchWhereSession(s, where)).length,
      update: async ({ where, data }) => {
        const idx = state.sessions.findIndex((s) => s.id === where.id);
        state.sessions[idx] = { ...state.sessions[idx], ...data, updatedAt: new Date() };
        return hydrateSession(state.sessions[idx]);
      },
    },
    batchPlayer: {
      count: async ({ where }) => state.batchPlayers.filter((bp) => bp.batchId === where.batchId).length,
      findMany: async ({ where }) => state.batchPlayers.filter((bp) => bp.batchId === where.batchId),
    },
    sessionAttendance: {
      count: async ({ where }) => state.sessionAttendance.filter((a) => a.sessionId === where.sessionId).length,
      findMany: async ({ where }) => state.sessionAttendance.filter((a) => a.sessionId === where.sessionId),
      upsert: async ({ where, update, create }) => {
        const key = where.sessionId_playerId;
        const idx = state.sessionAttendance.findIndex((a) => a.sessionId === key.sessionId && a.playerId === key.playerId);
        if (idx >= 0) {
          state.sessionAttendance[idx] = { ...state.sessionAttendance[idx], ...update };
          return state.sessionAttendance[idx];
        }
        state.sessionAttendance.push(create);
        return create;
      },
    },
    coachAttendance: {
      findFirst: async ({ where }) => {
        return state.coachAttendance.find((a) => {
          if (where.coachId && a.coachId !== where.coachId) return false;
          if (where.checkInAt?.gte && a.checkInAt < where.checkInAt.gte) return false;
          if (where.checkInAt?.lte && a.checkInAt > where.checkInAt.lte) return false;
          return true;
        }) || null;
      },
      findMany: async ({ where } = {}) => state.coachAttendance.filter((a) => (!where?.coachId || a.coachId === where.coachId)),
      create: async ({ data }) => {
        const rec = { id: `att-${state.coachAttendance.length + 1}`, ...data };
        state.coachAttendance.push(rec);
        return rec;
      },
    },
    compensationRate: {
      findFirst: async () => null,
    },
    payroll: {
      findFirst: async ({ where }) => {
        return state.payrolls.find((p) => (
          p.coachId === where.coachId &&
          p.periodStart.getTime() === where.periodStart.getTime() &&
          p.periodEnd.getTime() === where.periodEnd.getTime() &&
          (!where.status?.not || p.status !== where.status.not)
        )) || null;
      },
      findUnique: async ({ where }) => {
        const p = state.payrolls.find((item) => item.id === where.id);
        if (!p) return null;
        const coach = state.coaches.find((c) => c.id === p.coachId);
        return { ...p, coach };
      },
      findMany: async ({ where }) => state.payrolls.filter((p) => p.coachId === where.coachId && (!where.status?.not || p.status !== where.status.not)),
      create: async ({ data }) => {
        const rec = { id: `pay-${state.payrolls.length + 1}`, payments: [], ...data };
        state.payrolls.push(rec);
        return rec;
      },
      update: async ({ where, data }) => {
        const idx = state.payrolls.findIndex((p) => p.id === where.id);
        state.payrolls[idx] = { ...state.payrolls[idx], ...data };
        return state.payrolls[idx];
      },
    },
    coachPayment: {
      create: async ({ data }) => {
        const rec = { id: `cp-${state.coachPayments.length + 1}`, ...data };
        state.coachPayments.push(rec);
        return rec;
      },
    },
    notification: {
      create: async ({ data }) => {
        const rec = { id: `notif-${state.notifications.length + 1}`, ...data };
        state.notifications.push(rec);
        return rec;
      },
      createMany: async ({ data }) => {
        data.forEach((d, i) => state.notifications.push({ id: `notif-${state.notifications.length + i + 1}`, ...d }));
        return { count: data.length };
      },
    },
    auditLog: {
      create: async ({ data }) => {
        const rec = { id: `audit-${state.auditLogs.length + 1}`, ...data };
        state.auditLogs.push(rec);
        return rec;
      },
    },
    $transaction: async (fn) => fn(prisma),
  };

  return prisma;
}

test('Smart Substitute Finder excludes leave/inactive/clashing coaches, allows back-to-back, and ranks by workload + batch', async () => {
  const prisma = createStatefulPrisma();
  const app = createApp('/api/leave', createLeaveRouter(prisma));
  const adminToken = makeToken({ sub: 'u-admin', email: 'admin@test.com', role: 'ADMIN' });

  const res = await request(app, 'GET', '/api/leave/lr1/affected-sessions', { token: adminToken });
  assert.equal(res.status, 200);
  assert.equal(res.body.sessions.length, 2);

  const s1 = res.body.sessions.find((s) => s.id === 's1');
  assert.equal(s1.needsSubstitute, true);
  // c1 (on leave), c4 (approved leave lr2), c5 (INACTIVE) must be excluded.
  // c2 has back-to-back session ending at 16:00 (no overlap!) with 1 daySession.
  // c3 has 0 daySessions and batchAssigned=true -> must rank #1!
  assert.deepEqual(
    s1.suggestions.map((sug) => sug.coachId),
    ['c3', 'c2']
  );
  assert.equal(s1.suggestions[0].batchAssigned, true);
  assert.equal(s1.suggestions[0].daySessions, 0);
  assert.equal(s1.suggestions[1].daySessions, 1);
  assert.equal(s1.excludedSummary.onLeave, 1); // c4
  assert.equal(s1.excludedSummary.timeClash, 0);

  // Pending leave lr3 must require approval before returning suggestions
  const pendingRes = await request(app, 'GET', '/api/leave/lr3/affected-sessions', { token: adminToken });
  assert.equal(pendingRes.status, 200);
  assert.equal(pendingRes.body.requiresApproval, true);
  assert.equal(pendingRes.body.sessions.length, 0);
});

test('End-to-end Substitute Assignment: persists, prevents conflicting double-booking, syncs schedules, attendance, payroll & supports cancellation', async () => {
  const prisma = createStatefulPrisma();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/leave', createLeaveRouter(prisma));
  app.use('/api/sessions', createSessionsRouter(prisma));
  app.use('/api/attendance', createAttendanceRouter(prisma));
  app.use('/api/payroll', createPayrollRouter(prisma));

  const adminToken = makeToken({ sub: 'u-admin', email: 'admin@test.com', role: 'ADMIN' });
  const c1Token = makeToken({ sub: 'u-c1', email: 'c1@test.com', role: 'COACH' });
  const c3Token = makeToken({ sub: 'u-c3', email: 'c3@test.com', role: 'COACH' });

  // 1. Reject assigning coach on approved leave (c4) or inactive coach (c5) or original coach (c1)
  const onLeaveAssign = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c4', expectedSubstituteCoachId: null },
  });
  assert.equal(onLeaveAssign.status, 409);
  assert.equal(onLeaveAssign.body.error.code, 'COACH_ON_LEAVE');

  const inactiveAssign = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c5', expectedSubstituteCoachId: null },
  });
  assert.equal(inactiveAssign.status, 400);
  assert.equal(inactiveAssign.body.error.code, 'COACH_UNAVAILABLE');

  const selfAssign = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c1', expectedSubstituteCoachId: null },
  });
  assert.equal(selfAssign.status, 400);
  assert.equal(selfAssign.body.error.code, 'INVALID_SUBSTITUTE');

  // 2. Valid assignment: assign c3 (Amit Mishra) to s1
  const assignRes = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c3', expectedSubstituteCoachId: null },
  });
  assert.equal(assignRes.status, 200);
  assert.equal(assignRes.body.session.coachId, 'c3');
  assert.equal(assignRes.body.session.originalCoachId, 'c1');
  assert.equal(assignRes.body.session.substituteCoachId, 'c3');

  // 3. Stale expectedSubstituteCoachId (simulating second admin clicking assign concurrently) is blocked with 409
  const staleRes = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c2', expectedSubstituteCoachId: null },
  });
  assert.equal(staleRes.status, 409);
  assert.equal(staleRes.body.error.code, 'STALE_ASSIGNMENT');

  // 4. Duplicate assignment of c3 to s1 is blocked with 409
  const dupRes = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c3', expectedSubstituteCoachId: 'c3' },
  });
  assert.equal(dupRes.status, 409);
  assert.equal(dupRes.body.error.code, 'ALREADY_ASSIGNED');

  // 5. Overlapping session s3 (16:30-18:00) must exclude c3 from suggestions and reject assigning c3!
  const refreshedFinder = await request(app, 'GET', '/api/leave/lr1/affected-sessions', { token: adminToken });
  assert.equal(refreshedFinder.status, 200);
  const s3Finder = refreshedFinder.body.sessions.find((s) => s.id === 's3');
  assert.ok(!s3Finder.suggestions.some((sug) => sug.coachId === 'c3'), 'c3 must not be suggested for overlapping s3');
  assert.equal(s3Finder.excludedSummary.timeClash, 1);

  const overlapAssign = await request(app, 'POST', '/api/leave/sessions/s3/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c3', expectedSubstituteCoachId: null },
  });
  assert.equal(overlapAssign.status, 409);
  assert.equal(overlapAssign.body.error.code, 'DOUBLE_BOOKING');

  // 6. Test cancelling assignment restores original coach & availability
  const cancelSubRes = await request(app, 'DELETE', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
  });
  assert.equal(cancelSubRes.status, 200);
  assert.equal(cancelSubRes.body.session.coachId, 'c1');
  assert.equal(cancelSubRes.body.session.originalCoachId, null);
  assert.equal(cancelSubRes.body.session.substituteCoachId, null);

  // c3 is now available again in recommendations for s1
  const afterCancelFinder = await request(app, 'GET', '/api/leave/lr1/affected-sessions', { token: adminToken });
  const s1AfterCancel = afterCancelFinder.body.sessions.find((s) => s.id === 's1');
  assert.equal(s1AfterCancel.needsSubstitute, true);
  assert.ok(s1AfterCancel.suggestions.some((sug) => sug.coachId === 'c3'));

  // 7. Re-assign c3 to s1 (and move s1 to past today so c3 can check in, mark attendance, complete, and earn payroll)
  const reassignRes = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c3', expectedSubstituteCoachId: null },
  });
  assert.equal(reassignRes.status, 200);

  // Simulate s1 starting 1 hour ago (still within Dec 2026) and c3 checking in on that IST day
  const pastStart = new Date(Date.now() - 3600_000);
  const pastEnd = new Date(Date.now() + 1800_000);
  prisma.state.sessions[0].scheduledStart = pastStart;
  prisma.state.sessions[0].scheduledEnd = pastEnd;
  prisma.state.sessions[0].status = 'RESCHEDULED'; // Also verifies RESCHEDULED sessions work end-to-end!
  prisma.state.leaveRequests[0].startsAt = new Date(pastStart.getTime() - 3600_000);
  prisma.state.leaveRequests[0].endsAt = new Date(pastEnd.getTime() + 3600_000);

  // Schedule sync: c3 sees s1 on their schedule; c1 does NOT
  const c3Schedule = await request(app, 'GET', '/api/sessions', { token: c3Token });
  assert.equal(c3Schedule.status, 200);
  assert.ok(c3Schedule.body.sessions.some((s) => s.id === 's1' && s.substituteCoachId === 'c3'));

  const c1Schedule = await request(app, 'GET', '/api/sessions', { token: c1Token });
  assert.equal(c1Schedule.status, 200);
  assert.ok(!c1Schedule.body.sessions.some((s) => s.id === 's1'));

  // Original coach c1 cannot mark attendance for s1 anymore
  const c1AttDenied = await request(app, 'PUT', '/api/sessions/s1/attendance', {
    token: c1Token,
    body: { records: [{ playerId: 'p1', status: 'PRESENT' }, { playerId: 'p2', status: 'PRESENT' }] },
  });
  assert.equal(c1AttDenied.status, 403);

  // Substitute coach c3 checks in, records student attendance, and completes session
  const checkInRes = await request(app, 'POST', '/api/attendance/check-in', { token: c3Token, body: {} });
  assert.equal(checkInRes.status, 201);

  const c3AttView = await request(app, 'GET', '/api/sessions/s1/attendance', { token: c3Token });
  assert.equal(c3AttView.status, 200);
  assert.equal(c3AttView.body.coachCheckedIn, true);
  assert.equal(c3AttView.body.players.length, 2);

  const c3AttSave = await request(app, 'PUT', '/api/sessions/s1/attendance', {
    token: c3Token,
    body: { records: [{ playerId: 'p1', status: 'PRESENT' }, { playerId: 'p2', status: 'ABSENT' }] },
  });
  assert.equal(c3AttSave.status, 200);

  const completeRes = await request(app, 'PATCH', '/api/sessions/s1', {
    token: c3Token,
    body: { status: 'COMPLETED' },
  });
  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.body.session.status, 'COMPLETED');

  // Attendance tracking recognizes substitute's completed session
  const c3AttRes = await request(app, 'GET', '/api/attendance', { token: c3Token });
  assert.equal(c3AttRes.status, 200);
  assert.ok(c3AttRes.body.completedSessions.some((s) => s.id === 's1'));

  // Payroll credits substitute c3 (1300) and NOT original coach c1 (0)
  const monthKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(pastStart);
  const c3Earnings = await request(app, 'GET', `/api/payroll/my?month=${monthKey}`, { token: c3Token });
  assert.equal(c3Earnings.status, 200);
  assert.equal(c3Earnings.body.currentStatement.substituteSessions, 1);
  assert.equal(c3Earnings.body.currentStatement.substituteEarnings, 1300);
  assert.equal(c3Earnings.body.currentStatement.grossAmount, 1300);

  const c1Earnings = await request(app, 'GET', `/api/payroll/my?month=${monthKey}`, { token: c1Token });
  assert.equal(c1Earnings.status, 200);
  assert.equal(c1Earnings.body.currentStatement.completedSessions, 0);
  assert.equal(c1Earnings.body.currentStatement.grossAmount, 0);
});

test('Substitute coach going on leave is flagged as needing replacement and Admin session coach change clears substitute metadata', async () => {
  const prisma = createStatefulPrisma();
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/leave', createLeaveRouter(prisma));
  app.use('/api/sessions', createSessionsRouter(prisma));

  const adminToken = makeToken({ sub: 'u-admin', email: 'admin@test.com', role: 'ADMIN' });

  // Assign c3 as substitute for c1 on s1
  const assignRes = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c3' },
  });
  assert.equal(assignRes.status, 200);

  // Now c3 ALSO gets approved leave on Dec 14!
  prisma.state.leaveRequests.push({
    id: 'lr-c3',
    coachId: 'c3',
    type: 'SICK',
    startsAt: new Date('2026-12-14T00:00:00+05:30'),
    endsAt: new Date('2026-12-14T23:59:59.999+05:30'),
    reason: 'Sprain',
    status: 'APPROVED',
    createdAt: new Date(),
  });

  // Admin list shows awaitingSubstituteCount = 1 for lr-c3 (c3's leave)!
  const listRes = await request(app, 'GET', '/api/leave', { token: adminToken });
  assert.equal(listRes.status, 200);
  const c3LeaveRow = listRes.body.requests.find((r) => r.id === 'lr-c3');
  assert.equal(c3LeaveRow.awaitingSubstituteCount, 1);

  // Smart Substitute Finder for c3's leave marks s1 as needsSubstitute=true and excludes c1 (orig) and c3 (current sub on leave)
  const finderC3 = await request(app, 'GET', '/api/leave/lr-c3/affected-sessions', { token: adminToken });
  assert.equal(finderC3.status, 200);
  const s1ForC3 = finderC3.body.sessions.find((s) => s.id === 's1');
  assert.equal(s1ForC3.needsSubstitute, true);
  assert.deepEqual(s1ForC3.suggestions.map((s) => s.coachId), ['c2']);

  // Smart Substitute Finder for c1's leave also flags substituteOnLeave=true!
  const finderC1 = await request(app, 'GET', '/api/leave/lr1/affected-sessions', { token: adminToken });
  const s1ForC1 = finderC1.body.sessions.find((s) => s.id === 's1');
  assert.equal(s1ForC1.substituteOnLeave, true);
  assert.equal(s1ForC1.needsSubstitute, true);

  // Admin directly changes s1's coach to c2 in Sessions page -> substituteCoachId & originalCoachId must be cleared
  const patchRes = await request(app, 'PATCH', '/api/sessions/s1', {
    token: adminToken,
    body: { coachId: 'c2' },
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.session.coachId, 'c2');
  assert.equal(patchRes.body.session.originalCoachId, null);
  assert.equal(patchRes.body.session.substituteCoachId, null);
});

test('Cancelled session rejects substitute assignment and no-available-substitute returns empty suggestions with counts', async () => {
  const prisma = createStatefulPrisma();
  const app = createApp('/api/leave', createLeaveRouter(prisma));
  const adminToken = makeToken({ sub: 'u-admin', email: 'admin@test.com', role: 'ADMIN' });

  // Cancel s1 -> assign-substitute must return 400 INVALID_SESSION_STATUS
  prisma.state.sessions[0].status = 'CANCELLED';
  const cancelRes = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c3' },
  });
  assert.equal(cancelRes.status, 400);
  assert.equal(cancelRes.body.error.code, 'INVALID_SESSION_STATUS');

  // Make c2 and c3 busy during s3 (16:30-18:00) -> 0 eligible substitutes
  prisma.state.sessions.push(
    {
      id: 's-busy-c2',
      batchId: 'b1',
      coachId: 'c2',
      scheduledStart: new Date('2026-12-14T16:30:00+05:30'),
      scheduledEnd: new Date('2026-12-14T18:00:00+05:30'),
      status: 'SCHEDULED',
    },
    {
      id: 's-busy-c3',
      batchId: 'b1',
      coachId: 'c3',
      scheduledStart: new Date('2026-12-14T16:30:00+05:30'),
      scheduledEnd: new Date('2026-12-14T18:00:00+05:30'),
      status: 'SCHEDULED',
    }
  );

  const finderRes = await request(app, 'GET', '/api/leave/lr1/affected-sessions', { token: adminToken });
  assert.equal(finderRes.status, 200);
  const s3 = finderRes.body.sessions.find((s) => s.id === 's3');
  assert.equal(s3.suggestions.length, 0);
  assert.equal(s3.excludedSummary.onLeave, 1);
  assert.equal(s3.excludedSummary.timeClash, 2);
});

test('Payroll Mark Paid recalculates live substitute sessions before locking PAID status', async () => {
  const prisma = createStatefulPrisma();
  const app = createApp('/api/payroll', createPayrollRouter(prisma));
  const adminToken = makeToken({ sub: 'u-admin', email: 'admin@test.com', role: 'ADMIN' });

  const bounds = getIstMonthBounds('2026-12');
  // Pre-existing APPROVED payroll with 0 sessions before c3 completed substitute session
  prisma.state.payrolls.push({
    id: 'pay-c3',
    coachId: 'c3',
    type: 'PER_SESSION',
    periodStart: bounds.periodStart,
    periodEnd: bounds.periodEndDate,
    grossAmount: 0,
    adjustments: 200,
    netAmount: 200,
    status: 'APPROVED',
    snapshot: { completedSessions: 0, regularSessions: 0, substituteSessions: 0 },
    payments: [],
  });

  // c3 completes a substitute session in Dec 2026
  prisma.state.sessions[0].coachId = 'c3';
  prisma.state.sessions[0].originalCoachId = 'c1';
  prisma.state.sessions[0].substituteCoachId = 'c3';
  prisma.state.sessions[0].status = 'COMPLETED';

  const payRes = await request(app, 'PATCH', '/api/payroll/pay-c3/pay', {
    token: adminToken,
    body: { method: 'BANK_TRANSFER' },
  });
  assert.equal(payRes.status, 200);
  assert.equal(payRes.body.payroll.status, 'PAID');
  assert.equal(payRes.body.payroll.grossAmount, 1300);
  assert.equal(payRes.body.payroll.netAmount, 1500);
  assert.equal(payRes.body.payroll.snapshot.substituteSessions, 1);
  assert.equal(payRes.body.payment.amount, 1500);
});
