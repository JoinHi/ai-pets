import path from 'node:path';

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** 宠物最短流浪时长：故事再快写完，也要在外面待满这么久才回家（测试期默认 0，写完立刻回家；正式上线可设 MIN_WANDER_SEC=14400）。 */
  minWanderSec: number;
  /** 结伴出门超过这么久还没配上对，转为独行奇遇。 */
  pairTimeoutSec: number;
  /** 官方保底 Worker 只领等待超过这么久的任务和出门。 */
  officialDelaySec: number;
  officialWorkerToken: string | null;
  lockSec: number;
  lockMaxSec: number;
  maxJobAttempts: number;
  /** 被退回后，同一个接单者在锁定期内还能改了再交几次。 */
  maxSubmitRetries: number;
  /** MCP 接单：由玩家的 AI 助手手动写稿，锁定时间更长。 */
  mcpLockSec: number;
  /** MCP 接单：每个 Worker 每小时最多领几单（0 表示不限）。 */
  mcpMaxJobsPerHour: number;
  maxReviewRounds: number;
  /** 是否允许接取和自己宠物相关的任务（测试期默认开启，上线后可设 ALLOW_SELF_WORK=false 关闭）。 */
  allowSelfWork: boolean;
  /** strict：Worker 每场奇遇最多接 2 道工序，审稿人不能写过本场任何工序。off：关闭同场独立性限制。 */
  workerIndependence: 'strict' | 'off';
  /** strict 模式下，工序挂单超过这么久仍没有合格的人接，就放宽独立性限制（节点少时避免死锁）。 */
  strictRelaxSec: number;
  /** 日记与历史日记的相似度超过这个值视为模板化输出。 */
  dedupeThreshold: number;
  wildItemsPerDay: number;
  inviteCode: string | null;
  webDistDir: string;
}

function num(name: string, def: number): number {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`环境变量 ${name} 不是数字: ${v}`);
  return n;
}

export function loadConfig(overrides: Partial<Config> = {}): Config {
  const root = path.resolve(import.meta.dirname, '../../..');
  const base: Config = {
    port: num('PORT', 8787),
    host: process.env.HOST ?? '127.0.0.1',
    dataDir: path.resolve(process.env.DATA_DIR ?? path.join(root, 'data')),
    minWanderSec: num('MIN_WANDER_SEC', 0),
    pairTimeoutSec: num('PAIR_TIMEOUT_SEC', 12 * 3600),
    officialDelaySec: num('OFFICIAL_DELAY_SEC', 600),
    officialWorkerToken: process.env.OFFICIAL_WORKER_TOKEN || null,
    lockSec: num('LOCK_SEC', 300),
    lockMaxSec: num('LOCK_MAX_SEC', 1200),
    maxJobAttempts: num('MAX_JOB_ATTEMPTS', 6),
    maxSubmitRetries: num('MAX_SUBMIT_RETRIES', 2),
    mcpLockSec: num('MCP_LOCK_SEC', 900),
    mcpMaxJobsPerHour: num('MCP_MAX_JOBS_PER_HOUR', 60),
    maxReviewRounds: num('MAX_REVIEW_ROUNDS', 2),
    allowSelfWork: process.env.ALLOW_SELF_WORK !== 'false',
    workerIndependence: process.env.WORKER_INDEPENDENCE === 'off' ? 'off' : 'strict',
    strictRelaxSec: num('STRICT_RELAX_SEC', 600),
    dedupeThreshold: num('DEDUPE_THRESHOLD', 0.6),
    wildItemsPerDay: num('WILD_ITEMS_PER_DAY', 20),
    inviteCode: process.env.INVITE_CODE || null,
    webDistDir: path.join(root, 'apps/web/dist'),
  };
  return { ...base, ...overrides };
}
