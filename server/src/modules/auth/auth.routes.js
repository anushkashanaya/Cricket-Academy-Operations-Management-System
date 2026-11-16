import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';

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
    limit: 10,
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
    const user = await prisma.user.findUnique({ where: { email } });
    const validPassword = user && await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!validPassword || user.status !== 'ACTIVE') {
      return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
    }

    const token = jwt.sign({ sub: user.id, email: user.email, role: user.role }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN ?? '15m' });
    const maxAge = 15 * 60 * 1000;
    res.cookie('academy_session', token, cookieOptions(maxAge));
    return res.json({ user: { id: user.id, email: user.email, role: user.role } });
  });

  router.get('/me', (req, res) => {
    const token = req.cookies?.academy_session;
    if (!token) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } });
    try {
      const claims = jwt.verify(token, process.env.JWT_SECRET);
      return res.json({ user: { id: claims.sub, email: claims.email, role: claims.role } });
    } catch {
      return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Your session has expired. Sign in again.' } });
    }
  });

  router.post('/logout', (_req, res) => {
    res.clearCookie('academy_session', cookieOptions(undefined));
    return res.status(204).end();
  });

  return router;
}
