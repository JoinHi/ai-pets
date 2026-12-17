// Worker 主循环：长轮询领任务 → 定时心跳 → 生成 → 提交。一次只干一个任务。

import type { ClaimResponse, JobPayload, SubmitResponse } from '@pets/shared';
import { chat, parseJsonLoose, type LlmOptions } from './llm.ts';
import { mockOutput } from './mock.ts';

export interface WorkerOptions {
  server: string;
  token: string;
  /** null 表示 mock 模式。 */
  llm: LlmOptions | null;
  signal?: AbortSignal;
  log?: (msg: string) => void;
  /** 领任务时最长等待秒数。 */
  waitSec?: number;
  /** 自定义生成函数（测试用），优先于 llm 和 mock。 */
  generate?: (job: JobPayload) => Promise<unknown> | unknown;
}

export interface WorkerStats {
  accepted: number;
  rejected: number;
  failed: number;
}

class HttpFail extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function api<T>(opts: WorkerOptions, path: string, body: unknown): Promise<{ status: number; data: T }> {
  const res = await fetch(`${opts.server.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${opts.token}` },
    body: JSON.stringify(body ?? {}),
    signal: opts.signal,
  });
  const data = await res.json().catch(() => ({})) as T & { error?: string };
  if (!res.ok && res.status !== 422) throw new HttpFail(res.status, data.error ?? `HTTP ${res.status}`);
  return { status: res.status, data };
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

async function generate(opts: WorkerOptions, job: JobPayload): Promise<{ output: unknown; model: string }> {
  if (opts.generate) return { output: await opts.generate(job), model: 'custom' };
  if (!opts.llm) return { output: mockOutput(job), model: 'mock' };
  let lastErr: unknown;
  // 模型偶尔会吐出坏 JSON，本地重试一次再放弃
  for (let i = 0; i < 2; i++) {
    try {
      return { output: parseJsonLoose(await chat(opts.llm, job)), model: opts.llm.model };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

export async function runWorker(opts: WorkerOptions): Promise<WorkerStats> {
  const log = opts.log ?? ((m: string) => console.log(`[${new Date().toLocaleTimeString()}] ${m}`));
  const stats: WorkerStats = { accepted: 0, rejected: 0, failed: 0 };

  while (!opts.signal?.aborted) {
    let job: JobPayload | null;
    try {
      job = (await api<ClaimResponse>(opts, '/api/jobs/claim', { wait_sec: opts.waitSec ?? 25 })).data.job;
    } catch (e) {
      if (opts.signal?.aborted) break;
      if (e instanceof HttpFail && e.status === 401) { log(`令牌无效，退出：${e.message}`); break; }
      log(`领任务失败，5 秒后重试：${(e as Error).message}`);
      await sleep(5000, opts.signal);
      continue;
    }
    if (!job) continue;

    const label = `${job.stage}${job.part ? `#${job.part}` : ''}`;
    log(`领到 ${label}（奇遇 ${job.encounter_id}，奖励 ${job.reward_grains} 粒）`);
    const beat = setInterval(() => {
      api(opts, `/api/jobs/${job.job_id}/heartbeat`, {}).catch(() => {});
    }, Math.max(10, Math.min(60, job.lock_seconds / 3)) * 1000);

    try {
      const started = Date.now();
      const { output, model } = await generate(opts, job);
      const { status, data } = await api<SubmitResponse>(opts, `/api/jobs/${job.job_id}/submit`, { output, model_name: model });
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      if (status === 200 && data.accepted) {
        stats.accepted++;
        log(`✓ ${label} 通过（${secs}s）`);
      } else {
        stats.rejected++;
        log(`✗ ${label} 被退回${data.can_retry ? `（还能重交 ${data.retries_left} 次，马上重写）` : ''}：${(data.errors ?? []).join('；')}`);
      }
    } catch (e) {
      stats.failed++;
      log(`✗ ${label} 失败，放回队列：${(e as Error).message}`);
      await api(opts, `/api/jobs/${job.job_id}/abandon`, {}).catch(() => {});
    } finally {
      clearInterval(beat);
    }
  }
  return stats;
}
