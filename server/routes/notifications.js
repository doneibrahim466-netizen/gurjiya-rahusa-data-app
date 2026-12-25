import express from 'express';
import { getDb } from '../db/index.js';
import { requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    const items = await db.listNotifications(req.user.id, 40);
    const unread = items.filter((n) => n.user_id && !n.is_read).length;
    res.json({ notifications: items, unread_count: unread });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    await db.markAllNotificationsRead(req.user.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const db = await getDb();
    await db.markNotificationRead(req.params.id, req.user.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

export default router;
