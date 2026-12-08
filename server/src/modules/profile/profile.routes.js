import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { store } from '../../data/store.js';
import { requireAuth } from '../../middleware/require-auth.js';
import {
  formatDbUserToPublic,
  getAuthCookieOptions,
  signAuthToken,
} from '../auth/auth.routes.js';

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

const FORBIDDEN_PROFILE_FIELDS = ['role', 'status', 'accountStatus', 'id', 'userId', 'passwordHash'];

export function createProfileRouter(prisma) {
  const router = Router();

  // GET /api/profile - Fetch authenticated user's own profile
  router.get('/', requireAuth, async (req, res, next) => {
    try {
      const userId = req.auth.sub;

      if (prisma) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: userId },
            select: {
              id: true,
              email: true,
              displayName: true,
              phone: true,
              dateOfBirth: true,
              address: true,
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
                },
              },
            },
          });

          if (dbUser) {
            const storeCoach = dbUser.coach ? store.getCoachById(dbUser.coach.id) : null;
            const profile = formatDbUserToPublic(dbUser, storeCoach?.status || null);
            if (dbUser.role === 'COACH' && (storeCoach || dbUser.coach)) {
              profile.coachProfile = {
                id: storeCoach?.id || dbUser.coach.id,
                specialization: storeCoach?.specialization || storeCoach?.role || '',
                experience: storeCoach?.experience || '',
                bio: storeCoach?.bio || '',
                batches: storeCoach?.batches || [],
                totalSessions: storeCoach?.totalSessions ?? 0,
                coachingHours: storeCoach?.coachingHours ?? 0,
                availabilityStatus: storeCoach?.status || 'Free',
              };
            }
            return res.json({ profile });
          }
        } catch {
          // Fall back to store when Prisma DB is not connected
        }
      }

      const profile = store.getUserProfile(userId);
      if (!profile) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'User profile not found.' },
        });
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
            message: 'You are not permitted to modify account role, status, or system identifiers.',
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
      let updatedProfile = null;

      if (prisma) {
        try {
          const existingDbUser = await prisma.user.findUnique({
            where: { id: userId },
            include: { coach: true },
          });

          if (existingDbUser) {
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
                include: { coach: true },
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

            const storeCoach = updatedDbUser.coach ? store.getCoachById(updatedDbUser.coach.id) : null;
            updatedProfile = formatDbUserToPublic(updatedDbUser, storeCoach?.status || null);
            if (updatedDbUser.role === 'COACH' && (storeCoach || updatedDbUser.coach)) {
              updatedProfile.coachProfile = {
                id: storeCoach?.id || updatedDbUser.coach.id,
                specialization: storeCoach?.specialization || storeCoach?.role || '',
                experience: storeCoach?.experience || '',
                bio: storeCoach?.bio || '',
                batches: storeCoach?.batches || [],
                totalSessions: storeCoach?.totalSessions ?? 0,
                coachingHours: storeCoach?.coachingHours ?? 0,
                availabilityStatus: storeCoach?.status || 'Free',
              };
            }
          }
        } catch (prismaErr) {
          if (prismaErr?.code === 'P2002') {
            return res.status(409).json({
              error: {
                code: 'EMAIL_EXISTS',
                message: 'This email address is already in use by another account.',
              },
            });
          }
          // Fall through to store if DB is disconnected
        }
      }

      if (!updatedProfile) {
        try {
          updatedProfile = store.updateUserProfile(userId, {
            displayName,
            email,
            phone,
            dateOfBirth,
            address,
          });
        } catch (storeErr) {
          if (storeErr.code === 'EMAIL_EXISTS') {
            return res.status(409).json({
              error: { code: 'EMAIL_EXISTS', message: storeErr.message },
            });
          }
          throw storeErr;
        }
      }

      if (!updatedProfile) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'User profile not found.' },
        });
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

      if (prisma) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, passwordHash: true, status: true },
          });

          if (dbUser) {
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
            await prisma.user.update({
              where: { id: userId },
              data: { passwordHash: newHash },
            });

            store.logActivity({
              action: 'PASSWORD_CHANGED',
              description: `${req.auth.displayName || req.auth.email} changed their account password.`,
              category: 'AUTH',
              actorId: userId,
              actorName: req.auth.displayName || req.auth.email,
              actorRole: req.auth.role,
              entityType: 'USER',
              entityId: userId,
            });

            return res.json({ ok: true, message: 'Password updated successfully.' });
          }
        } catch {
          // Fall back to store when DB is disconnected
        }
      }

      const storeUser = store.getUserById(userId);
      if (!storeUser) {
        return res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'User account not found.' },
        });
      }

      let validCurrent = false;
      if (storeUser.passwordHash) {
        validCurrent = await bcrypt.compare(currentPassword, storeUser.passwordHash);
      } else {
        validCurrent =
          (storeUser.role === 'ADMIN' && (currentPassword === 'AdminDemo123!' || (process.env.ADMIN_PASSWORD && currentPassword === process.env.ADMIN_PASSWORD))) ||
          (storeUser.role === 'COACH' && (currentPassword === 'CoachDemo123!' || (process.env.COACH_PASSWORD && currentPassword === process.env.COACH_PASSWORD)));
      }

      if (!validCurrent) {
        return res.status(400).json({
          error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Current password is incorrect.' },
        });
      }

      const newHash = await bcrypt.hash(newPassword, 12);
      store.updateUserPasswordHash(userId, newHash);

      return res.json({ ok: true, message: 'Password updated successfully.' });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/credentials', requireAuth, async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
      if (!coach) return res.json({ skills: [], certifications: [] });
      const setting = await prisma.academySetting.findUnique({ where: { key: `coach_credentials_${coach.id}` } });
      const val = typeof setting?.value === 'object' && setting.value !== null ? setting.value : {};
      res.json({
        skills: Array.isArray(val.skills) ? val.skills : [],
        certifications: Array.isArray(val.certifications) ? val.certifications : [],
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/credentials', requireAuth, async (req, res, next) => {
    try {
      const coach = await prisma.coach.findUnique({ where: { userId: req.auth.sub }, select: { id: true } });
      if (!coach) {
        return res.status(404).json({ error: { code: 'COACH_NOT_FOUND', message: 'Coach profile not found.' } });
      }
      const skills = Array.isArray(req.body?.skills) ? req.body.skills.map((s) => String(s).trim()).filter(Boolean) : [];
      const certifications = Array.isArray(req.body?.certifications) ? req.body.certifications.map((s) => String(s).trim()).filter(Boolean) : [];
      const key = `coach_credentials_${coach.id}`;
      await prisma.academySetting.upsert({
        where: { key },
        update: { value: { skills, certifications } },
        create: { key, value: { skills, certifications } },
      });
      res.json({ skills, certifications });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
