import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const STORE_PATH = path.join(DATA_DIR, 'academy_store.json');

function getTodayDateString() {
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

function getInitialStore() {
  const today = getTodayDateString();
  const initialCreatedAt = new Date().toISOString();

  return {
    users: [
      {
        id: 'user-admin-1',
        email: 'admin@rxcricket.local',
        role: 'ADMIN',
        displayName: 'Academy Admin',
        phone: '+91 98450 00001',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
        // In local mode password is verified directly or against bcrypt
      },
      {
        id: 'user-coach-1',
        email: 'coach@rxcricket.local',
        role: 'COACH',
        displayName: 'Arjun Mehta',
        coachId: 'coach-1',
        phone: '+91 98450 12345',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
      },
      {
        id: 'user-coach-2',
        email: 'karan.singh@rxcricket.com',
        role: 'COACH',
        displayName: 'Karan Singh',
        coachId: 'coach-2',
        phone: '+91 98450 23456',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
      },
      {
        id: 'user-coach-3',
        email: 'vikram.sen@rxcricket.com',
        role: 'COACH',
        displayName: 'Vikram Sen',
        coachId: 'coach-3',
        phone: '+91 98450 34567',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
      },
      {
        id: 'user-coach-4',
        email: 'praveen.sharma@rxcricket.com',
        role: 'COACH',
        displayName: 'Praveen Sharma',
        coachId: 'coach-4',
        phone: '+91 98450 45678',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
      },
      {
        id: 'user-coach-5',
        email: 'amit.mishra@rxcricket.com',
        role: 'COACH',
        displayName: 'Amit Mishra',
        coachId: 'coach-5',
        phone: '+91 98450 56789',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
      },
      {
        id: 'user-coach-6',
        email: 'rohan.kadam@rxcricket.com',
        role: 'COACH',
        displayName: 'Rohan Kadam',
        coachId: 'coach-6',
        phone: '+91 98450 67890',
        dateOfBirth: null,
        address: null,
        status: 'ACTIVE',
        createdAt: initialCreatedAt,
      },
    ],
    coaches: [
      {
        id: 'coach-1',
        userId: 'user-coach-1',
        name: 'Arjun Mehta',
        firstName: 'Arjun',
        lastName: 'Mehta',
        role: 'Head Coach · Batting Specialist',
        specialization: 'Batting Specialist',
        phone: '+91 98450 12345',
        email: 'coach@rxcricket.local',
        status: 'Free', // 'Free' | 'In Session' | 'Absent'
        color: 'sand',
        experience: '12 years',
        bio: 'Former state opening batsman with 12+ years of elite coaching experience across senior academies.',
        batches: ['Under 14 · Cricket', 'Advanced · Cricket'],
        rating: 4.9,
      },
      {
        id: 'coach-2',
        userId: 'user-coach-2',
        name: 'Karan Singh',
        firstName: 'Karan',
        lastName: 'Singh',
        role: 'Senior Coach · Fielding & Bowling',
        specialization: 'Fielding & Bowling',
        phone: '+91 98450 23456',
        email: 'karan.singh@rxcricket.com',
        status: 'In Session',
        color: 'mint',
        experience: '8 years',
        bio: 'Specialist in athletic fielding drills, wicket-keeping agility and medium pace bowling biomechanics.',
        batches: ['Under 16 · Cricket'],
        rating: 4.8,
      },
      {
        id: 'coach-3',
        userId: 'user-coach-3',
        name: 'Vikram Sen',
        firstName: 'Vikram',
        lastName: 'Sen',
        role: 'Pace Bowling Specialist',
        specialization: 'Pace Bowling',
        phone: '+91 98450 34567',
        email: 'vikram.sen@rxcricket.com',
        status: 'In Session',
        color: 'sky',
        experience: '10 years',
        bio: 'Focuses on run-up consistency, wrist positioning, seam presentation, and injury-prevention protocols.',
        batches: ['Advanced · Cricket'],
        rating: 4.7,
      },
      {
        id: 'coach-4',
        userId: 'user-coach-4',
        name: 'Praveen Sharma',
        firstName: 'Praveen',
        lastName: 'Sharma',
        role: 'Spin Bowling & Strategy',
        specialization: 'Spin Bowling',
        phone: '+91 98450 45678',
        email: 'praveen.sharma@rxcricket.com',
        status: 'Free',
        color: 'lilac',
        experience: '7 years',
        bio: 'Tactical mentor for off-break and leg-spin variations, flight trajectory, and match scenario planning.',
        batches: ['Under 16 · Cricket'],
        rating: 4.8,
      },
      {
        id: 'coach-5',
        userId: 'user-coach-5',
        name: 'Amit Mishra',
        firstName: 'Amit',
        lastName: 'Mishra',
        role: 'Junior Development Coach',
        specialization: 'Junior Development',
        phone: '+91 98450 56789',
        email: 'amit.mishra@rxcricket.com',
        status: 'Absent',
        color: 'sand',
        experience: '5 years',
        bio: 'Dedicated to grassroots talent development, hand-eye coordination drills, and fundamental mechanics.',
        batches: ['Under 14 · Cricket'],
        rating: 4.6,
      },
      {
        id: 'coach-6',
        userId: 'user-coach-6',
        name: 'Rohan Kadam',
        firstName: 'Rohan',
        lastName: 'Kadam',
        role: 'Strength & Conditioning',
        specialization: 'Strength & Conditioning',
        phone: '+91 98450 67890',
        email: 'rohan.kadam@rxcricket.com',
        status: 'Absent',
        color: 'mint',
        experience: '6 years',
        bio: 'Certified sports physiologist specializing in cricket-specific endurance, core strength, and recovery.',
        batches: ['All Batches'],
        rating: 4.9,
      },
    ],
    sessions: [
      {
        id: 'sess-1',
        title: 'U-14 Cricket · Batting basics',
        trainingType: 'Batting',
        coachId: 'coach-1',
        coachName: 'Arjun Mehta',
        batchName: 'Under 14 · Cricket',
        location: 'Ground 1',
        date: today,
        startTime: '06:30',
        endTime: '08:00',
        status: 'Completed', // 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled'
        description: 'Front-foot drive mechanics, balance transfer, and soft-hand defensive work against swing.',
        createdAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      },
      {
        id: 'sess-2',
        title: 'U-16 Cricket · Fielding drills',
        trainingType: 'Fielding',
        coachId: 'coach-2',
        coachName: 'Karan Singh',
        batchName: 'Under 16 · Cricket',
        location: 'Ground 2',
        date: today,
        startTime: '08:00',
        endTime: '09:30',
        status: 'Ongoing',
        description: 'Boundary cut-offs, direct hit target practice, and slip catching reflex routines.',
        createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
      },
      {
        id: 'sess-3',
        title: 'Pace Attack · Seam & Swing',
        trainingType: 'Bowling',
        coachId: 'coach-3',
        coachName: 'Vikram Sen',
        batchName: 'Advanced · Cricket',
        location: 'Indoor Nets',
        date: today,
        startTime: '08:30',
        endTime: '10:00',
        status: 'Ongoing',
        description: 'New ball seam presentation, yorker execution under pressure, and bouncer variation control.',
        createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      },
      {
        id: 'sess-4',
        title: 'Advanced · Match practice',
        trainingType: 'General Practice',
        coachId: 'coach-1',
        coachName: 'Arjun Mehta',
        batchName: 'Advanced · Cricket',
        location: 'Ground 1',
        date: today,
        startTime: '16:30',
        endTime: '18:00',
        status: 'Upcoming',
        description: 'Center wicket 20-over simulated match scenarios with dynamic field placings.',
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      },
      {
        id: 'sess-5',
        title: 'Spin Clinic · Flight & Variation',
        trainingType: 'Bowling',
        coachId: 'coach-4',
        coachName: 'Praveen Sharma',
        batchName: 'Under 16 · Cricket',
        location: 'Ground 2',
        date: today,
        startTime: '17:00',
        endTime: '18:30',
        status: 'Upcoming',
        description: 'Arm ball releases, drift angles, and attacking field coordination for spinners.',
        createdAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
      },
    ],
    attendance: [
      {
        id: 'att-1',
        coachId: 'coach-1',
        coachName: 'Arjun Mehta',
        date: today,
        checkInAt: new Date(new Date().setHours(6, 15, 0, 0)).toISOString(),
        checkOutAt: null,
        status: 'Present',
        note: 'On-time morning arrival',
      },
      {
        id: 'att-2',
        coachId: 'coach-2',
        coachName: 'Karan Singh',
        date: today,
        checkInAt: new Date(new Date().setHours(7, 45, 0, 0)).toISOString(),
        checkOutAt: null,
        status: 'Present',
        note: 'Arrived for U-16 session',
      },
      {
        id: 'att-3',
        coachId: 'coach-3',
        coachName: 'Vikram Sen',
        date: today,
        checkInAt: new Date(new Date().setHours(8, 10, 0, 0)).toISOString(),
        checkOutAt: null,
        status: 'Present',
        note: 'Indoor nets duty',
      },
      {
        id: 'att-4',
        coachId: 'coach-4',
        coachName: 'Praveen Sharma',
        date: today,
        checkInAt: new Date(new Date().setHours(8, 40, 0, 0)).toISOString(),
        checkOutAt: null,
        status: 'Present',
        note: 'Reported for morning clinic',
      },
    ],
    fees: [
      {
        id: 'fee-1',
        playerName: 'Aarav Sharma',
        guardianName: 'Ramesh Sharma',
        phone: '+91 98201 11223',
        batch: 'Under 14 · Cricket',
        package: 'U-14 Annual Membership',
        billedAmount: 24000,
        paidAmount: 24000,
        dueAmount: 0,
        status: 'PAID',
        dueDate: today,
        lastPaymentDate: today,
        payments: [
          {
            id: 'pay-1',
            amount: 4500,
            method: 'UPI',
            reference: 'UPI/2026/09421',
            paidAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
            note: 'Final quarter settlement',
          },
        ],
      },
      {
        id: 'fee-2',
        playerName: 'Mira Patel',
        guardianName: 'Dhiren Patel',
        phone: '+91 98202 22334',
        batch: 'Under 16 · Cricket',
        package: 'U-16 Quarterly Training',
        billedAmount: 12000,
        paidAmount: 6000,
        dueAmount: 6000,
        status: 'PENDING',
        dueDate: today,
        lastPaymentDate: new Date(Date.now() - 25 * 86400 * 1000).toISOString(),
        payments: [
          {
            id: 'pay-2',
            amount: 6000,
            method: 'BANK_TRANSFER',
            reference: 'NEFT/HDFC/88319',
            paidAt: new Date(Date.now() - 25 * 86400 * 1000).toISOString(),
            note: 'Initial installment',
          },
        ],
      },
      {
        id: 'fee-3',
        playerName: 'Dev Malhotra',
        guardianName: 'Sanjay Malhotra',
        phone: '+91 98203 33445',
        batch: 'Advanced · Cricket',
        package: 'Advanced Semi-Annual',
        billedAmount: 18000,
        paidAmount: 10000,
        dueAmount: 8000,
        status: 'PENDING',
        dueDate: '2026-11-28',
        lastPaymentDate: new Date(Date.now() - 35 * 86400 * 1000).toISOString(),
        payments: [
          {
            id: 'pay-3',
            amount: 10000,
            method: 'CARD',
            reference: 'POS-TXN-4921',
            paidAt: new Date(Date.now() - 35 * 86400 * 1000).toISOString(),
            note: 'Mid-term renewal',
          },
        ],
      },
      {
        id: 'fee-4',
        playerName: 'Ishaan Verma',
        guardianName: 'Neelam Verma',
        phone: '+91 98204 44556',
        batch: 'Under 14 · Cricket',
        package: 'U-14 Monthly Coaching',
        billedAmount: 4500,
        paidAmount: 0,
        dueAmount: 4500,
        status: 'OVERDUE',
        dueDate: '2026-11-15',
        lastPaymentDate: null,
        payments: [],
      },
      {
        id: 'fee-5',
        playerName: 'Rohan Nair',
        guardianName: 'Girish Nair',
        phone: '+91 98205 55667',
        batch: 'Under 16 · Cricket',
        package: 'U-16 Annual Membership',
        billedAmount: 24000,
        paidAmount: 24000,
        dueAmount: 0,
        status: 'PAID',
        dueDate: '2026-11-10',
        lastPaymentDate: '2026-11-10',
        payments: [
          {
            id: 'pay-4',
            amount: 24000,
            method: 'UPI',
            reference: 'UPI/2026/01182',
            paidAt: new Date(Date.now() - 12 * 86400 * 1000).toISOString(),
            note: 'Annual full payment',
          },
        ],
      },
    ],
    notifications: [
      {
        id: 'notif-1',
        userId: 'user-admin-1',
        role: 'ADMIN',
        title: 'Coach checked in',
        body: 'Arjun Mehta checked in at 06:15 AM today.',
        readAt: null,
        type: 'ATTENDANCE',
        createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
      },
      {
        id: 'notif-2',
        userId: 'user-admin-1',
        role: 'ADMIN',
        title: 'Training session started',
        body: 'Karan Singh started "U-16 Cricket · Fielding drills" on Ground 2.',
        readAt: null,
        type: 'SESSION',
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      },
      {
        id: 'notif-3',
        userId: 'user-admin-1',
        role: 'ADMIN',
        title: 'Fee payment recorded',
        body: '₹4,500 received for Aarav Sharma (U-14 Annual).',
        readAt: null,
        type: 'FEE',
        createdAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
      },
      {
        id: 'notif-4',
        userId: 'user-coach-1',
        role: 'COACH',
        title: 'New session assigned',
        body: 'You are assigned to "Advanced · Match practice" at 04:30 PM today.',
        readAt: null,
        type: 'SESSION',
        createdAt: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
      },
      {
        id: 'notif-5',
        userId: 'user-admin-1',
        role: 'ADMIN',
        title: 'Coach marked absent',
        body: 'Amit Mishra is marked Absent for today\'s scheduled training.',
        readAt: null,
        type: 'ATTENDANCE',
        createdAt: new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
      },
    ],
    activityLogs: [
      {
        id: 'log-1',
        action: 'COACH_CHECK_IN',
        description: 'Coach Arjun Mehta checked in at 06:15 AM.',
        category: 'ATTENDANCE',
        actorId: 'user-coach-1',
        actorName: 'Arjun Mehta',
        actorRole: 'COACH',
        entityType: 'COACH',
        entityId: 'coach-1',
        details: { time: '06:15 AM', status: 'Present' },
        createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
      },
      {
        id: 'log-2',
        action: 'SESSION_COMPLETED',
        description: 'Session "U-14 Cricket · Batting basics" completed by Arjun Mehta.',
        category: 'SESSION',
        actorId: 'user-coach-1',
        actorName: 'Arjun Mehta',
        actorRole: 'COACH',
        entityType: 'SESSION',
        entityId: 'sess-1',
        details: { ground: 'Ground 1', players: 18 },
        createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
      },
      {
        id: 'log-3',
        action: 'SESSION_STARTED',
        description: 'Session "U-16 Cricket · Fielding drills" started by Karan Singh.',
        category: 'SESSION',
        actorId: 'user-coach-2',
        actorName: 'Karan Singh',
        actorRole: 'COACH',
        entityType: 'SESSION',
        entityId: 'sess-2',
        details: { ground: 'Ground 2' },
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      },
      {
        id: 'log-4',
        action: 'FEE_PAYMENT_RECORDED',
        description: 'Fee payment of ₹4,500 recorded for Aarav Sharma.',
        category: 'FEE',
        actorId: 'user-admin-1',
        actorName: 'Academy Admin',
        actorRole: 'ADMIN',
        entityType: 'PAYMENT',
        entityId: 'pay-1',
        details: { amount: 4500, method: 'UPI' },
        createdAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
      },
      {
        id: 'log-5',
        action: 'SESSION_ASSIGNED',
        description: 'Session "Advanced · Match practice" assigned to Arjun Mehta for 04:30 PM.',
        category: 'SESSION',
        actorId: 'user-admin-1',
        actorName: 'Academy Admin',
        actorRole: 'ADMIN',
        entityType: 'SESSION',
        entityId: 'sess-4',
        details: { date: today, time: '16:30' },
        createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
      },
    ],
  };
}

class AcademyStore {
  constructor() {
    this.data = null;
    this.init();
  }

  init() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }

      if (fs.existsSync(STORE_PATH)) {
        const raw = fs.readFileSync(STORE_PATH, 'utf-8');
        this.data = JSON.parse(raw);
      } else {
        this.data = getInitialStore();
        this.persist();
      }
    } catch (err) {
      console.warn('Store load failed, initializing default store', err.message);
      this.data = getInitialStore();
    }
  }

  persist() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  // Activity Log helper
  logActivity({ action, description, category, actorId, actorName, actorRole, entityType, entityId, details }) {
    const entry = {
      id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      action,
      description,
      category: category || 'GENERAL',
      actorId: actorId || null,
      actorName: actorName || 'System',
      actorRole: actorRole || 'ADMIN',
      entityType: entityType || null,
      entityId: entityId || null,
      details: details || {},
      createdAt: new Date().toISOString(),
    };
    this.data.activityLogs.unshift(entry);
    this.persist();
    return entry;
  }

  // Notification helper
  notify({ userId, role, title, body, type }) {
    const notif = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      userId: userId || null,
      role: role || 'ADMIN',
      title,
      body,
      readAt: null,
      type: type || 'SYSTEM',
      createdAt: new Date().toISOString(),
    };
    this.data.notifications.unshift(notif);
    this.persist();
    return notif;
  }

  // USERS & PROFILE
  getUserById(id) {
    if (!id) return null;
    return this.data.users.find((u) => u.id === id) || null;
  }

  getUserByEmail(email) {
    if (!email) return null;
    const normalized = String(email).trim().toLowerCase();
    return this.data.users.find((u) => u.email.toLowerCase() === normalized) || null;
  }

  toPublicUser(user, coachData = null) {
    if (!user) return null;
    const coach = coachData || (user.coachId ? this.getCoachById(user.coachId) : (user.role === 'COACH' ? this.getCoachByUserId(user.id) : null));
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      displayName: user.displayName || (coach ? coach.name : (user.role === 'ADMIN' ? 'Academy Admin' : 'Coach')),
      phone: user.phone ?? coach?.phone ?? '',
      dateOfBirth: user.dateOfBirth || null,
      address: user.address || '',
      accountStatus: user.status || 'ACTIVE',
      status: coach?.status || null,
      coachId: user.coachId || coach?.id || null,
      createdAt: user.createdAt || null,
    };
  }

  getUserProfile(userId) {
    const user = this.getUserById(userId);
    if (!user) return null;
    const coach = user.coachId
      ? this.getCoachById(user.coachId)
      : (user.role === 'COACH' ? this.getCoachByUserId(user.id) : null);

    const base = this.toPublicUser(user, coach);
    if (user.role === 'COACH' && coach) {
      return {
        ...base,
        coachProfile: {
          id: coach.id,
          specialization: coach.specialization || coach.role || '',
          experience: coach.experience || '',
          bio: coach.bio || '',
          batches: coach.batches || [],
          totalSessions: coach.totalSessions ?? 0,
          coachingHours: coach.coachingHours ?? 0,
          availabilityStatus: coach.status || 'Free',
        },
      };
    }
    return base;
  }

  updateUserProfile(userId, updates) {
    const userIndex = this.data.users.findIndex((u) => u.id === userId);
    if (userIndex === -1) return null;

    const user = this.data.users[userIndex];
    const normalizedEmail = updates.email.trim().toLowerCase();

    const duplicate = this.data.users.find(
      (u) => u.id !== userId && u.email.toLowerCase() === normalizedEmail
    );
    if (duplicate) {
      const err = new Error('This email address is already in use by another account.');
      err.code = 'EMAIL_EXISTS';
      throw err;
    }

    const displayName = updates.displayName.trim();
    user.displayName = displayName;
    user.email = normalizedEmail;
    user.phone = updates.phone ? updates.phone.trim() : '';
    user.dateOfBirth = updates.dateOfBirth || null;
    user.address = updates.address ? updates.address.trim() : '';
    user.updatedAt = new Date().toISOString();

    // Sync linked Coach record if present
    const coachRef = this.data.coaches.find(
      (c) => c.id === user.coachId || c.userId === user.id
    );
    if (coachRef) {
      const nameParts = displayName.split(/\s+/);
      coachRef.name = displayName;
      coachRef.firstName = nameParts[0] || displayName;
      coachRef.lastName = nameParts.slice(1).join(' ') || '';
      coachRef.email = normalizedEmail;
      coachRef.phone = user.phone;
    }

    this.logActivity({
      action: 'PROFILE_UPDATED',
      description: `${displayName} updated their account profile.`,
      category: 'AUTH',
      actorId: user.id,
      actorName: displayName,
      actorRole: user.role,
      entityType: 'USER',
      entityId: user.id,
    });

    this.persist();
    return this.getUserProfile(userId);
  }

  updateUserPasswordHash(userId, passwordHash) {
    const user = this.getUserById(userId);
    if (!user) return null;
    user.passwordHash = passwordHash;
    user.updatedAt = new Date().toISOString();

    this.logActivity({
      action: 'PASSWORD_CHANGED',
      description: `${user.displayName || user.email} changed their account password.`,
      category: 'AUTH',
      actorId: user.id,
      actorName: user.displayName || user.email,
      actorRole: user.role,
      entityType: 'USER',
      entityId: user.id,
    });

    this.persist();
    return true;
  }

  // COACHES
  getCoaches() {
    const today = getTodayDateString();
    return this.data.coaches.map((c) => {
      // Calculate sessions today
      const sessionsToday = this.data.sessions.filter(
        (s) => s.coachId === c.id && s.date === today && s.status !== 'Cancelled'
      ).length;

      // Calculate total sessions
      const totalSessions = this.data.sessions.filter(
        (s) => s.coachId === c.id && s.status === 'Completed'
      ).length;

      // Coaching hours
      const coachingHours = totalSessions * 1.5;

      return {
        ...c,
        sessionsToday,
        totalSessions,
        coachingHours,
      };
    });
  }

  getCoachById(id) {
    const coaches = this.getCoaches();
    return coaches.find((c) => c.id === id) || null;
  }

  getCoachByUserId(userId) {
    const coaches = this.getCoaches();
    return coaches.find((c) => c.userId === userId) || null;
  }

  addCoach(coachData, actor) {
    const id = `coach-${Date.now()}`;
    const nameParts = coachData.name.trim().split(/\s+/);
    const colors = ['mint', 'sand', 'sky', 'lilac'];
    const newCoach = {
      id,
      userId: coachData.userId || null,
      name: coachData.name.trim(),
      firstName: nameParts[0] || '',
      lastName: nameParts.slice(1).join(' ') || '',
      role: coachData.role?.trim() || `${coachData.specialization || 'Coaching Staff'}`,
      specialization: coachData.specialization?.trim() || 'General Coaching',
      phone: coachData.phone?.trim() || '',
      email: coachData.email?.trim() || '',
      status: 'Free',
      color: colors[this.data.coaches.length % colors.length],
      experience: coachData.experience || '3 years',
      bio: coachData.bio || 'Academy coaching professional.',
      batches: coachData.batches || ['Under 14 · Cricket'],
      rating: 5.0,
    };

    this.data.coaches.push(newCoach);

    this.logActivity({
      action: 'COACH_REGISTERED',
      description: `New coach ${newCoach.name} registered.`,
      category: 'COACH',
      actorId: actor?.id,
      actorName: actor?.displayName || 'Admin',
      actorRole: actor?.role || 'ADMIN',
      entityType: 'COACH',
      entityId: id,
      details: { specialization: newCoach.specialization },
    });

    this.notify({
      role: 'ADMIN',
      title: 'New coach registered',
      body: `${newCoach.name} has been added to the academy roster.`,
      type: 'COACH',
    });

    this.persist();
    return newCoach;
  }

  updateCoachProfile(id, updates, actor) {
    const coachIndex = this.data.coaches.findIndex((c) => c.id === id);
    if (coachIndex === -1) return null;

    const existing = this.data.coaches[coachIndex];
    const allowed = ['phone', 'specialization', 'bio', 'experience'];
    for (const key of allowed) {
      if (updates[key] !== undefined) {
        existing[key] = updates[key];
      }
    }

    this.logActivity({
      action: 'COACH_PROFILE_UPDATED',
      description: `Profile for coach ${existing.name} was updated.`,
      category: 'COACH',
      actorId: actor?.id,
      actorName: actor?.displayName || existing.name,
      actorRole: actor?.role || 'COACH',
      entityType: 'COACH',
      entityId: id,
    });

    this.persist();
    return existing;
  }

  // STATUS MANAGEMENT: Strictly enforce coach self-service
  updateCoachStatus(id, newStatus, actor) {
    if (!['Free', 'In Session', 'Absent'].includes(newStatus)) {
      throw new Error(`Invalid status: ${newStatus}`);
    }

    const coachIndex = this.data.coaches.findIndex((c) => c.id === id);
    if (coachIndex === -1) {
      throw new Error('Coach not found');
    }

    const coach = this.data.coaches[coachIndex];
    const today = getTodayDateString();

    // Validation: prevent marking Free while active session is ongoing
    if (newStatus === 'Free') {
      const activeSession = this.data.sessions.find(
        (s) => s.coachId === id && s.date === today && s.status === 'Ongoing'
      );
      if (activeSession) {
        throw new Error('Cannot set status to Free while an assigned session is ongoing.');
      }
    }

    // Validation: absent coach cannot be marked In Session without checking in
    if (newStatus === 'In Session' && coach.status === 'Absent') {
      throw new Error('Coach must check in before starting a training session.');
    }

    const oldStatus = coach.status;
    coach.status = newStatus;

    this.logActivity({
      action: 'COACH_STATUS_CHANGED',
      description: `Coach ${coach.name} changed status from ${oldStatus} to ${newStatus}.`,
      category: 'COACH',
      actorId: actor?.id,
      actorName: actor?.displayName || coach.name,
      actorRole: actor?.role || 'COACH',
      entityType: 'COACH',
      entityId: id,
      details: { oldStatus, newStatus },
    });

    if (newStatus === 'Absent') {
      this.notify({
        role: 'ADMIN',
        title: 'Coach marked absent',
        body: `${coach.name} has updated availability to Absent for today.`,
        type: 'ATTENDANCE',
      });
    }

    this.persist();
    return coach;
  }

  // SESSIONS
  getSessions(filters = {}) {
    let list = [...this.data.sessions];
    if (filters.status && filters.status !== 'ALL') {
      list = list.filter((s) => s.status.toLowerCase() === filters.status.toLowerCase());
    }
    if (filters.coachId) {
      list = list.filter((s) => s.coachId === filters.coachId);
    }
    if (filters.date) {
      list = list.filter((s) => s.date === filters.date);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.batchName?.toLowerCase().includes(q) ||
          s.coachName?.toLowerCase().includes(q)
      );
    }
    // Sort chronological
    return list.sort((a, b) => {
      const da = `${a.date}T${a.startTime}`;
      const db = `${b.date}T${b.startTime}`;
      return da.localeCompare(db);
    });
  }

  getSessionById(id) {
    return this.data.sessions.find((s) => s.id === id) || null;
  }

  createSession(data, actor) {
    // Check conflicts for same coach at overlapping times
    const conflicting = this.data.sessions.find(
      (s) =>
        s.coachId === data.coachId &&
        s.date === data.date &&
        s.status !== 'Cancelled' &&
        !(data.endTime <= s.startTime || data.startTime >= s.endTime)
    );

    if (conflicting) {
      throw new Error(`Schedule conflict: Coach already has "${conflicting.title}" from ${conflicting.startTime} to ${conflicting.endTime}.`);
    }

    const coach = this.getCoachById(data.coachId);
    const newSession = {
      id: `sess-${Date.now()}`,
      title: data.title.trim(),
      trainingType: data.trainingType || 'General Practice',
      coachId: data.coachId,
      coachName: coach ? coach.name : 'Assigned Coach',
      batchName: data.batchName || 'Under 14 · Cricket',
      location: data.location || 'Ground 1',
      date: data.date,
      startTime: data.startTime,
      endTime: data.endTime,
      status: data.status || 'Upcoming',
      description: data.description || '',
      createdAt: new Date().toISOString(),
    };

    this.data.sessions.push(newSession);

    // Notify coach
    if (coach?.userId) {
      this.notify({
        userId: coach.userId,
        role: 'COACH',
        title: 'New training session assigned',
        body: `You have been assigned to "${newSession.title}" on ${newSession.date} at ${newSession.startTime}.`,
        type: 'SESSION',
      });
    }

    this.logActivity({
      action: 'SESSION_CREATED',
      description: `Training session "${newSession.title}" created and assigned to ${newSession.coachName}.`,
      category: 'SESSION',
      actorId: actor?.id,
      actorName: actor?.displayName || 'Admin',
      actorRole: actor?.role || 'ADMIN',
      entityType: 'SESSION',
      entityId: newSession.id,
      details: { date: newSession.date, time: `${newSession.startTime} - ${newSession.endTime}` },
    });

    this.persist();
    return newSession;
  }

  updateSession(id, updates, actor) {
    const session = this.getSessionById(id);
    if (!session) throw new Error('Session not found');

    const prevDate = session.date;
    const prevTime = `${session.startTime} - ${session.endTime}`;

    const allowed = ['title', 'trainingType', 'coachId', 'batchName', 'location', 'date', 'startTime', 'endTime', 'description'];
    for (const key of allowed) {
      if (updates[key] !== undefined) session[key] = updates[key];
    }

    if (updates.coachId) {
      const coach = this.getCoachById(updates.coachId);
      session.coachName = coach ? coach.name : session.coachName;
    }

    const isRescheduled = updates.date && updates.date !== prevDate || updates.startTime || updates.endTime;

    this.logActivity({
      action: isRescheduled ? 'SESSION_RESCHEDULED' : 'SESSION_UPDATED',
      description: isRescheduled
        ? `Session "${session.title}" rescheduled to ${session.date} (${session.startTime} - ${session.endTime}).`
        : `Session "${session.title}" details updated.`,
      category: 'SESSION',
      actorId: actor?.id,
      actorName: actor?.displayName || 'Admin',
      actorRole: actor?.role || 'ADMIN',
      entityType: 'SESSION',
      entityId: id,
    });

    // Notify coach
    const coach = this.getCoachById(session.coachId);
    if (coach?.userId) {
      this.notify({
        userId: coach.userId,
        role: 'COACH',
        title: isRescheduled ? 'Session rescheduled' : 'Session updated',
        body: `Session "${session.title}" has been updated. New schedule: ${session.date} from ${session.startTime} to ${session.endTime}.`,
        type: 'SESSION',
      });
    }

    this.persist();
    return session;
  }

  cancelSession(id, reason, actor) {
    const session = this.getSessionById(id);
    if (!session) throw new Error('Session not found');

    session.status = 'Cancelled';
    session.cancellationReason = reason || 'Cancelled by administration.';

    this.logActivity({
      action: 'SESSION_CANCELLED',
      description: `Session "${session.title}" was cancelled. Reason: ${session.cancellationReason}`,
      category: 'SESSION',
      actorId: actor?.id,
      actorName: actor?.displayName || 'Admin',
      actorRole: actor?.role || 'ADMIN',
      entityType: 'SESSION',
      entityId: id,
    });

    const coach = this.getCoachById(session.coachId);
    if (coach?.userId) {
      this.notify({
        userId: coach.userId,
        role: 'COACH',
        title: 'Session cancelled',
        body: `Your session "${session.title}" on ${session.date} has been cancelled.`,
        type: 'SESSION',
      });
    }

    this.persist();
    return session;
  }

  startSession(id, actor) {
    const session = this.getSessionById(id);
    if (!session) throw new Error('Session not found');

    session.status = 'Ongoing';
    session.actualStart = new Date().toISOString();

    // Update coach status to In Session
    const coach = this.data.coaches.find((c) => c.id === session.coachId);
    if (coach && coach.status !== 'Absent') {
      coach.status = 'In Session';
    }

    this.logActivity({
      action: 'SESSION_STARTED',
      description: `Training session "${session.title}" started on ${session.location}.`,
      category: 'SESSION',
      actorId: actor?.id,
      actorName: actor?.displayName || (coach ? coach.name : 'Coach'),
      actorRole: actor?.role || 'COACH',
      entityType: 'SESSION',
      entityId: id,
    });

    this.notify({
      role: 'ADMIN',
      title: 'Training session started',
      body: `"${session.title}" is now underway at ${session.location} with coach ${session.coachName}.`,
      type: 'SESSION',
    });

    this.persist();
    return session;
  }

  completeSession(id, actor) {
    const session = this.getSessionById(id);
    if (!session) throw new Error('Session not found');

    session.status = 'Completed';
    session.actualEnd = new Date().toISOString();

    // Check if coach has other ongoing sessions right now
    const today = getTodayDateString();
    const otherOngoing = this.data.sessions.find(
      (s) => s.id !== id && s.coachId === session.coachId && s.date === today && s.status === 'Ongoing'
    );

    const coach = this.data.coaches.find((c) => c.id === session.coachId);
    if (coach && !otherOngoing && coach.status !== 'Absent') {
      coach.status = 'Free';
    }

    this.logActivity({
      action: 'SESSION_COMPLETED',
      description: `Training session "${session.title}" marked completed.`,
      category: 'SESSION',
      actorId: actor?.id,
      actorName: actor?.displayName || (coach ? coach.name : 'Coach'),
      actorRole: actor?.role || 'COACH',
      entityType: 'SESSION',
      entityId: id,
    });

    this.persist();
    return session;
  }

  // ATTENDANCE
  getAttendance(filters = {}) {
    let list = [...this.data.attendance];
    if (filters.date) {
      list = list.filter((a) => a.date === filters.date);
    }
    if (filters.coachId) {
      list = list.filter((a) => a.coachId === filters.coachId);
    }
    return list.sort((a, b) => (b.checkInAt || '').localeCompare(a.checkInAt || ''));
  }

  checkInCoach(coachId, actor, note = '') {
    const today = getTodayDateString();
    const existing = this.data.attendance.find((a) => a.coachId === coachId && a.date === today);

    if (existing && existing.checkInAt && !existing.checkOutAt) {
      throw new Error('Coach has already checked in for today.');
    }

    const coach = this.getCoachById(coachId);
    if (!coach) throw new Error('Coach not found');

    const now = new Date().toISOString();
    let record;
    if (existing) {
      existing.checkInAt = now;
      existing.checkOutAt = null;
      existing.status = 'Present';
      existing.note = note || 'Checked in';
      record = existing;
    } else {
      record = {
        id: `att-${Date.now()}`,
        coachId,
        coachName: coach.name,
        date: today,
        checkInAt: now,
        checkOutAt: null,
        status: 'Present',
        note: note || 'Checked in',
      };
      this.data.attendance.push(record);
    }

    // Update coach status to Free
    const coachRef = this.data.coaches.find((c) => c.id === coachId);
    if (coachRef) {
      coachRef.status = 'Free';
    }

    this.logActivity({
      action: 'COACH_CHECK_IN',
      description: `Coach ${coach.name} checked in at ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
      category: 'ATTENDANCE',
      actorId: actor?.id,
      actorName: actor?.displayName || coach.name,
      actorRole: actor?.role || 'COACH',
      entityType: 'ATTENDANCE',
      entityId: record.id,
      details: { time: now },
    });

    this.notify({
      role: 'ADMIN',
      title: 'Coach checked in',
      body: `${coach.name} reported to the academy and checked in for today.`,
      type: 'ATTENDANCE',
    });

    this.persist();
    return record;
  }

  checkOutCoach(coachId, actor) {
    const today = getTodayDateString();
    const record = this.data.attendance.find((a) => a.coachId === coachId && a.date === today);

    if (!record || !record.checkInAt) {
      throw new Error('Cannot check out: No active check-in record found for today.');
    }
    if (record.checkOutAt) {
      throw new Error('Coach has already checked out for today.');
    }

    const now = new Date().toISOString();
    record.checkOutAt = now;

    // Check if coach is still conducting an active session
    const activeSession = this.data.sessions.find(
      (s) => s.coachId === coachId && s.date === today && s.status === 'Ongoing'
    );
    if (activeSession) {
      throw new Error('Cannot check out while conducting an ongoing session. Please complete the session first.');
    }

    // Set coach status to Absent (Off duty)
    const coachRef = this.data.coaches.find((c) => c.id === coachId);
    if (coachRef) {
      coachRef.status = 'Absent';
    }

    this.logActivity({
      action: 'COACH_CHECK_OUT',
      description: `Coach ${coachRef?.name || coachId} checked out.`,
      category: 'ATTENDANCE',
      actorId: actor?.id,
      actorName: actor?.displayName || (coachRef ? coachRef.name : 'Coach'),
      actorRole: actor?.role || 'COACH',
      entityType: 'ATTENDANCE',
      entityId: record.id,
      details: { time: now },
    });

    this.notify({
      role: 'ADMIN',
      title: 'Coach checked out',
      body: `${coachRef?.name || 'Coach'} has checked out for the day.`,
      type: 'ATTENDANCE',
    });

    this.persist();
    return record;
  }

  attendanceCorrection(data, actor) {
    const coach = this.getCoachById(data.coachId);
    if (!coach) throw new Error('Coach not found');

    const record = {
      id: `att-corr-${Date.now()}`,
      coachId: data.coachId,
      coachName: coach.name,
      date: data.date,
      checkInAt: data.checkInAt || null,
      checkOutAt: data.checkOutAt || null,
      status: data.status || 'Present',
      note: `Correction by Admin: ${data.reason}`,
      isCorrection: true,
      correctedBy: actor?.displayName || 'Admin',
    };

    this.data.attendance.push(record);

    this.logActivity({
      action: 'ATTENDANCE_CORRECTION',
      description: `Attendance correction recorded for ${coach.name} on ${data.date}: ${data.reason}`,
      category: 'ATTENDANCE',
      actorId: actor?.id,
      actorName: actor?.displayName || 'Admin',
      actorRole: 'ADMIN',
      entityType: 'ATTENDANCE',
      entityId: record.id,
      details: { reason: data.reason, date: data.date },
    });

    this.persist();
    return record;
  }

  // FEES
  getFees(filters = {}) {
    let list = [...this.data.fees];
    if (filters.status && filters.status !== 'ALL') {
      list = list.filter((f) => f.status.toUpperCase() === filters.status.toUpperCase());
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (f) =>
          f.playerName.toLowerCase().includes(q) ||
          f.guardianName.toLowerCase().includes(q) ||
          f.package.toLowerCase().includes(q)
      );
    }
    return list;
  }

  getFeeSummary() {
    const fees = this.data.fees;
    const totalCollectedThisMonth = fees.reduce((acc, f) => acc + f.paidAmount, 0);
    const totalOutstanding = fees.reduce((acc, f) => acc + f.dueAmount, 0);
    const pendingCount = fees.filter((f) => f.status === 'PENDING' || f.status === 'OVERDUE').length;

    // Recent payments
    const recentPayments = [];
    for (const f of fees) {
      for (const p of f.payments || []) {
        recentPayments.push({
          ...p,
          playerName: f.playerName,
          package: f.package,
        });
      }
    }
    recentPayments.sort((a, b) => b.paidAt.localeCompare(a.paidAt));

    return {
      totalCollectedThisMonth,
      totalOutstanding,
      pendingCount,
      recentPayments: recentPayments.slice(0, 5),
    };
  }

  recordPayment(data, actor) {
    const feeRecord = this.data.fees.find((f) => f.id === data.feeId);
    if (!feeRecord) throw new Error('Fee record not found');

    const paymentAmount = Number(data.amount);
    if (isNaN(paymentAmount) || paymentAmount <= 0) {
      throw new Error('Payment amount must be greater than zero.');
    }

    const payment = {
      id: `pay-${Date.now()}`,
      amount: paymentAmount,
      method: data.method || 'CASH',
      reference: data.reference || `REF-${Date.now().toString().slice(-6)}`,
      paidAt: new Date().toISOString(),
      note: data.note || 'Manual fee collection',
    };

    feeRecord.payments.push(payment);
    feeRecord.paidAmount += paymentAmount;
    feeRecord.dueAmount = Math.max(0, feeRecord.billedAmount - feeRecord.paidAmount);
    feeRecord.lastPaymentDate = payment.paidAt;
    feeRecord.status = feeRecord.dueAmount === 0 ? 'PAID' : 'PENDING';

    this.logActivity({
      action: 'FEE_PAYMENT_RECORDED',
      description: `Payment of ₹${paymentAmount.toLocaleString()} received for ${feeRecord.playerName} (${feeRecord.package}).`,
      category: 'FEE',
      actorId: actor?.id,
      actorName: actor?.displayName || 'Admin',
      actorRole: actor?.role || 'ADMIN',
      entityType: 'PAYMENT',
      entityId: payment.id,
      details: { amount: paymentAmount, method: payment.method, reference: payment.reference },
    });

    this.notify({
      role: 'ADMIN',
      title: 'Fee payment recorded',
      body: `₹${paymentAmount.toLocaleString()} collected for ${feeRecord.playerName}. Outstanding: ₹${feeRecord.dueAmount.toLocaleString()}.`,
      type: 'FEE',
    });

    this.persist();
    return { feeRecord, payment };
  }

  // NOTIFICATIONS
  getNotifications(userId, role) {
    return this.data.notifications.filter((n) => {
      if (role === 'ADMIN') return n.role === 'ADMIN';
      return n.userId === userId || n.role === 'COACH';
    });
  }

  markNotificationRead(id) {
    const notif = this.data.notifications.find((n) => n.id === id);
    if (notif) {
      notif.readAt = new Date().toISOString();
      this.persist();
    }
    return notif;
  }

  markAllNotificationsRead(userId, role) {
    const now = new Date().toISOString();
    for (const n of this.data.notifications) {
      if (role === 'ADMIN' && n.role === 'ADMIN') {
        n.readAt = now;
      } else if (role === 'COACH' && (n.userId === userId || n.role === 'COACH')) {
        n.readAt = now;
      }
    }
    this.persist();
    return { ok: true };
  }

  // ACTIVITY LOGS
  getActivityLogs(filters = {}) {
    let list = [...this.data.activityLogs];
    if (filters.category && filters.category !== 'ALL') {
      list = list.filter((l) => l.category.toUpperCase() === filters.category.toUpperCase());
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (l) =>
          l.description.toLowerCase().includes(q) ||
          l.actorName.toLowerCase().includes(q) ||
          l.action.toLowerCase().includes(q)
      );
    }
    return list;
  }

  // ADMIN DASHBOARD OVERVIEW ANALYTICS
  getAdminOverview() {
    const today = getTodayDateString();
    const coaches = this.getCoaches();

    const inSessionCoaches = coaches.filter((c) => c.status === 'In Session').length;
    const freeCoaches = coaches.filter((c) => c.status === 'Free').length;
    const absentCoaches = coaches.filter((c) => c.status === 'Absent').length;
    const presentCoaches = inSessionCoaches + freeCoaches;

    const todaySessions = this.data.sessions.filter((s) => s.date === today && s.status !== 'Cancelled');
    const ongoingSessions = todaySessions.filter((s) => s.status === 'Ongoing').length;
    const upcomingSessions = todaySessions.filter((s) => s.status === 'Upcoming').length;
    const completedSessions = todaySessions.filter((s) => s.status === 'Completed').length;

    const feeSummary = this.getFeeSummary();

    // Today's activities
    const todayLogs = this.data.activityLogs.filter((l) => l.createdAt.slice(0, 10) === today);

    // Weekly attendance trend simulation/calculation
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weeklyTrend = days.map((d, index) => ({
      day: d,
      rate: [88, 92, 95, 90, 94, 98, 96][index],
      present: [5, 5, 6, 5, 6, 6, 6][index],
      total: 6,
    }));

    // Training session statistics by type
    const sessionTypes = {
      Batting: this.data.sessions.filter((s) => s.trainingType === 'Batting').length,
      Bowling: this.data.sessions.filter((s) => s.trainingType === 'Bowling').length,
      Fielding: this.data.sessions.filter((s) => s.trainingType === 'Fielding').length,
      Fitness: this.data.sessions.filter((s) => s.trainingType === 'Fitness').length,
      'General Practice': this.data.sessions.filter((s) => s.trainingType === 'General Practice').length,
    };

    // Coach workload distribution
    const coachWorkload = coaches.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      sessionsToday: c.sessionsToday,
      totalSessions: c.totalSessions,
      coachingHours: c.coachingHours,
      status: c.status,
    }));

    return {
      totalCoaches: coaches.length,
      presentCoaches,
      inSessionCoaches,
      absentCoaches,
      ongoingSessions,
      upcomingSessions,
      completedSessions,
      totalSessionsToday: todaySessions.length,
      feeSummary,
      todayLogs: todayLogs.slice(0, 10),
      weeklyTrend,
      sessionTypes,
      coachWorkload,
    };
  }
}

export const store = new AcademyStore();
