// Worker 协议：长轮询领取 → 心跳续期 → 提交（或放弃）。

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ClaimResponse } from '@pets/shared';
import { requireWorker } from '../auth.ts';
import type { Engine } from '../engine.ts';

const ClaimBody = z.object({ wait_sec: z.number().min(0).max(30).default(25) }).default({ wait_sec: 25 });
const SubmitBody = z.object({ output: z.unknown(), model_name: z.string().max(100).optional() });

export function workerRoutes(app: FastifyInstance, engine: Engine) {
  const db = engine.db;

  app.post('/api/jobs/claim', async (req, reply): Promise<ClaimResponse> => {
    const worker = requireWorker(db, req);
    app.limit(req, 'claim:' + worker.worker_id, 120, 60_000);
    const { wait_sec } = ClaimBody.parse(req.body ?? {});
    const deadline = Date.now() + wait_sec * 1000;
    let disconnected = false;
    reply.raw.once('close', () => {
      if (!reply.raw.writableEnded) disconnected = true;
    });
    for (;;) {
      if (disconnected || reply.raw.destroyed) return { job: null };
      const job = engine.claim(worker, Date.now());
      if (job) return { job };
      const left = deadline - Date.now();
      if (left <= 0 || disconnected) return { job: null };
      // 有新活时会被立即唤醒；官方 Worker 的延迟窗口这类“到点才可领”的情况靠超时重查。
      await engine.waitForWork(Math.min(2000, left));
    }
  });

  app.post<{ Params: { id: string } }>('/api/jobs/:id/heartbeat', async (req) => {
    const worker = requireWorker(db, req);
    return engine.heartbeat(worker, req.params.id, Date.now());
  });

  app.post<{ Params: { id: string } }>('/api/jobs/:id/submit', async (req, reply) => {
    const worker = requireWorker(db, req);
    const body = SubmitBody.parse(req.body);
    const result = engine.submit(worker, req.params.id, body.output, body.model_name ?? null, Date.now());
    if (!result.accepted) reply.code(422);
    return result;
  });

  app.post<{ Params: { id: string } }>('/api/jobs/:id/abandon', async (req) => {
    const worker = requireWorker(db, req);
    engine.abandon(worker, req.params.id, Date.now());
    return { ok: true };
  });
}
