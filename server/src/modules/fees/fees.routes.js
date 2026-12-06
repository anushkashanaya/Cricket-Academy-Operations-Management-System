import { Router } from 'express';
import { z } from 'zod';
import { store } from '../../data/store.js';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const paymentSchema = z.object({
  feeId: z.string().min(1),
  amount: z.number().positive(),
  method: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'OTHER']),
  reference: z.string().trim().optional(),
  note: z.string().trim().optional(),
});

export function createFeesRouter() {
  const router = Router();

  // GET /api/fees - List fee records
  router.get('/', async (req, res, next) => {
    try {
      const { status, search } = req.query;
      const fees = store.getFees({ status, search });
      return res.json({ fees });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/fees/summary - Summary financial analytics
  router.get('/summary', async (_req, res, next) => {
    try {
      const summary = store.getFeeSummary();
      return res.json({ summary });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/fees/payments - Record a manual fee payment (Admin only)
  router.post('/payments', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
    try {
      const parsed = paymentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Enter a valid payment amount and method.' } });
      }

      const result = store.recordPayment(parsed.data, req.auth);
      return res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
