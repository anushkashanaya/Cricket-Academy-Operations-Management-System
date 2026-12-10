import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireAuth } from '../../middleware/require-auth.js';
import {
  formatDbUserToPublic,
  getAuthCookieOptions,
  signAuthToken,
} from '../auth/auth.routes.js';

const AVATAR_UPLOAD_DIR = fileURLToPath(new URL('../../../uploads/avatars', import.meta.url));
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function hasValidImageMagicBytes(buf, ext) {
  if (buf.length < 12) return false;
  if (ext === 'jpg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (ext === 'png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  if (ext === 'webp') {
    return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  }
  return false;
}

const PHONE_REGEX = /^[+\d][\d\s\-().]{6,24}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDateOfBirth(value) {
  if (!DATE_REGEX.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (parsed.toISOString().slice(0, 10) !== value) return false;
  const todayStr = new Date().toISOString().slice(0, 10);
  return value >= '1900-01-01' && value <= todayStr;
}

const updateProfileSchema = z.object({
  displayName: z
    .string({ required_error: 'Full name is required.' })
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(150, 'Full name must be 150 characters or fewer.'),
  email: z
    .string({ required_error: 'Email address is required.' })
    .trim()
    .toLowerCase()
    .email('Enter a valid email address.')
    .max(254, 'Email address is too long.'),
  phone: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => (typeof val === 'string' ? val.trim() : ''))
    .refine(
      (val) => {
        if (!val) return true;
        const digitsOnly = val.replace(/\D/g, '');
        return PHONE_REGEX.test(val) && digitsOnly.length >= 7 && digitsOnly.length <= 15;
      },
      { message: 'Enter a valid phone number (7 to 15 digits).' }
    ),
  dateOfBirth: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => (typeof val === 'string' && val.trim() ? val.trim() : null))
    .refine((val) => val === null || isValidDateOfBirth(val), {
      message: 'Enter a valid date of birth (YYYY-MM-DD, not in the future).',
    }),
  address: z
    .union([z.string(), z.null()])
    .optional()
    .transform((val) => (typeof val === 'string' ? val.trim() : ''))
    .refine((val) => val.length <= 500, {
      message: 'Residential address must be 500 characters or fewer.',
    }),
});

const changePasswordSchema = z
  .object({
    currentPassword: z
      .string({ required_error: 'Current password is required.' })
      .min(1, 'Current password is required.')
      .max(200),
    newPassword: z
      .string({ required_error: 'New password is required.' })
      .min(8, 'New password must be at least 8 characters.')
      .max(200, 'New password must be 200 characters or fewer.'),
    confirmPassword: z
      .string({ required_error: 'Please confirm your new password.' })
      .min(1, 'Please confirm your new password.')
      .max(200),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'New password and confirmation do not match.',
    path: ['confirmPassword'],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: 'New password must be different from your current password.',
    path: ['newPassword'],
  });

const FORBIDDEN_PROFILE_FIELDS = [
  'role',
  'status',
  'accountStatus',
  'id',
  'userId',
  'passwordHash',
  'payRate',
  'compensationType',
  'rates',
];

