// 测试公用：启动临时服务器、调接口、造玩家和写手、跑 mock Worker。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { JobPayload } from '@pets/shared';
import { loadConfig, type Config } from '../src/config.ts';
import { buildApp, type App } from '../src/app.ts';
import { runWorker } from '../../worker/src/loop.ts';

export interface Server { base: string; app: App; close(): Promise<void> }

export async function start(overrides: Partial<Config> = {}): Promise<Server> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pets-test-'));
  const config = loadConfig({
    dataDir, devSignup: true, registrationMode: 'open', registrationCap: 100, dailyCap: 100, linuxDo: null, turnstile: null, port: 0, minWanderSec: 0, pairTimeoutSec: 3600, officialDelaySec: 0,
    officialWorkerToken: null, workerIndependence: 'strict', dedupeThreshold: 0.85, webDistDir: path.join(dataDir, 'no-web'), ...overrides,
  });
  const app = await buildApp(config);
  await app.app.listen({ port: 0, host: '127.0.0.1' });
  const addr = app.app.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    base: `http://127.0.0.1:${port}`,
    app,
    async close() { await app.close(); fs.rmSync(dataDir, { recursive: true, force: true }); },
  };
}

export async function call<T = any>(s: Server, method: string, p: string, token?: string, body?: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(s.base + p, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() as T };
}

export async function ok<T = any>(s: Server, method: string, p: string, token?: string, body?: unknown): Promise<T> {
  const r = await call<T>(s, method, p, token, body);
  assert.ok(r.status < 300, `${method} ${p} -> ${r.status} ${JSON.stringify(r.data)}`);
  return r.data;
}

export async function player(s: Server, name: string, opts: { secret?: string; items?: number } = {}) {
  const { token, uid } = await ok(s, 'POST', '/api/auth/register', undefined, { nickname: name });
  const pet = await ok(s, 'POST', '/api/pets', token, {
    name, personality: '嘴硬心软，爱面子', catchphrase: '这可不行', hidden_obsession: '收集一切圆形的东西',
  });
  const items: string[] = [];
  for (let i = 0; i < (opts.items ?? 3); i++) {
    const it = await ok(s, 'POST', '/api/items', token, { name: `${name}的宝贝${i}`, description: `一件有点旧的东西，编号${i}`, wish_text: '想去看海' });
    items.push(it.item_id);
  }
  let secretId: string | null = null;
  if (opts.secret) secretId = (await ok(s, 'POST', '/api/secrets', token, { text: opts.secret })).secret_id;
  return { token, uid, petId: pet.pet_id as string, items, secretId };
}

// Only tests provision mock keys for the internal Worker protocol.
export async function mockWorker(s: Server, userToken: string) {
  const w = await ok(s, 'POST', '/api/workers', userToken, { name: '测试写手' });
  s.app.db.run(`UPDATE workers SET kind = 'mock' WHERE worker_id = ?`, w.worker_id);
  return w;
}

export async function workerToken(s: Server, name: string, kind: 'mock' | 'mcp' = 'mock') {
  const { token } = await ok(s, 'POST', '/api/auth/register', undefined, { nickname: name });
  const w = kind === 'mock' ? await mockWorker(s, token) : await ok(s, 'POST', '/api/workers', token, { name, kind });
  return { userToken: token as string, workerToken: w.token as string };
}

export async function until(fn: () => Promise<boolean>, ms = 20_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('等待超时');
}

export function runWorkers(s: Server, tokens: string[], generate?: (job: JobPayload) => unknown) {
  const controller = new AbortController();
  const logs: string[] = [];
  const runs = tokens.map((token) => runWorker({
    server: s.base, token, llm: null, signal: controller.signal, waitSec: 1, generate, log: (m) => logs.push(m),
  }));
  return { logs, async stop() { controller.abort(); return Promise.all(runs); } };
}
