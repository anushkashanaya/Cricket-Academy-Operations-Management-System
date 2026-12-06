import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: process.env.ENV_FILE ?? fileURLToPath(new URL('../../.env', import.meta.url)) });

const prisma = new PrismaClient();

function requireCredentials(email, password, role) {
  if (!email && !password) return null;
  if (!email || !password || password.length < 12) {
    throw new Error(`${role}_EMAIL and ${role}_PASSWORD must both be set; password must be at least 12 characters.`);
  }
  return { email: email.trim().toLowerCase(), password };
}

async function seedUser(role, credentials) {
  const passwordHash = await bcrypt.hash(credentials.password, 12);
  return prisma.user.upsert({
    where: { email: credentials.email },
    update: { passwordHash, role, status: 'ACTIVE' },
    create: { email: credentials.email, passwordHash, role, status: 'ACTIVE' },
  });
}

try {
  const adminCredentials = requireCredentials(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD, 'ADMIN');
  const coachCredentials = requireCredentials(process.env.COACH_EMAIL, process.env.COACH_PASSWORD, 'COACH');
  if (!adminCredentials && !coachCredentials) {
    throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD, and optionally COACH_EMAIL and COACH_PASSWORD, before seeding accounts.');
  }

  if (adminCredentials) {
    await seedUser('ADMIN', adminCredentials);
    console.log(`Admin account ready: ${adminCredentials.email}`);
  }
  if (coachCredentials) {
    const user = await seedUser('COACH', coachCredentials);
    const fullName = (process.env.COACH_NAME ?? 'Academy Coach').trim().split(/\s+/);
    await prisma.coach.upsert({
      where: { userId: user.id },
      update: { firstName: fullName[0], lastName: fullName.slice(1).join(' ') || 'Coach', status: 'ACTIVE' },
      create: { userId: user.id, firstName: fullName[0], lastName: fullName.slice(1).join(' ') || 'Coach', status: 'ACTIVE' },
    });
    console.log(`Coach account ready: ${coachCredentials.email}`);
  }
} finally {
  await prisma.$disconnect();
}