async function buildCoachProfilePayload(prisma, coach) {
  if (!coach) return null;
  const completedSessions = await prisma.session.findMany({
    where: { coachId: coach.id, status: 'COMPLETED' },
    select: { scheduledStart: true, scheduledEnd: true },
  });
  const coachingHours = completedSessions.reduce((sum, s) => {
    const hrs = Math.max(0, (new Date(s.scheduledEnd) - new Date(s.scheduledStart)) / 3600000);
    return sum + hrs;
  }, 0);

  const setting = await prisma.academySetting.findUnique({
    where: { key: `coach_credentials_${coach.id}` },
  });
  const credVal = typeof setting?.value === 'object' && setting.value !== null ? setting.value : {};

  const fallbackRate = coach.rates?.[0];
  const payRate = coach.payRate !== null && coach.payRate !== undefined
    ? Number(coach.payRate)
    : fallbackRate
      ? Number(fallbackRate.amount)
      : null;
  const compensationType = coach.payRate !== null && coach.payRate !== undefined
    ? coach.compensationType
    : (fallbackRate?.type ?? coach.compensationType ?? 'PER_SESSION');

  return {
    id: coach.id,
    specialization: coach.specialization || '',
    experience: coach.experience || '',
    bio: coach.bio || '',
    skills: Array.isArray(credVal.skills) ? credVal.skills : [],
    certifications: Array.isArray(credVal.certifications) ? credVal.certifications : [],
    batches: (coach.batchAssignments || []).map((b) => b.batch?.name).filter(Boolean),
    totalSessions: completedSessions.length,
    coachingHours: Math.round(coachingHours * 10) / 10,
    compensationType,
    payRate,
    rateConfigured: payRate !== null,
  };
}

