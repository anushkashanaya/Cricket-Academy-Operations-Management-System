import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

export function createActivityRouter(prisma) {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get('/', async (_req, res, next) => {
    try {
      const logs = await prisma.auditLog.findMany({
        include: {
          actor: { select: { id: true, email: true, role: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      res.json({ logs });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
