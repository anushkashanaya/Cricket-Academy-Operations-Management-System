import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { store } from '../../data/store.js';
import { getAuthToken } from '../../middleware/require-auth.js';

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});

const cookieOptions = (maxAge) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/api',
  maxAge,
});

function formatDateOnly(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return null;
}

export function buildTokenPayload(user) {
  return {
    sub: user.id,
    email: user.email,
    role: user.role,
    displayName: user.displayName,
    coachId: user.coachId || null,
  };
}

export function signAuthToken(user) {
  return jwt.sign(buildTokenPayload(user), process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN ?? '24h',
  });
}

export function getAuthCookieOptions(maxAge = 24 * 60 * 60 * 1000) {
  return cookieOptions(maxAge);
}

export function formatDbUserToPublic(dbUser, coachStatus = null) {
  const coachName = dbUser.coach
    ? `${dbUser.coach.firstName} ${dbUser.coach.lastName}`.trim()
    : null;
  return {
    id: dbUser.id,
    email: dbUser.email,
    role: dbUser.role,
    displayName: dbUser.displayName || coachName || (dbUser.role === 'ADMIN' ? 'Academy Admin' : 'Staff Member'),
    phone: dbUser.phone ?? dbUser.coach?.phone ?? '',
    dateOfBirth: formatDateOnly(dbUser.dateOfBirth),
    address: dbUser.address ?? '',
    avatarUrl: dbUser.avatarUrl ?? null,
    accountStatus: dbUser.status || 'ACTIVE',
    status: coachStatus,
    coachId: dbUser.coach?.id || null,
    createdAt: dbUser.createdAt ? new Date(dbUser.createdAt).toISOString() : null,
  };
}

export function createAuthRouter(prisma) {
  const router = Router();
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'LOGIN_RATE_LIMIT', message: 'Too many login attempts. Try again in 15 minutes.' } },
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Enter a valid email and password.' } });
    }

    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    let user = null;

    // Try Prisma DB first if connected
    if (prisma) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { email },
          include: { coach: true },
        });
        if (dbUser && dbUser.status === 'ACTIVE') {
          const validPassword = await bcrypt.compare(password, dbUser.passwordHash);
          if (validPassword) {
            user = formatDbUserToPublic(dbUser);
          }
        }
      } catch {
        // Fall through to store authentication
      }
    }

    // Fallback store authentication is ONLY permitted when DEMO_MODE=true is explicitly set
    if (!user && process.env.DEMO_MODE === 'true') {
      const match = store.getUserByEmail(email);
      if (match && (match.status || 'ACTIVE') === 'ACTIVE') {
        let validPassword = false;
        if (match.passwordHash) {
          validPassword = await bcrypt.compare(password, match.passwordHash);
        } else {
          validPassword =
            (match.role === 'ADMIN' && Boolean(process.env.ADMIN_PASSWORD) && password === process.env.ADMIN_PASSWORD) ||
            (match.role === 'COACH' && Boolean(process.env.COACH_PASSWORD) && password === process.env.COACH_PASSWORD);
        }

        if (validPassword) {
          user = store.toPublicUser(match);
        }
      }
    }

    if (!user) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    }

    const token = signAuthToken(user);
    res.cookie('academy_session', token, cookieOptions(24 * 60 * 60 * 1000));

    store.logActivity({
      action: 'USER_LOGIN',
      description: `${user.displayName} signed in.`,
      category: 'AUTH',
      actorId: user.id,
      actorName: user.displayName,
      actorRole: user.role,
      entityType: 'USER',
      entityId: user.id,
    });

    return res.json({ user, token });
  });

  router.get('/me', async (req, res) => {
    const token = getAuthToken(req);
    if (!token) {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } });
    }
    try {
      const claims = jwt.verify(token, process.env.JWT_SECRET);

      if (prisma) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: claims.sub },
            include: { coach: true },
          });
          if (dbUser) {
            if (dbUser.status !== 'ACTIVE') {
              return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Account is inactive.' } });
            }
            const coachData = dbUser.coach ? store.getCoachById(dbUser.coach.id) : null;
            return res.json({ user: formatDbUserToPublic(dbUser, coachData?.status || null) });
          }
        } catch {
          // Fall through to store lookup
        }
      }

      const storeUser = store.getUserById(claims.sub);
      if (storeUser) {
        if ((storeUser.status || 'ACTIVE') !== 'ACTIVE') {
          return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Account is inactive.' } });
        }
        return res.json({ user: store.toPublicUser(storeUser) });
      }

      let coachData = null;
      if (claims.coachId) {
        coachData = store.getCoachById(claims.coachId);
      } else if (claims.role === 'COACH') {
        coachData = store.getCoachByUserId(claims.sub);
      }

      return res.json({
        user: {
          id: claims.sub,
          email: claims.email,
          role: claims.role,
          displayName: claims.displayName,
          coachId: claims.coachId || coachData?.id || null,
          status: coachData?.status || null,
          accountStatus: 'ACTIVE',
        },
      });
    } catch {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Your session has expired. Sign in again.' } });
    }
  });

  router.post('/logout', (req, res) => {
    res.clearCookie('academy_session', cookieOptions(undefined));
    return res.status(204).end();
  });

  return router;
}
