import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { createAuthRouter } from '../src/modules/auth/auth.routes.js';
import { createCoachesRouter } from '../src/modules/coaches/coaches.routes.js';
import { createSessionsRouter } from '../src/modules/sessions/sessions.routes.js';
import { createPayrollRouter, calculateCoachPayrollData } from '../src/modules/payroll/payroll.routes.js';
import { createLeaveRouter } from '../src/modules/leave/leave.routes.js';
import { createNotificationsRouter } from '../src/modules/notifications/notifications.routes.js';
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

function createAppWithRouter(mountPath, router) {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(mountPath, router);
  return app;
}

// 1. Demo login disabled by default
test('Demo login is disabled when DEMO_MODE is unset or false', async () => {
  delete process.env.DEMO_MODE;
  const mockPrisma = {
    user: { findUnique: async () => null },
  };
  const app = createAppWithRouter('/api/auth', createAuthRouter(mockPrisma));
  const res = await request(app, 'POST', '/api/auth/login', {
    body: { email: 'admin@rxcricket.local', password: 'AdminDemo123!' },
  });
  assert.equal(res.status, 401);
});

// 2. Demo login only works when explicitly enabled and correctly scoped
test('Demo login only works when DEMO_MODE=true and env password matches', async () => {
  process.env.DEMO_MODE = 'true';
  process.env.ADMIN_PASSWORD = 'ScopedTestPassword!';
  const mockPrisma = {
    user: { findUnique: async () => null },
  };
  const app = createAppWithRouter('/api/auth', createAuthRouter(mockPrisma));

  const badRes = await request(app, 'POST', '/api/auth/login', {
    body: { email: 'admin@rxcricket.local', password: 'AdminDemo123!' },
  });
  assert.equal(badRes.status, 401);

  const okRes = await request(app, 'POST', '/api/auth/login', {
    body: { email: 'admin@rxcricket.local', password: 'ScopedTestPassword!' },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.user.role, 'ADMIN');

  delete process.env.DEMO_MODE;
  delete process.env.ADMIN_PASSWORD;
});

// 3. Unauthorized coach detail/workload access is rejected
test('Unauthenticated and non-admin coach workload/detail access is rejected', async () => {
  const mockPrisma = {
    coach: { findUnique: async () => ({ id: 'c1', userId: 'u1', firstName: 'A', lastName: 'B', status: 'ACTIVE', rates: [], batchAssignments: [], attendance: [], sessions: [] }) },
  };
  const app = createAppWithRouter('/api/coaches', createCoachesRouter(mockPrisma));

  const unauthWorkload = await request(app, 'GET', '/api/coaches/workload/overview');
  assert.equal(unauthWorkload.status, 401);

  const coachToken = makeToken({ sub: 'u2', email: 'c2@test.com', role: 'COACH' });
  const coachWorkload = await request(app, 'GET', '/api/coaches/workload/overview', { token: coachToken });
  assert.equal(coachWorkload.status, 403);

  const otherDetail = await request(app, 'GET', '/api/coaches/c1', { token: coachToken });
  assert.equal(otherDetail.status, 403);
});

// 4. Coach cannot edit another coach's profile or salary
test('Coach cannot edit another coach profile or own salary', async () => {
  const mockPrisma = {
    coach: {
      findUnique: async ({ where }) => {
        if (where.id === 'c1') return { id: 'c1', userId: 'u1', firstName: 'A', lastName: 'B', status: 'ACTIVE' };
        if (where.id === 'c2') return { id: 'c2', userId: 'u2', firstName: 'C', lastName: 'D', status: 'ACTIVE' };
        return null;
      },
    },
  };
  const app = createAppWithRouter('/api/coaches', createCoachesRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u2', email: 'c2@test.com', role: 'COACH' });

  const editOther = await request(app, 'PATCH', '/api/coaches/c1/profile', {
    token: coachToken,
    body: { phone: '9999999999' },
  });
  assert.equal(editOther.status, 403);

  const editOwnSalary = await request(app, 'PATCH', '/api/coaches/c2/profile', {
    token: coachToken,
    body: { payRate: 50000, compensationType: 'MONTHLY_SALARY' },
  });
  assert.equal(editOwnSalary.status, 403);

  const adminEndpoint = await request(app, 'PATCH', '/api/coaches/c2/pay-rate', {
    token: coachToken,
    body: { payRate: 50000, compensationType: 'MONTHLY_SALARY' },
  });
  assert.equal(adminEndpoint.status, 403);
});

// 5, 6, 7. Future session, cancelled session, and missing check-in cannot be completed
test('Session completion rejects future, cancelled, and unchecked-in sessions', async () => {
  const futureDate = new Date(Date.now() + 3600_000);
  const pastDate = new Date(Date.now() - 3600_000);
  let currentSession = null;
  let hasCheckIn = false;

  const mockPrisma = {
    coach: { findUnique: async () => ({ id: 'c1' }) },
    session: {
      findUnique: async () => currentSession,
      update: async ({ data }) => ({ ...currentSession, ...data, batch: { id: 'b1', name: 'U14' }, coach: { id: 'c1', userId: 'u1', firstName: 'A', lastName: 'B' } }),
    },
    coachAttendance: {
      findFirst: async () => (hasCheckIn ? { id: 'att1' } : null),
    },
  };

  const app = createAppWithRouter('/api/sessions', createSessionsRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u1', email: 'c1@test.com', role: 'COACH' });

  // Future session
  currentSession = { id: 's1', coachId: 'c1', substituteCoachId: null, status: 'SCHEDULED', scheduledStart: futureDate, scheduledEnd: new Date(futureDate.getTime() + 3600_000), batch: { name: 'U14' }, coach: { id: 'c1', userId: 'u1' } };
  const futureRes = await request(app, 'PATCH', '/api/sessions/s1', { token: coachToken, body: { status: 'COMPLETED' } });
  assert.equal(futureRes.status, 400);
  assert.equal(futureRes.body.error.code, 'FUTURE_SESSION');

  // Cancelled session
  currentSession = { ...currentSession, status: 'CANCELLED', scheduledStart: pastDate };
  const cancelRes = await request(app, 'PATCH', '/api/sessions/s1', { token: coachToken, body: { status: 'COMPLETED' } });
  assert.equal(cancelRes.status, 400);
  assert.equal(cancelRes.body.error.code, 'SESSION_CANCELLED');

  // Missing check-in
  currentSession = { ...currentSession, status: 'SCHEDULED', scheduledStart: pastDate };
  hasCheckIn = false;
  const noCheckInRes = await request(app, 'PATCH', '/api/sessions/s1', { token: coachToken, body: { status: 'COMPLETED' } });
  assert.equal(noCheckInRes.status, 400);
  assert.equal(noCheckInRes.body.error.code, 'CHECKIN_REQUIRED');

  // Valid completion with check-in
  hasCheckIn = true;
  const okRes = await request(app, 'PATCH', '/api/sessions/s1', { token: coachToken, body: { status: 'COMPLETED' } });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.session.status, 'COMPLETED');
});

// 8, 9, 10. Payroll calculation: monthly, per-session, and substitute credit
test('Payroll calculates monthly, per-session, and substitute credits accurately', async () => {
  const bounds = getIstMonthBounds('2026-12');
  const sessions = [
    { id: 's1', substituteCoachId: null, scheduledStart: new Date('2026-12-05T10:00:00Z') },
    { id: 's2', substituteCoachId: 'c1', scheduledStart: new Date('2026-12-06T10:00:00Z') },
    { id: 's2', substituteCoachId: 'c1', scheduledStart: new Date('2026-12-06T10:00:00Z') }, // duplicate guard
  ];
  const mockPrisma = {
    compensationRate: { findFirst: async () => null },
    session: { findMany: async () => sessions },
  };

  const perSession = await calculateCoachPayrollData(mockPrisma, { id: 'c1', compensationType: 'PER_SESSION', payRate: 1000 }, bounds);
  assert.equal(perSession.completedSessions, 2);
  assert.equal(perSession.substituteSessions, 1);
  assert.equal(perSession.grossAmount, 2000);

  const monthly = await calculateCoachPayrollData(mockPrisma, { id: 'c1', compensationType: 'MONTHLY_SALARY', payRate: 30000 }, bounds);
  assert.equal(monthly.grossAmount, 30000);
});

// 11. Payroll cannot be paid twice
test('Payroll cannot be paid twice', async () => {
  const mockPrisma = {
    $transaction: async (fn) => fn({
      payroll: {
        findUnique: async () => ({ id: 'p1', status: 'PAID', coach: { id: 'c1', userId: 'u1' } }),
      },
    }),
  };
  const app = createAppWithRouter('/api/payroll', createPayrollRouter(mockPrisma));
  const adminToken = makeToken({ sub: 'a1', email: 'admin@test.com', role: 'ADMIN' });
  const res = await request(app, 'PATCH', '/api/payroll/p1/pay', { token: adminToken, body: { method: 'UPI' } });
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'ALREADY_PAID');
});

// 12. Substitute cannot be assigned for unapproved leave
test('Substitute cannot be assigned unless leave is APPROVED', async () => {
  const mockPrisma = {
    $transaction: async (fn) => fn({
      session: {
        findUnique: async () => ({
          id: 's1',
          coachId: 'c1',
          originalCoachId: null,
          status: 'SCHEDULED',
          scheduledStart: new Date('2026-12-10T10:00:00Z'),
          scheduledEnd: new Date('2026-12-10T11:00:00Z'),
          batch: { name: 'U14' },
        }),
      },
      leaveRequest: {
        findFirst: async () => null, // No approved leave
      },
    }),
  };
  const app = createAppWithRouter('/api/leave', createLeaveRouter(mockPrisma));
  const adminToken = makeToken({ sub: 'a1', email: 'admin@test.com', role: 'ADMIN' });
  const res = await request(app, 'POST', '/api/leave/sessions/s1/assign-substitute', {
    token: adminToken,
    body: { substituteCoachId: 'c2' },
  });
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'LEAVE_NOT_APPROVED');
});

