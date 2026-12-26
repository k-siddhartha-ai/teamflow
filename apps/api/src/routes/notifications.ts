import { Router } from 'express';
import { authenticate } from '../middleware/auth';
import { AppError, asyncHandler } from '../middleware/error';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../modules/notifications/notification.service';

export const notificationsRouter = Router();
notificationsRouter.use(authenticate);

notificationsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await listNotifications(req.user!.id));
  }),
);

notificationsRouter.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const updated = await markNotificationRead(req.user!.id, req.params.id);
    if (!updated) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    res.json({ ok: true });
  }),
);

notificationsRouter.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const result = await markAllNotificationsRead(req.user!.id);
    res.json({ ok: true, updated: result.count });
  }),
);
