import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/require-auth.js';

const createPlayerSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required.').max(100),
  lastName: z.string().trim().min(1, 'Last name is required.').max(100),
  dateOfBirth: z.string().optional(),
  guardianName: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().email().max(254).optional().or(z.literal('')),
});

const createEnrollmentSchema = z.object({
  playerId: z.string().trim().min(1),
  packageName: z.string().trim().min(1),
  durationDays: z.coerce.number().int().min(28).max(366).default(90),
  listPrice: z.coerce.number().nonnegative(),
  discountAmount: z.coerce.number().nonnegative().default(0),
  startsAt: z.string().optional(),
});

export function createPlayersRouter(prisma) {
  const router = Router();
  router.use(requireAuth, requireRole('ADMIN'));

  router.get('/', async (req, res, next) => {
    try {
      const q = req.query.q ? String(req.query.q).trim() : '';
      const where = q
        ? {
            OR: [
              { firstName: { contains: q } },
              { lastName: { contains: q } },
              { guardianName: { contains: q } },
              { phone: { contains: q } },
            ],
          }
        : {};

      const players = await prisma.player.findMany({
        where,
        include: {
          batches: { include: { batch: { select: { id: true, name: true } } } },
          enrollments: {
            include: {
              package: { select: { id: true, name: true, durationDays: true } },
              payments: true,
            },
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
        take: 100,
      });

      const enriched = players.map((p) => ({
        ...p,
        enrollments: p.enrollments.map((e) => {
          const billed = Number(e.billedAmount);
          const paid = e.payments.reduce((sum, pay) => sum + Number(pay.amount), 0);
          return {
            ...e,
            billedAmount: billed,
            paidAmount: paid,
            dueAmount: Math.max(0, billed - paid),
          };
        }),
      }));

      res.json({ players: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createPlayerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid player details.' } });
      }

      const player = await prisma.player.create({
        data: {
          firstName: parsed.data.firstName,
          lastName: parsed.data.lastName,
          dateOfBirth: parsed.data.dateOfBirth ? new Date(parsed.data.dateOfBirth) : null,
          guardianName: parsed.data.guardianName || null,
          phone: parsed.data.phone || null,
          email: parsed.data.email || null,
          status: 'ACTIVE',
        },
      });

      res.status(201).json({ player });
    } catch (err) {
      next(err);
    }
  });

  router.post('/enrollments', async (req, res, next) => {
    try {
      const parsed = createEnrollmentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: { code: 'INVALID_INPUT', message: parsed.error.issues[0]?.message ?? 'Invalid enrollment details.' } });
      }

      const { playerId, packageName, durationDays, listPrice, discountAmount } = parsed.data;
      const startsAt = parsed.data.startsAt ? new Date(parsed.data.startsAt) : new Date();
      const expiresAt = new Date(startsAt.getTime() + durationDays * 86400000);
      const billedAmount = Math.max(0, listPrice - discountAmount);

      const enrollment = await prisma.$transaction(async (tx) => {
        const pkg = await tx.package.upsert({
          where: { name: packageName },
          update: {},
          create: {
            name: packageName,
            durationDays,
            listPrice,
            status: 'ACTIVE',
          },
        });

        return tx.enrollment.create({
          data: {
            playerId,
            packageId: pkg.id,
            startsAt,
            expiresAt,
            listPrice,
            discountAmount,
            billedAmount,
            status: 'ACTIVE',
          },
          include: {
            package: true,
          },
        });
      });

      res.status(201).json({ enrollment });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
