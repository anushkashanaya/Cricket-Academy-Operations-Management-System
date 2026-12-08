import { Router } from 'express';
import { requireAuth } from '../../middleware/require-auth.js';

export function createNotificationsRouter(prisma) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const notifications = await prisma.notification.findMany({
        where: { userId: req.auth.sub },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      res.json({ notifications });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/read-all', async (req, res, next) => {
    try {
      await prisma.notification.updateMany({
        where: { userId: req.auth.sub, readAt: null },
        data: { readAt: new Date() },
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id/read', async (req, res, next) => {
    try {
      const updated = await prisma.notification.updateMany({
        where: { id: req.params.id, userId: req.auth.sub },
        data: { readAt: new Date() },
      });
      if (!updated.count) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Notification not found.' } });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
