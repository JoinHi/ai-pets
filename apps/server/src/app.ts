import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { ZodError } from 'zod';
import { LIMITS } from '@pets/shared';
import type { Config } from './config.ts';
import { securityHooks } from './auth.ts';
import { Db } from './db.ts';
import { HttpError } from './economy.ts';
import { Engine } from './engine.ts';
import { Blocklist } from './safety.ts';
import { seedWorld } from './seed.ts';
import { LocalStorage } from './storage.ts';
import { playerRoutes } from './routes/player.ts';
import { friendRoutes } from './routes/friends.ts';
import { workerRoutes } from './routes/worker.ts';
import { mcpRoutes } from './mcp.ts';
import { pickText, reqLang } from './serverI18n.ts';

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

  const logger = opts.logger
    ? {
        serializers: {
          req: (req: { method: string; routeOptions?: {url?: string}; ip?: string }) => ({
            method: req.method,
            url: req.routeOptions?.url ?? '[unknown]',
            ip: req.ip,
          }),
        },
      }
    : false;
  const app = Fastify({ logger, trustProxy: config.trustLocalProxy ? 'loopback' : false, bodyLimit: LIMITS.uploadBytes + 64 * 1024, forceCloseConnections: true });

  securityHooks(app, config);
  for (const type of ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream']) {
    app.addContentTypeParser(type, { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
  }

  app.setErrorHandler((err, req, reply) => {
    const lang = reqLang(req);
    if (err instanceof HttpError) return reply.code(err.status).send({ error: err.message });
    if (err instanceof ZodError) {
      return reply.code(400).send({
        error: pickText(lang, '填写内容格式不太对，请检查一下', 'Please check your input format'),
        details: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.code(status).send({ error: (err as Error).message });
    app.log.error({ type: (err as Error).name, route: req.routeOptions.url }, 'Request failed');
    return reply.code(500).send({ error: pickText(lang, '小木屋信号打了个盹，请稍后再试', 'Something hiccuped on the server—please try again') });
  });

  await app.register(fastifyStatic, {
    root: uploadsDir,
    prefix: '/files/',
    immutable: true,
    maxAge: '365d',
    decorateReply: false,
  });

  playerRoutes(app, engine, storage);
  friendRoutes(app, engine);
  workerRoutes(app, engine);
  mcpRoutes(app, engine);
  app.get('/api/health', async () => ({ ok: true }));

  if (fs.existsSync(path.join(config.webDistDir, 'index.html'))) {
    await app.register(fastifyStatic, { root: config.webDistDir, prefix: '/', wildcard: false });
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/') && !req.url.startsWith('/files/') && !req.url.startsWith('/mcp')) {
        return reply.sendFile('index.html', config.webDistDir);
      }
      return reply.code(404).send({ error: pickText(reqLang(req), '找不到这个地址', 'Endpoint not found') });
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
