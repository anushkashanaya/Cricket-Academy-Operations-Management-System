import { Router } from 'express';
import { store } from '../../data/store.js';
import { requireAuth } from '../../middleware/require-auth.js';

export function createNotificationsRouter() {
  const router = Router();

  // GET /api/notifications - Get notifications for authenticated user/role
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const notifications = store.getNotifications(req.auth.sub, req.auth.role);
      const unreadCount = notifications.filter((n) => !n.readAt).length;
      return res.json({ notifications, unreadCount });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /api/notifications/:id/read - Mark one notification as read
  router.patch('/:id/read', requireAuth, async (req, res, next) => {
    try {
      const notification = store.markNotificationRead(req.params.id);
      return res.json({ notification });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/notifications/read-all - Mark all notifications as read
  router.post('/read-all', requireAuth, async (req, res, next) => {
    try {
      store.markAllNotificationsRead(req.auth.sub, req.auth.role);
      return res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
