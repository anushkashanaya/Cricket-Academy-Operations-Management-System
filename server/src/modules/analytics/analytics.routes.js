import { Router } from 'express';
import { store } from '../../data/store.js';

export function createAnalyticsRouter() {
  const router = Router();

  // GET /api/analytics/overview - Academy Overview metrics, trends, and today's activity
  router.get('/overview', async (_req, res, next) => {
    try {
      const overview = store.getAdminOverview();
      return res.json({ overview });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
