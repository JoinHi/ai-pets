import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { LIMITS } from '@pets/shared';
import type { Config } from './config.ts';
import { Db } from './db.ts';
import { HttpError } from './economy.ts';
import { Engine } from './engine.ts';
import { Blocklist } from './safety.ts';
import { seedWorld } from './seed.ts';
import { LocalStorage } from './storage.ts';
import { playerRoutes } from './routes/player.ts';
import { workerRoutes } from './routes/worker.ts';
import { mcpRoutes } from './mcp.ts';

export interface App {
  app: FastifyInstance;
  engine: Engine;
  db: Db;
  close(): Promise<void>;
}

export async function buildApp(config: Config, opts: { logger?: boolean } = {}): Promise<App> {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const uploadsDir = path.join(config.dataDir, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const db = new Db(path.join(config.dataDir, 'pets.db'));
  seedWorld(db, config.officialWorkerToken);
  const engine = new Engine(db, config, new Blocklist(config.dataDir));
  const storage = new LocalStorage(uploadsDir);

  // forceCloseConnections：关闭时直接断开挂着的长轮询连接，Worker 会自动重连
  // 日志里抹掉 /mcp/<令牌>，避免接单令牌落进日志文件
  const logger = opts.logger
    ? {
        serializers: {
          req: (req: { method: string; url: string; ip?: string }) => ({
            method: req.method,
            url: req.url.replace(/^\/mcp\/[^/?#]+/, '/mcp/***'),
            ip: req.ip,
          }),
        },
      }
    : false;
  const app = Fastify({ logger, bodyLimit: LIMITS.uploadBytes + 64 * 1024, forceCloseConnections: true });

  for (const type of ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream']) {
    app.addContentTypeParser(type, { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
  }

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message });
    if (err instanceof ZodError) {
      return reply.code(400).send({ error: '参数不对', details: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    app.log.error(err);
    return reply.code(500).send({ error: '服务器出错了' });
  });

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/files/',
    immutable: true,
    maxAge: '365d',
    decorateReply: false,
  });

  playerRoutes(app, engine, storage);
  workerRoutes(app, engine);
  mcpRoutes(app, engine);
  app.get('/api/health', async () => ({ ok: true }));

  // 生产环境由同一个进程托管前端构建产物
  if (fs.existsSync(path.join(config.webDistDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: config.webDistDir, prefix: '/', wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/files/') && !req.url.startsWith('/mcp')) {
        return reply.sendFile('index.html', config.webDistDir);
      }
      return reply.code(404).send({ error: '没有这个接口' });
    });
  }

  const timer = setInterval(() => {
    try { engine.sweep(Date.now()); } catch (e) { app.log.error(e); }
  }, 15_000);
  timer.unref();

  return {
    app,
    engine,
    db,
    async close() {
      clearInterval(timer);
      await app.close();
      db.close();
    },
  };
}
