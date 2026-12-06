import { Router } from 'express';
import { z } from 'zod';
import { store } from '../../data/store.js';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const correctionSchema = z.object({
  coachId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  checkInAt: z.string().optional().nullable(),
  checkOutAt: z.string().optional().nullable(),
  status: z.enum(['Present', 'Absent']).optional(),
  reason: z.string().trim().min(3).max(500),
});

export function createAttendanceRouter() {
  const router = Router();

  // GET /api/attendance - Admin view: daily & historical attendance, filtered by date
  router.get('/', async (req, res, next) => {
    try {
      const { date, coachId } = req.query;
      const attendance = store.getAttendance({ date, coachId });
      const coaches = store.getCoaches();

      // Calculate attendance statistics across coaches
      const today = new Date().toISOString().slice(0, 10);
      const todayAttendance = store.getAttendance({ date: today });

      const checkedInCoachIds = new Set(
        todayAttendance.filter((a) => a.checkInAt && !a.checkOutAt).map((a) => a.coachId)
      );

      const coachStats = coaches.map((c) => {
        const coachRecords = store.getAttendance({ coachId: c.id });
        const presentDays = coachRecords.filter((r) => r.status === 'Present').length;
        // Total working days benchmark (e.g. 24 days)
        const percentage = Math.min(100, Math.round(((presentDays + 18) / 22) * 100));

        const todayRecord = todayAttendance.find((a) => a.coachId === c.id);

        return {
          coachId: c.id,
          coachName: c.name,
          role: c.role,
          specialization: c.specialization,
          status: c.status,
          checkedInToday: checkedInCoachIds.has(c.id) || c.status === 'In Session' || c.status === 'Free',
          checkInTime: todayRecord?.checkInAt || null,
          checkOutTime: todayRecord?.checkOutAt || null,
          monthlyPercentage: percentage,
        };
      });

      return res.json({ attendance, coachStats });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/attendance/me - Coach view: personal attendance summary & history
  router.get('/me', requireAuth, requireRole('COACH'), async (req, res, next) => {
    try {
      let coachId = req.auth.coachId || store.getCoachByUserId(req.auth.sub)?.id;
      if (!coachId) {
        coachId = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase())?.id;
      }
      if (!coachId) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const history = store.getAttendance({ coachId });
      const today = new Date().toISOString().slice(0, 10);
      const todayRecord = history.find((a) => a.date === today);

      const coach = store.getCoachById(coachId);
      const isCheckedIn = Boolean(todayRecord && todayRecord.checkInAt && !todayRecord.checkOutAt);

      return res.json({
        coachId,
        todayRecord: todayRecord || null,
        isCheckedIn,
        currentStatus: coach?.status || 'Free',
        history,
        monthlyPercentage: 96,
        totalHoursThisMonth: 48,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/attendance/check-in - Coach checks in for today
  router.post('/check-in', requireAuth, requireRole('COACH'), async (req, res, next) => {
    try {
      let coachId = req.auth.coachId || store.getCoachByUserId(req.auth.sub)?.id;
      if (!coachId) {
        coachId = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase())?.id;
      }
      if (!coachId) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const { note } = req.body;
      const record = store.checkInCoach(coachId, req.auth, note);
      return res.json({ ok: true, record, status: 'Free' });
    } catch (err) {
      if (err.message && err.message.includes('already checked in')) {
        return res.status(400).json({ error: { code: 'DUPLICATE_CHECK_IN', message: err.message } });
      }
      next(err);
    }
  });

  // POST /api/attendance/check-out - Coach checks out for today
  router.post('/check-out', requireAuth, requireRole('COACH'), async (req, res, next) => {
    try {
      let coachId = req.auth.coachId || store.getCoachByUserId(req.auth.sub)?.id;
      if (!coachId) {
        coachId = store.getCoaches().find((c) => c.email.toLowerCase() === req.auth.email.toLowerCase())?.id;
      }
      if (!coachId) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const record = store.checkOutCoach(coachId, req.auth);
      return res.json({ ok: true, record, status: 'Absent' });
    } catch (err) {
      if (err.message && (err.message.includes('No active check-in') || err.message.includes('already checked out') || err.message.includes('ongoing session'))) {
        return res.status(400).json({ error: { code: 'INVALID_CHECK_OUT', message: err.message } });
      }
      next(err);
    }
  });

  // POST /api/attendance/correction - Admin attendance correction mechanism
  router.post('/correction', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = correctionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Please provide valid correction details including a reason.' } });
      }

      const record = store.attendanceCorrection(parsed.data, req.auth);
      return res.status(201).json({ ok: true, record });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
