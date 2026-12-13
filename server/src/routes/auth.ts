import crypto from 'node:crypto';
import { Router } from 'express';
import { loginSchema, registerSchema } from '../../../shared/src/index.js';
import {
  AuthedRequest,
  hashPassword,
  requireAuth,
  signAuthToken,
  verifyPassword,
} from '../auth.js';
import type { DbClient } from '../db.js';
import { mapBusinessRow } from '../mappers.js';
import { createDefaultBusinessForUser, seedDemoWorkspaceIfMissing } from '../seed.js';

export function createAuthRouter(db: DbClient): Router {
  const router = Router();

  router.post('/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const userId = crypto.randomUUID();
      const now = new Date().toISOString();

      try {
        await db.transaction(async (tx) => {
          const existing = await tx.queryOne<{ id: string }>(
            'SELECT id FROM users WHERE email = ?',
            [email],
          );
          if (existing) {
            const conflictErr = new Error('An account with this email already exists') as Error & {
              status?: number;
            };
            conflictErr.status = 409;
            throw conflictErr;
          }

          await tx.execute(
            'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
            [userId, email, parsed.data.name, hashPassword(parsed.data.password), now],
          );

          await createDefaultBusinessForUser(tx, {
            userId,
            name: parsed.data.businessName || `${parsed.data.name}'s Enterprise`,
            stateCode: parsed.data.stateCode || '27',
            email,
          });
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          (err as { status?: number })?.status === 409 ||
          code === '23505' ||
          msg.includes('unique') ||
          msg.includes('duplicate')
        ) {
          res.status(409).json({ error: 'An account with this email already exists' });
          return;
        }
        throw err;
      }

      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [userId],
      );

      const user = { id: userId, email, name: parsed.data.name };
      const token = signAuthToken(user);

      res.status(201).json({
        token,
        user,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const userRow = await db.queryOne<{
        id: string;
        email: string;
        name: string;
        password_hash: string;
      }>('SELECT id, email, name, password_hash FROM users WHERE email = ?', [email]);

      if (!userRow || !verifyPassword(parsed.data.password, userRow.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [userRow.id],
      );

      const user = { id: userRow.id, email: userRow.email, name: userRow.name };
      const token = signAuthToken(user);

      res.json({
        token,
        user,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/demo', async (_req, res, next) => {
    try {
      const demoUser = await seedDemoWorkspaceIfMissing(db, hashPassword);
      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [demoUser.id],
      );
      const token = signAuthToken(demoUser);
      res.json({
        token,
        user: demoUser,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [req.user!.id],
      );
      res.json({
        user: req.user,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
