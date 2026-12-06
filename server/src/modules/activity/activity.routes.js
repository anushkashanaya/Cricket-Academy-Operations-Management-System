import { Router } from 'express';
import { store } from '../../data/store.js';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

export function createActivityRouter() {
  const router = Router();

  // GET /api/activity-logs - Admin view of chronological operations audit log
  router.get('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const { category, search } = req.query;
      const logs = store.getActivityLogs({ category, search });
      return res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
