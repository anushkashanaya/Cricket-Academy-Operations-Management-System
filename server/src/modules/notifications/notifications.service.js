export async function createNotification(prisma, { userId, title, body }) {
  if (!userId) return null;
  return prisma.notification.create({
    data: { userId, title, body },
  });
}

export async function notifyAdmins(prisma, { title, body }) {
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN', status: 'ACTIVE' },
    select: { id: true },
  });
  if (!admins.length) return [];
  return prisma.notification.createMany({
    data: admins.map((admin) => ({ userId: admin.id, title, body })),
  });
}
