import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

export function createAnalyticsRouter(prisma) {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get('/overview', async (_req, res, next) => {
    try {
      const now = new Date();
      const dayStart = new Date(now);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(now);
      dayEnd.setHours(23, 59, 59, 999);
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

      const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
      const sevenDaysAgo = new Date(dayStart.getTime() - 6 * 86400000);

      const [
        activePlayers,
        todaySessions,
        pendingLeaveRequests,
        enrollments,
        monthPayments,
        recentPayments,
        recentAttendance,
        sessionsByStatus,
      ] = await Promise.all([
        prisma.player.count({ where: { status: 'ACTIVE' } }),
        prisma.session.count({ where: { scheduledStart: { gte: dayStart, lte: dayEnd } } }),
        prisma.leaveRequest.count({ where: { status: 'PENDING' } }),
        prisma.enrollment.findMany({
          where: { status: 'ACTIVE' },
          include: { payments: true },
        }),
        prisma.playerPayment.aggregate({
          where: { paidAt: { gte: monthStart } },
          _sum: { amount: true },
        }),
        prisma.playerPayment.findMany({
          where: { paidAt: { gte: sixMonthsAgo } },
          select: { amount: true, paidAt: true },
        }),
        prisma.coachAttendance.findMany({
          where: { checkInAt: { gte: sevenDaysAgo } },
          select: { checkInAt: true, checkOutAt: true },
        }),
        prisma.session.groupBy({
          by: ['status'],
          _count: { _all: true },
        }),
      ]);

      const in7Days = new Date(now.getTime() + 7 * 86400000);
      const in30Days = new Date(now.getTime() + 30 * 86400000);

      let renewalsDue7 = 0;
      let renewalsDue30 = 0;
      let overdueFees = 0;

      for (const e of enrollments) {
        const billed = Number(e.billedAmount);
        const paid = e.payments.reduce((s, p) => s + Number(p.amount), 0);
        const due = Math.max(0, billed - paid);
        if (due > 0 && e.expiresAt < now) overdueFees += due;
        if (e.expiresAt >= now && e.expiresAt <= in7Days) renewalsDue7 += 1;
        if (e.expiresAt >= now && e.expiresAt <= in30Days) renewalsDue30 += 1;
      }

      // Build 6-month revenue chart series
      const revenueMap = new Map();
      for (let i = 5; i >= 0; i -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        revenueMap.set(key, {
          month: key,
          label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
          amount: 0,
        });
      }
      for (const p of recentPayments) {
        const d = new Date(p.paidAt);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (revenueMap.has(key)) {
          revenueMap.get(key).amount += Number(p.amount);
        }
      }

      // Build 7-day coach attendance chart series
      const attMap = new Map();
      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date(dayStart.getTime() - i * 86400000);
        const key = d.toISOString().slice(0, 10);
        attMap.set(key, {
          date: key,
          label: d.toLocaleDateString('en-US', { weekday: 'short' }),
          count: 0,
        });
      }
      for (const a of recentAttendance) {
        if (!a.checkInAt) continue;
        const key = new Date(a.checkInAt).toISOString().slice(0, 10);
        if (attMap.has(key)) {
          attMap.get(key).count += 1;
        }
      }

      res.json({
        activePlayers,
        todaySessions,
        pendingLeaveRequests,
        renewalsDue7,
        renewalsDue30,
        overdueFees,
        collectedThisMonth: Number(monthPayments._sum.amount ?? 0),
        revenueSeries: Array.from(revenueMap.values()),
        attendanceSeries: Array.from(attMap.values()),
        sessionStatusCounts: sessionsByStatus.map((s) => ({ status: s.status, count: s._count._all })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
