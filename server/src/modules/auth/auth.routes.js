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
            user = {
              id: dbUser.id,
              email: dbUser.email,
              role: dbUser.role,
              displayName: dbUser.coach
                ? `${dbUser.coach.firstName} ${dbUser.coach.lastName}`.trim()
                : (dbUser.role === 'ADMIN' ? 'Academy Admin' : 'Staff Member'),
              coachId: dbUser.coach?.id || null,
            };
          }
        }
      } catch {
        // Fall through to store authentication
      }
    }

    // Fallback store authentication
    if (!user) {
      const match = store.data.users.find((u) => u.email.toLowerCase() === email);
      if (match) {
        // Match default demo credentials
        const validPassword =
          (match.role === 'ADMIN' && (password === 'AdminDemo123!' || password === process.env.ADMIN_PASSWORD)) ||
          (match.role === 'COACH' && (password === 'CoachDemo123!' || password === process.env.COACH_PASSWORD));

        if (validPassword) {
          user = {
            id: match.id,
            email: match.email,
            role: match.role,
            displayName: match.displayName,
            coachId: match.coachId || null,
          };
        }
      }
    }

    if (!user) {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    }

    const tokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      displayName: user.displayName,
      coachId: user.coachId,
    };

    const token = jwt.sign(tokenPayload, process.env.JWT_SECRET, {
      expiresIn: process.env.JWT_EXPIRES_IN ?? '24h',
    });

    const maxAge = 24 * 60 * 60 * 1000;
    res.cookie('academy_session', token, cookieOptions(maxAge));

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

  router.get('/me', (req, res) => {
    const token = getAuthToken(req);
    if (!token) {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } });
    }
    try {
      const claims = jwt.verify(token, process.env.JWT_SECRET);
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