// 13. Notification mark-all-read uses PATCH and persists
test('Notification mark-all-read uses PATCH and updates unread notifications', async () => {
  let updatedWhere = null;
  const mockPrisma = {
    notification: {
      updateMany: async ({ where }) => {
        updatedWhere = where;
        return { count: 3 };
      },
    },
  };
  const app = createAppWithRouter('/api/notifications', createNotificationsRouter(mockPrisma));
  const token = makeToken({ sub: 'u1', email: 'u1@test.com', role: 'COACH' });

  const postRes = await request(app, 'POST', '/api/notifications/read-all', { token });
  assert.equal(postRes.status, 404);

  const patchRes = await request(app, 'PATCH', '/api/notifications/read-all', { token });
  assert.equal(patchRes.status, 200);
  assert.equal(updatedWhere.userId, 'u1');
  assert.equal(updatedWhere.readAt, null);
});

import { createFeesRouter } from '../src/modules/fees/fees.routes.js';
import { createProfileRouter } from '../src/modules/profile/profile.routes.js';
import bcrypt from 'bcryptjs';

// 14. Fee payment recording & PDF receipt generation
test('Fee payment records payment, blocks overpayment, and generates valid PDF receipt', async () => {
  const createdPayments = [];
  const enrollmentData = {
    id: 'enr-1',
    billedAmount: 12000,
    expiresAt: new Date(Date.now() + 86400000),
    createdAt: new Date(),
    player: { id: 'p1', firstName: 'Aarav', lastName: 'Sharma', guardianName: 'Ramesh', phone: '9820111223', batches: [] },
    package: { id: 'pkg1', name: 'U-14 Quarterly' },
    payments: createdPayments,
  };

  const mockPrisma = {
    enrollment: {
      findMany: async () => [enrollmentData],
      findUnique: async () => enrollmentData,
    },
    playerPayment: {
      findUnique: async ({ where }) => {
        if (where.id === 'pay-1') {
          return { ...createdPayments[0], enrollment: enrollmentData };
        }
        return null;
      },
    },
    $transaction: async (fn) => fn({
      playerPayment: {
        findUnique: async () => null,
        create: async ({ data }) => {
          const p = { id: 'pay-1', ...data, paidAt: new Date(), reversals: [] };
          createdPayments.push(p);
          return p;
        },
      },
      enrollment: { findUnique: async () => enrollmentData },
      auditLog: { create: async () => ({}) },
    }),
  };

  const app = createAppWithRouter('/api/fees', createFeesRouter(mockPrisma));
  const adminToken = makeToken({ sub: 'a1', email: 'admin@test.com', role: 'ADMIN' });

  // Overpayment blocked
  const overRes = await request(app, 'POST', '/api/fees/payments', {
    token: adminToken,
    body: { enrollmentId: 'enr-1', amount: 15000, method: 'UPI' },
  });
  assert.equal(overRes.status, 400);
  assert.equal(overRes.body.error.code, 'OVERPAYMENT');

  // Valid payment recorded
  const payRes = await request(app, 'POST', '/api/fees/payments', {
    token: adminToken,
    body: { enrollmentId: 'enr-1', amount: 6000, method: 'UPI', reference: 'UPI-123' },
  });
  assert.equal(payRes.status, 201);
  assert.equal(payRes.body.feeRecord.dueAmount, 6000);
  assert.equal(payRes.body.feeRecord.status, 'PARTIAL');

  // PDF receipt endpoint returns %PDF-1.4
  const server = app.listen(0);
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address();
  try {
    const pdfRes = await fetch(`http://127.0.0.1:${port}/api/fees/payments/pay-1/receipt`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const buf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(buf.toString('utf8', 0, 8).startsWith('%PDF-1.4'));
  } finally {
    await new Promise((r) => server.close(r));
  }
});

// 15. Leave types (SICK) and Smart Substitute Finder ranking
test('Leave supports SICK type and Smart Substitute Finder ranks least busy eligible coach', async () => {
  const mockPrisma = {
    coach: {
      findUnique: async () => ({ id: 'c1', firstName: 'Orig', lastName: 'Coach', status: 'ACTIVE' }),
      findMany: async () => [
        { id: 'c2', firstName: 'Busy', lastName: 'Coach', specialization: 'Pace', batchAssignments: [] },
        { id: 'c3', firstName: 'Free', lastName: 'Coach', specialization: 'Batting', batchAssignments: [{ batchId: 'b1' }] },
      ],
    },
    leaveRequest: {
      findFirst: async ({ where }) => {
        if (where?.coachId === 'c1' && where?.status?.in) return null;
        return null;
      },
      findUnique: async () => ({
        id: 'lr1',
        coachId: 'c1',
        type: 'SICK',
        startsAt: new Date('2026-12-10T00:00:00+05:30'),
        endsAt: new Date('2026-12-10T23:59:59+05:30'),
        status: 'APPROVED',
        coach: { id: 'c1', firstName: 'Orig', lastName: 'Coach' },
      }),
      create: async ({ data }) => ({ id: 'lr1', ...data }),
    },
    session: {
      findMany: async () => ([{
        id: 's1',
        batchId: 'b1',
        coachId: 'c1',
        substituteCoachId: null,
        scheduledStart: new Date('2026-12-10T16:00:00+05:30'),
        scheduledEnd: new Date('2026-12-10T17:30:00+05:30'),
        status: 'SCHEDULED',
        batch: { id: 'b1', name: 'U-14', sport: { name: 'Cricket' } },
      }]),
      findFirst: async () => null,
      count: async ({ where }) => (where.coachId === 'c2' ? 3 : 0),
    },
    user: { findMany: async () => [] },
  };

  const app = createAppWithRouter('/api/leave', createLeaveRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u1', email: 'c1@test.com', role: 'COACH' });
  const adminToken = makeToken({ sub: 'a1', email: 'admin@test.com', role: 'ADMIN' });

  const submitRes = await request(app, 'POST', '/api/leave', {
    token: coachToken,
    body: { type: 'SICK', startsAt: '2026-12-10', endsAt: '2026-12-10', reason: 'Fever and rest needed' },
  });
  assert.equal(submitRes.status, 201);
  assert.equal(submitRes.body.leave.type, 'SICK');
  assert.equal(submitRes.body.affectedSessions.length, 1);

  const finderRes = await request(app, 'GET', '/api/leave/lr1/affected-sessions', { token: adminToken });
  assert.equal(finderRes.status, 200);
  assert.equal(finderRes.body.sessions[0].suggestions[0].coachId, 'c3');
});

// 16. Session completion requires player attendance when batch has players
test('Session completion requires player attendance to be recorded first', async () => {
  const pastDate = new Date(Date.now() - 3600_000);
  let recordedCount = 0;

  const mockPrisma = {
    coach: { findUnique: async () => ({ id: 'c1' }) },
    session: {
      findUnique: async () => ({
        id: 's1',
        batchId: 'b1',
        coachId: 'c1',
        substituteCoachId: null,
        status: 'SCHEDULED',
        scheduledStart: pastDate,
        scheduledEnd: new Date(pastDate.getTime() + 3600_000),
        batch: { name: 'U14' },
        coach: { id: 'c1', userId: 'u1' },
      }),
      update: async ({ data }) => ({ id: 's1', ...data, batch: { id: 'b1', name: 'U14' }, coach: { id: 'c1', userId: 'u1', firstName: 'A', lastName: 'B' } }),
    },
    coachAttendance: { findFirst: async () => ({ id: 'att1' }) },
    batchPlayer: {
      count: async () => 2,
      findMany: async () => [{ playerId: 'p1' }, { playerId: 'p2' }],
    },
    sessionAttendance: {
      count: async () => recordedCount,
    },
    $transaction: async (fn) => fn({
      sessionAttendance: {
        upsert: async () => { recordedCount += 1; },
      },
    }),
  };

  const app = createAppWithRouter('/api/sessions', createSessionsRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u1', email: 'c1@test.com', role: 'COACH' });

  const blockedRes = await request(app, 'PATCH', '/api/sessions/s1', {
    token: coachToken,
    body: { status: 'COMPLETED' },
  });
  assert.equal(blockedRes.status, 400);
  assert.equal(blockedRes.body.error.code, 'PLAYER_ATTENDANCE_REQUIRED');

  const attRes = await request(app, 'PUT', '/api/sessions/s1/attendance', {
    token: coachToken,
    body: {
      records: [
        { playerId: 'p1', status: 'PRESENT' },
        { playerId: 'p2', status: 'ABSENT' },
      ],
    },
  });
  assert.equal(attRes.status, 200);
  assert.equal(attRes.body.summary.present, 1);
  assert.equal(attRes.body.summary.absent, 1);

  const okRes = await request(app, 'PATCH', '/api/sessions/s1', {
    token: coachToken,
    body: { status: 'COMPLETED' },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.body.session.status, 'COMPLETED');
});

// 17. Profile password change preserves session & blocks coach salary tampering
test('Profile password change preserves session and blocks coach payRate tampering', async () => {
  const oldHash = await bcrypt.hash('OldPassword123!', 4);
  const mockPrisma = {
    user: {
      findUnique: async () => ({ id: 'u1', passwordHash: oldHash, status: 'ACTIVE' }),
    },
    $transaction: async (fn) => fn({
      user: { update: async () => ({}) },
      auditLog: { create: async () => ({}) },
    }),
  };

  const app = createAppWithRouter('/api/profile', createProfileRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u1', email: 'c1@test.com', role: 'COACH' });

  const tamperRes = await request(app, 'PATCH', '/api/profile', {
    token: coachToken,
    body: { displayName: 'Coach Test', email: 'c1@test.com', payRate: 99999 },
  });
  assert.equal(tamperRes.status, 403);
  assert.equal(tamperRes.body.error.code, 'FORBIDDEN_FIELD');

  const pwRes = await request(app, 'PATCH', '/api/profile/password', {
    token: coachToken,
    body: { currentPassword: 'OldPassword123!', newPassword: 'NewPassword123!', confirmPassword: 'NewPassword123!' },
  });
  assert.equal(pwRes.status, 200);
  assert.match(pwRes.body.message, /session remains active/i);
});

// 18. Profile avatar upload validates type/magic bytes and persists URL path
test('Profile avatar upload rejects invalid files and accepts valid PNG image', async () => {
  let savedAvatarUrl = null;
  const mockPrisma = {
    user: {
      findUnique: async () => ({ id: 'u-test-avatar', avatarUrl: null }),
      update: async ({ data }) => {
        savedAvatarUrl = data.avatarUrl;
        return {
          id: 'u-test-avatar',
          email: 'c1@test.com',
          role: 'COACH',
          displayName: 'Coach Test',
          avatarUrl: data.avatarUrl,
          status: 'ACTIVE',
          createdAt: new Date('2026-11-23T04:30:00Z'),
          coach: null,
        };
      },
    },
  };

  const app = createAppWithRouter('/api/profile', createProfileRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u-test-avatar', email: 'c1@test.com', role: 'COACH' });

  const badMime = await request(app, 'POST', '/api/profile/avatar', {
    token: coachToken,
    body: { mimeType: 'application/pdf', dataBase64: Buffer.from('%PDF-1.4').toString('base64') },
  });
  assert.equal(badMime.status, 400);
  assert.equal(badMime.body.error.code, 'INVALID_IMAGE_TYPE');

  const badMagic = await request(app, 'POST', '/api/profile/avatar', {
    token: coachToken,
    body: { mimeType: 'image/png', dataBase64: Buffer.from('not-actually-a-png-file').toString('base64') },
  });
  assert.equal(badMagic.status, 400);
  assert.equal(badMagic.body.error.code, 'INVALID_IMAGE_CONTENT');

  // Valid minimal PNG header + bytes
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const okRes = await request(app, 'POST', '/api/profile/avatar', {
    token: coachToken,
    body: { mimeType: 'image/png', dataBase64: pngBytes.toString('base64') },
  });
  assert.equal(okRes.status, 200);
  assert.ok(savedAvatarUrl.startsWith('/api/uploads/avatars/u-test-avatar-'));

  // Clean up test file from uploads/avatars
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const dir = fileURLToPath(new URL('../uploads/avatars', import.meta.url));
  await fs.unlink(path.join(dir, path.basename(savedAvatarUrl))).catch(() => {});
});

// 19. Session Notes: validation, ownership, 404, save & update persistence
test('Session notes enforce ownership, non-empty validation, 404, and update persistence', async () => {
  const notesStore = new Map();
  const mockPrisma = {
    coach: {
      findUnique: async ({ where }) => (where.userId === 'u1' ? { id: 'c1' } : { id: 'c2' }),
    },
    session: {
      findUnique: async ({ where }) => {
        if (where.id === 's1') return { id: 's1', coachId: 'c1', substituteCoachId: null, status: 'SCHEDULED' };
        return null;
      },
    },
    sessionNote: {
      findUnique: async ({ where }) => {
        const key = `${where.sessionId_coachId.sessionId}:${where.sessionId_coachId.coachId}`;
        return notesStore.get(key) ?? null;
      },
      upsert: async ({ where, update, create }) => {
        const key = `${where.sessionId_coachId.sessionId}:${where.sessionId_coachId.coachId}`;
        const existing = notesStore.get(key);
        const record = existing
          ? { ...existing, ...update, updatedAt: new Date() }
          : { id: 'sn1', ...create, createdAt: new Date(), updatedAt: new Date() };
        notesStore.set(key, record);
        return record;
      },
    },
  };

  const app = createAppWithRouter('/api/sessions', createSessionsRouter(mockPrisma));
  const ownerToken = makeToken({ sub: 'u1', email: 'c1@test.com', role: 'COACH' });
  const otherToken = makeToken({ sub: 'u2', email: 'c2@test.com', role: 'COACH' });

  // Empty note rejected
  const emptyRes = await request(app, 'PUT', '/api/sessions/s1/notes', {
    token: ownerToken,
    body: { content: '   ' },
  });
  assert.equal(emptyRes.status, 400);

  // Invalid session ID rejected with 404
  const notFoundRes = await request(app, 'PUT', '/api/sessions/missing-id/notes', {
    token: ownerToken,
    body: { content: 'Drills covered' },
  });
  assert.equal(notFoundRes.status, 404);

  // Other coach blocked with 403
  const forbiddenPut = await request(app, 'PUT', '/api/sessions/s1/notes', {
    token: otherToken,
    body: { content: 'Unauthorized edit' },
  });
  assert.equal(forbiddenPut.status, 403);

  const forbiddenGet = await request(app, 'GET', '/api/sessions/s1/notes', { token: otherToken });
  assert.equal(forbiddenGet.status, 403);

  // Owner saves and updates note
  const saveRes = await request(app, 'PUT', '/api/sessions/s1/notes', {
    token: ownerToken,
    body: { content: 'Focused on front-foot defence.' },
  });
  assert.equal(saveRes.status, 200);
  assert.equal(saveRes.body.note.content, 'Focused on front-foot defence.');

  const updateRes = await request(app, 'PUT', '/api/sessions/s1/notes', {
    token: ownerToken,
    body: { content: 'Updated: front-foot defence + yorker drills.' },
  });
  assert.equal(updateRes.status, 200);

  const getRes = await request(app, 'GET', '/api/sessions/s1/notes', { token: ownerToken });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.note.content, 'Updated: front-foot defence + yorker drills.');
});

// 20. Upcoming sessions filter excludes past-ended, completed, and cancelled sessions
test('GET /api/sessions?upcoming=true passes scheduledEnd > now and active status filter', async () => {
  let capturedWhere = null;
  const mockPrisma = {
    coach: { findUnique: async () => ({ id: 'c1' }) },
    session: {
      findMany: async ({ where }) => {
        capturedWhere = where;
        return [
          {
            id: 's-future',
            coachId: 'c1',
            status: 'SCHEDULED',
            scheduledStart: new Date(Date.now() + 3600_000),
            scheduledEnd: new Date(Date.now() + 7200_000),
            notes: [],
          },
        ];
      },
    },
    sessionNote: {},
  };

  const app = createAppWithRouter('/api/sessions', createSessionsRouter(mockPrisma));
  const coachToken = makeToken({ sub: 'u1', email: 'c1@test.com', role: 'COACH' });
  const res = await request(app, 'GET', '/api/sessions?upcoming=true', { token: coachToken });
  assert.equal(res.status, 200);
  assert.deepEqual(capturedWhere.status.in, ['SCHEDULED', 'RESCHEDULED']);
  assert.ok(capturedWhere.scheduledEnd.gt instanceof Date);
  assert.deepEqual(capturedWhere.OR, [{ coachId: 'c1' }, { substituteCoachId: 'c1' }]);
  assert.equal(res.body.sessions.length, 1);
});