export function createProfileRouter(prisma) {
  const router = Router();

  // GET /api/profile - Fetch authenticated user's own profile
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth.sub;
      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          phone: true,
          dateOfBirth: true,
          address: true,
          avatarUrl: true,
          role: true,
          status: true,
          createdAt: true,
          coach: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              status: true,
              specialization: true,
              experience: true,
              bio: true,
              compensationType: true,
              payRate: true,
              rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
              batchAssignments: { include: { batch: { select: { name: true } } } },
            },
          },
        },
      });

      if (!dbUser) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'User profile not found.' },
        });
      }

      const profile = formatDbUserToPublic(dbUser);
      if (dbUser.role === 'COACH' && dbUser.coach) {
        profile.coachProfile = await buildCoachProfilePayload(prisma, dbUser.coach);
      }

      return res.json({ profile });
    } catch (err) {
      return next(err);
    }
  });

  // PATCH /api/profile - Update authenticated user's own personal information
  router.patch('/', requireAuth, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const attemptedForbidden = FORBIDDEN_PROFILE_FIELDS.filter((field) =>
        Object.prototype.hasOwnProperty.call(body, field)
      );
      if (attemptedForbidden.length > 0) {
        return res.status(403).json({
          error: {
            code: 'FORBIDDEN_FIELD',
            message: 'You are not permitted to modify account role, status, compensation, or system identifiers.',
          },
        });
      }

      const parsed = updateProfileSchema.safeParse(body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message: parsed.error.issues[0]?.message || 'Please check the profile fields and try again.',
          },
        });
      }

      const userId = req.auth.sub;
      const { displayName, email, phone, dateOfBirth, address } = parsed.data;

      const existingDbUser = await prisma.user.findUnique({
        where: { id: userId },
        include: { coach: true },
      });

      if (!existingDbUser) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'User profile not found.' },
        });
      }

      const duplicateEmailUser = await prisma.user.findFirst({
        where: {
          email,
          NOT: { id: userId },
        },
        select: { id: true },
      });

      if (duplicateEmailUser) {
        return res.status(409).json({
          error: {
            code: 'EMAIL_EXISTS',
            message: 'This email address is already in use by another account.',
          },
        });
      }

      const nameParts = displayName.split(/\s+/);
      const firstName = nameParts[0] || displayName;
      const lastName = nameParts.slice(1).join(' ') || '';

      const updatedDbUser = await prisma.$transaction(async (tx) => {
        const userRecord = await tx.user.update({
          where: { id: userId },
          data: {
            displayName,
            email,
            phone: phone || null,
            dateOfBirth: dateOfBirth ? new Date(`${dateOfBirth}T00:00:00Z`) : null,
            address: address || null,
          },
          include: {
            coach: {
              include: {
                rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
                batchAssignments: { include: { batch: { select: { name: true } } } },
              },
            },
          },
        });

        if (existingDbUser.coach) {
          await tx.coach.update({
            where: { id: existingDbUser.coach.id },
            data: {
              firstName,
              lastName: lastName || existingDbUser.coach.lastName,
              phone: phone || null,
            },
          });
        }

        return userRecord;
      });

      const updatedProfile = formatDbUserToPublic(updatedDbUser);
      if (updatedDbUser.role === 'COACH' && updatedDbUser.coach) {
        updatedProfile.coachProfile = await buildCoachProfilePayload(prisma, updatedDbUser.coach);
      }

      // Refresh JWT cookie & token so displayName/email remain in sync across refreshes
      const token = signAuthToken(updatedProfile);
      res.cookie('academy_session', token, getAuthCookieOptions(24 * 60 * 60 * 1000));

      return res.json({
        profile: updatedProfile,
        user: updatedProfile,
        token,
      });
    } catch (err) {
      if (err?.code === 'P2002') {
        return res.status(409).json({
          error: {
            code: 'EMAIL_EXISTS',
            message: 'This email address is already in use by another account.',
          },
        });
      }
      return next(err);
    }
  });

  // PATCH /api/profile/password - Verify current password and update password securely
  router.patch('/password', requireAuth, async (req, res, next) => {
    try {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: {
            code: 'INVALID_INPUT',
            message: parsed.error.issues[0]?.message || 'Please check your password inputs.',
          },
        });
      }

      const userId = req.auth.sub;
      const { currentPassword, newPassword } = parsed.data;

      const dbUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, passwordHash: true, status: true },
      });

      if (!dbUser) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'User account not found.' },
        });
      }

      if (dbUser.status !== 'ACTIVE') {
        return res.status(403).json({
          error: { code: 'FORBIDDEN', message: 'Inactive accounts cannot update passwords.' },
        });
      }

      const matches = await bcrypt.compare(currentPassword, dbUser.passwordHash);
      if (!matches) {
        return res.status(400).json({
          error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect.' },
        });
      }

      const newHash = await bcrypt.hash(newPassword, 12);
      await prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { passwordHash: newHash },
        });
        await tx.auditLog.create({
          data: {
            actorId: userId,
            action: 'PASSWORD_CHANGED',
            entityType: 'User',
            entityId: userId,
            details: { note: 'Password updated; session preserved.' },
          },
        });
      });

      return res.json({ ok: true, message: 'Password updated successfully. Your current session remains active.' });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/credentials', requireAuth, async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({
        where: { userId: req.auth.sub },
        select: { id: true, specialization: true, experience: true, bio: true },
      });
      if (!coach) return res.json({ skills: [], certifications: [], specialization: '', experience: '', bio: '' });
      const setting = await prisma.academySetting.findUnique({ where: { key: `coach_credentials_${coach.id}` } });
      const val = typeof setting?.value === 'object' && setting.value !== null ? setting.value : {};
      res.json({
        skills: Array.isArray(val.skills) ? val.skills : [],
        certifications: Array.isArray(val.certifications) ? val.certifications : [],
        specialization: coach.specialization || '',
        experience: coach.experience || '',
        bio: coach.bio || '',
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/credentials', requireAuth, async (req, res, next) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      if (Object.prototype.hasOwnProperty.call(body, 'payRate') || Object.prototype.hasOwnProperty.call(body, 'compensationType')) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN_FIELD', message: 'Coaches cannot modify compensation or pay rate.' },
        });
      }

      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }

      const skills = Array.isArray(body.skills) ? body.skills.map((s) => String(s).trim()).filter(Boolean) : [];
      const certifications = Array.isArray(body.certifications) ? body.certifications.map((s) => String(s).trim()).filter(Boolean) : [];
      const specialization = body.specialization !== undefined ? String(body.specialization).trim().slice(0, 150) : undefined;
      const experience = body.experience !== undefined ? String(body.experience).trim().slice(0, 150) : undefined;
      const bio = body.bio !== undefined ? String(body.bio).trim().slice(0, 1000) : undefined;

      const key = `coach_credentials_${coach.id}`;
      await prisma.$transaction(async (tx) => {
        if (specialization !== undefined || experience !== undefined || bio !== undefined) {
          await tx.coach.update({
            where: { id: coach.id },
            data: {
              ...(specialization !== undefined ? { specialization: specialization || null } : {}),
              ...(experience !== undefined ? { experience: experience || null } : {}),
              ...(bio !== undefined ? { bio: bio || null } : {}),
            },
          });
        }
        await tx.academySetting.upsert({
          where: { key },
          update: { value: { skills, certifications } },
          create: { key, value: { skills, certifications } },
        });
      });

      res.json({ skills, certifications, specialization: specialization ?? '', experience: experience ?? '', bio: bio ?? '' });
    } catch (err) {
      next(err);
    }
  });

  // POST /api/profile/avatar - Upload/replace user profile picture safely on disk
  router.post('/avatar', requireAuth, async (req, res, next) => {
    try {
      const { mimeType, dataBase64 } = req.body ?? {};
      const normalizedMime = String(mimeType ?? '').toLowerCase().trim();
      const ext = ALLOWED_AVATAR_TYPES[normalizedMime];
      if (!ext) {
        return res.status(400).json({
          error: { code: 'INVALID_IMAGE_TYPE', message: 'Only JPG, JPEG, PNG, and WebP images are supported.' },
        });
      }

      const rawBase64 = String(dataBase64 ?? '').replace(/^data:image\/[a-zA-Z+]+;base64,/, '').trim();
      if (!rawBase64) {
        return res.status(400).json({ error: { code: 'INVALID_IMAGE', message: 'Image data is required.' } });
      }

      const buffer = Buffer.from(rawBase64, 'base64');
      if (!buffer.length || buffer.length > MAX_AVATAR_BYTES) {
        return res.status(400).json({
          error: { code: 'IMAGE_TOO_LARGE', message: 'Profile picture must be 2 MB or smaller.' },
        });
      }
      if (!hasValidImageMagicBytes(buffer, ext)) {
        return res.status(400).json({
          error: { code: 'INVALID_IMAGE_CONTENT', message: 'Uploaded file is not a valid JPG, PNG, or WebP image.' },
        });
      }

      const existingUser = await prisma.user.findUnique({
        where: { id: req.auth.sub },
        select: { id: true, avatarUrl: true },
      });
      if (!existingUser) {
        return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'User not found.' } });
      }

      await fs.mkdir(AVATAR_UPLOAD_DIR, { recursive: true });
      const safeUserPart = String(req.auth.sub).replace(/[^a-zA-Z0-9_-]/g, '');
      const fileName = `${safeUserPart}-${Date.now()}.${ext}`;
      const filePath = path.join(AVATAR_UPLOAD_DIR, fileName);
      await fs.writeFile(filePath, buffer);

      // Remove previous avatar file if it lived in our local upload directory
      if (existingUser.avatarUrl && existingUser.avatarUrl.startsWith('/api/uploads/avatars/')) {
        const oldName = path.basename(existingUser.avatarUrl);
        const oldPath = path.join(AVATAR_UPLOAD_DIR, oldName);
        if (oldPath !== filePath) {
          await fs.unlink(oldPath).catch(() => {});
        }
      }

      const avatarUrl = `/api/uploads/avatars/${fileName}`;
      const updatedUser = await prisma.user.update({
        where: { id: req.auth.sub },
        data: { avatarUrl },
        include: {
          coach: {
            include: {
              rates: { orderBy: { effectiveFrom: 'desc' }, take: 1 },
              batchAssignments: { include: { batch: { select: { name: true } } } },
            },
          },
        },
      });

      const profile = formatDbUserToPublic(updatedUser);
      if (updatedUser.role === 'COACH' && updatedUser.coach) {
        profile.coachProfile = await buildCoachProfilePayload(prisma, updatedUser.coach);
      }

      return res.json({ avatarUrl, profile });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
