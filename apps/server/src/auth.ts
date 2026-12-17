import type { FastifyRequest } from 'fastify';
import type { Db } from './db.ts';
import { hashToken } from './db.ts';
import { HttpError } from './economy.ts';
import type { WorkerRow } from './engine.ts';

export interface UserRow {
  uid: string;
  nickname: string;
  food_grains: number;
  reputation: number;
  trust_tier: number;
}

function bearer(req: FastifyRequest): string {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) throw new HttpError(401, '请先登录');
  return h.slice(7).trim();
}

export function requireUser(db: Db, req: FastifyRequest): UserRow {
  const user = db.get<UserRow>(
    `SELECT uid, nickname, food_grains, reputation, trust_tier FROM users WHERE token_hash = ? AND is_system = 0`,
    hashToken(bearer(req)),
  );
  if (!user) throw new HttpError(401, '登录已失效');
  db.run(`UPDATE users SET last_active_at = ? WHERE uid = ?`, Date.now(), user.uid);
  return user;
}

export function requireWorker(db: Db, req: FastifyRequest): WorkerRow {
  const worker = db.get<WorkerRow>(
    `SELECT worker_id, owner_uid, kind FROM workers WHERE token_hash = ?`, hashToken(bearer(req)),
  );
  if (!worker) throw new HttpError(401, 'Worker 令牌无效');
  return worker;
}
