import type { Notification, Prisma } from '@prisma/client';
import type { NotificationDto } from '@teamflow/shared';
import { prisma } from '../../db/prisma';
import { emitToUser } from '../../realtime/events';

export function toNotificationDto(notification: Notification): NotificationDto {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    link: notification.link,
    readAt: notification.readAt ? notification.readAt.toISOString() : null,
    createdAt: notification.createdAt.toISOString(),
  };
}

export async function notify(params: {
  userId: string;
  type: NotificationDto['type'];
  title: string;
  body: string;
  link?: string;
  metadata?: Prisma.InputJsonValue;
}) {
  const created = await prisma.notification.create({ data: params });
  const dto = toNotificationDto(created);
  emitToUser(params.userId, 'notification:new', dto);
  return dto;
}

export async function listNotifications(userId: string) {
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { data: items.map(toNotificationDto), unreadCount };
}

export async function markNotificationRead(userId: string, notificationId: string) {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: new Date() },
  });
  return result.count > 0;
}

export async function markAllNotificationsRead(userId: string) {
  return prisma.notification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() },
  });
}
