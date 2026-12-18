import path from 'node:path';
import { z } from 'zod';

export const modes = z.enum(['closed', 'invite', 'limited', 'waitlist', 'open']);
export type Mode = z.infer<typeof modes>;
export const outingRulesModes = z.enum(['v2', 'shadow', 'legacy']);
export type OutingRulesMode = z.infer<typeof outingRulesModes>;
export const cap = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().max(10_000_000));

export interface Config {
  port: number;
  host: string;
  dataDir: string;
  /** 宠物最短流浪时长：故事再快写完，也要在外面待满这么久才回家（测试期默认 0，正式上线可设 MIN_WANDER_SEC=14400）。 */
  minWanderSec: number;
  /** 随缘结伴超过这么久仍落单，转为街坊独行奇遇（v2 试行默认 1800 秒 = 30 分钟；legacy/shadow 默认沿用旧版 43200 秒 = 12 小时）。 */
  pairTimeoutSec: number;
  /** 上一趟刚独行过的宠物，多留一段时间找伴（试行默认 2700 秒 = 45 分钟）。 */
  consecutiveSoloTimeoutSec: number;
  /** 首次入池抽中街坊邀约时，落单满这么久即可提前触发街坊独行（试行默认 600 秒 = 10 分钟）。 */
  soloInviteWaitSec: number;
  /** 随缘出门首次入池时抽中街坊独行邀约的概率（试行默认 0.08 = 8%）。 */
  soloInviteRate: number;
  /** 携带活跃续篇线索时，单趟普通出门触发续篇的概率（默认 0.5，3 趟内约 87.5% 接上；好友再约原伙伴必触发）。 */
  sequelTriggerRate: number;
  /** 随缘独行新规则开关：v2 启用新规则；shadow 沿用旧门槛并暗跑记录抽签与本会触发时间；legacy 退回旧版。 */
  outingRulesMode: OutingRulesMode;
  /** 双向约伴纸条默认等待好友应约的时长（秒，默认 6 小时）。 */
  friendWaitSec: number;
  /** 出门后一直没写手动笔，或故事停在半路没人接，超过这么久就自动回家并退干粮（应大于 pairTimeoutSec）。 */
  outingTimeoutSec: number;
  /** 结伴配对时等待同语言伙伴的优先窗口（秒）；超时后启用跨语言兜底“双语罗生门”。 */
  crossLangWaitSec: number;
  /** 大纲候选份数（方案三默认 2 份竞优，设为 1 可跳过竞优直出）。 */
  outlineCandidates: number;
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
  /** MCP 接单：每个账号每小时最多领几单（0 表示不限）。 */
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
  devSignup: boolean;
  publicOrigin: string;
  linuxDo: { id: string; secret: string } | null;
  turnstile: { siteKey: string; secret: string } | null;
  authSocket: string | null;
  registrationMode: Mode;
  registrationCap: number;
  dailyCap: number;
  minTrust: number;
  trustLocalProxy: boolean;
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
  const env = process.env;
  const dev = env.NODE_ENV === 'development';
  const id = env.LINUXDO_CLIENT_ID?.trim();
  const secret = env.LINUXDO_CLIENT_SECRET?.trim();
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  const turnSecret = env.TURNSTILE_SECRET?.trim();
  if (env.INVITE_CODE) throw new Error('已停用共享 INVITE_CODE，请移除该配置，改由 admissions.ts 签发一次性邀请码');
  if (!!id !== !!secret || !!siteKey !== !!turnSecret) throw new Error('登录或人机验证配置不完整');
  const outingRulesMode = overrides.outingRulesMode ?? outingRulesModes.parse(env.OUTING_RULES_MODE ?? 'v2');
  const defaultPairTimeout = outingRulesMode === 'v2' ? 1800 : 12 * 3600;
  const pairTimeoutSec = overrides.pairTimeoutSec ?? num('PAIR_TIMEOUT_SEC', defaultPairTimeout);
  const proportionalInviteWait = pairTimeoutSec <= 0 ? 0 : Math.min(pairTimeoutSec, Math.max(1, Math.round(pairTimeoutSec / 3)));
  const derivedInviteWait = outingRulesMode === 'v2' ? proportionalInviteWait : Math.min(600, proportionalInviteWait);
  const derivedConsecutiveTimeout = pairTimeoutSec <= 0 ? 0 : Math.max(pairTimeoutSec, Math.round(pairTimeoutSec * 1.5));
  const soloInviteRate = Math.max(0, Math.min(1, overrides.soloInviteRate ?? num('SOLO_INVITE_RATE', 0.08)));
  const sequelTriggerRate = Math.max(0, Math.min(1, overrides.sequelTriggerRate ?? num('SEQUEL_TRIGGER_RATE', 0.5)));

  const base: Config = {
    port: num('PORT', 8787),
    host: process.env.HOST ?? '127.0.0.1',
    dataDir: path.resolve(process.env.DATA_DIR ?? path.join(root, 'data')),
    minWanderSec: num('MIN_WANDER_SEC', 0),
    pairTimeoutSec,
    consecutiveSoloTimeoutSec: num('CONSECUTIVE_SOLO_TIMEOUT_SEC', derivedConsecutiveTimeout),
    soloInviteWaitSec: num('SOLO_INVITE_WAIT_SEC', derivedInviteWait),
    soloInviteRate,
    sequelTriggerRate,
    outingRulesMode,
    friendWaitSec: num('FRIEND_WAIT_SEC', 6 * 3600),
    outingTimeoutSec: num('OUTING_TIMEOUT_SEC', 24 * 3600),
    crossLangWaitSec: num('CROSS_LANG_WAIT_SEC', 120),
    outlineCandidates: Math.max(1, Math.min(2, num('OUTLINE_CANDIDATES', 2))),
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
    devSignup: dev && !id,
    linuxDo: id && secret ? { id, secret } : null,
    turnstile: siteKey && turnSecret ? { siteKey, secret: turnSecret } : null,
    publicOrigin: env.PUBLIC_ORIGIN || (dev ? 'http://localhost:5173' : 'https://game.luminthra.com'),
    authSocket: env.AUTH_SOCKET || null,
    trustLocalProxy: env.TRUST_LOCAL_PROXY === 'true',
    registrationMode: modes.parse(env.REGISTRATION_MODE ?? 'open'),
    registrationCap: cap.parse(env.REGISTRATION_CAP ?? '1000'),
    dailyCap: cap.parse(env.REGISTRATION_DAILY_CAP ?? '0'),
    minTrust: z.coerce.number().int().min(0).max(4).parse(env.LINUXDO_MIN_TRUST ?? 1),
    webDistDir: path.join(root, 'apps/web/dist'),
  };
  const config = { ...base, ...overrides };
  config.soloInviteRate = Math.max(0, Math.min(1, config.soloInviteRate));
  config.sequelTriggerRate = Math.max(0, Math.min(1, config.sequelTriggerRate));
  const url = new URL(config.publicOrigin);
  if (url.origin !== config.publicOrigin || (url.protocol !== 'https:' &&
      !(dev && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw new Error('PUBLIC_ORIGIN 必须是 HTTPS 源地址，不含路径或末尾斜线');
  }
  if (config.devSignup && !['localhost', '127.0.0.1', '::1'].includes(config.host)) throw new Error('开发注册仅限本机');
  return config;
}
