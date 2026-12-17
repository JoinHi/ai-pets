// 任务调度引擎：配对、拆工序、派单、锁定与心跳、提交校验、审稿打回、结算与归家。
// 原则：服务端只做裁判和账房。交换、掉落、干粮这类有价值的结果一律由这里按规则落定，AI 只讲故事。

import { EventEmitter } from 'node:events';
import {
  PAIR_REWARDS, PROMPT_VERSION, ROOM_GRID, ROOM_HEIGHT, ROOM_WIDTH, SOLO_REWARDS, SPRITE_SIZE, STAGE_DEPS,
  type DiaryOutput, type EncounterContext, type JobPayload, type LoreOutput, type MemoryOutput,
  type OutlineOutput, type ReviewOutput, type SceneOutput, type SecretOutput, type Stage, type StageContext,
  type SubmitResponse,
} from '@pets/shared';
import type { Config } from './config.ts';
import { newId, type Db } from './db.ts';
import { addGrains, creditJobReward, HttpError, takeWorldQuota, worldQuotaLeft } from './economy.ts';
import {
  buildPairContext, buildSoloContext, relationshipKey, secretSources, type OutingRow,
} from './context.ts';
import { buildPrompt } from './prompts.ts';
import { validateOutput } from './validate.ts';
import type { Blocklist } from './safety.ts';
import { SYSTEM_UID_WORLD } from './seed.ts';

export interface WorkerRow {
  worker_id: string;
  owner_uid: string;
  kind: string;
}

interface JobRow {
  job_id: string;
  encounter_id: string;
  stage: Stage;
  part: string;
  status: string;
  reward_grains: number;
  locked_by_worker: string | null;
  locked_until: number | null;
  lock_started_at: number | null;
  attempts: number;
  submit_tries: number;
  output_json: string | null;
  done_by_worker: string | null;
  available_at: number;
}

interface EncounterRow {
  encounter_id: string;
  kind: 'pair' | 'solo';
  outing_a_id: string;
  outing_b_id: string | null;
  pet_a_id: string;
  pet_b_id: string | null;
  owner_a_uid: string;
  owner_b_uid: string | null;
  npc_id: string | null;
  location_id: string | null;
  status: string;
  context_json: string;
  review_rounds: number;
}

const WILD_QUOTA = 'wild_item';

export class Engine {
  readonly db: Db;
  readonly config: Config;
  readonly blocklist: Blocklist;
  private readonly events = new EventEmitter();

  constructor(db: Db, config: Config, blocklist: Blocklist) {
    this.db = db;
    this.config = config;
    this.blocklist = blocklist;
    this.events.setMaxListeners(0);
  }

  /** 有新活可干时唤醒正在长轮询的 Worker。 */
  notifyWork() {
    this.events.emit('work');
  }

  waitForWork(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); this.events.off('work', done); resolve(); };
      const timer = setTimeout(done, ms);
      this.events.once('work', done);
    });
  }

  // ───────────────────────── 领取 ─────────────────────────

  claim(worker: WorkerRow, now: number, opts: { lockSec?: number } = {}): JobPayload | null {
    const lockSec = opts.lockSec ?? this.config.lockSec;
    const db = this.db;
    const job = db.tx(() => {
      this.releaseExpired(now);
      db.run(`UPDATE workers SET last_seen_at = ? WHERE worker_id = ?`, now, worker.worker_id);

      // 每个 Worker 同时只持有一个任务：重复领取返回手上那个（客户端崩溃重启后能接着干）。
      const held = db.get<JobRow>(`SELECT * FROM jobs WHERE status = 'locked' AND locked_by_worker = ?`, worker.worker_id);
      if (held) return held;

      const cutoff = this.isOfficial(worker) ? now - this.config.officialDelaySec * 1000 : now;
      const candidates = db.all<JobRow & { e_status: string }>(
        `SELECT j.*, e.status AS e_status FROM jobs j JOIN encounters e ON e.encounter_id = j.encounter_id
         WHERE j.status = 'pending' AND e.status = 'building' AND j.available_at <= ?
         ORDER BY j.available_at, j.job_id LIMIT 200`,
        cutoff,
      );
      for (const j of candidates) {
        const enc = this.encounter(j.encounter_id);
        if (!this.depsDone(j) || !this.eligible(worker, j, enc, now)) continue;
        this.lock(j.job_id, worker, now, lockSec);
        return this.job(j.job_id);
      }
      return this.tryCreateEncounter(worker, now, lockSec);
    });
    return job ? this.payload(job) : null;
  }

  /** 这个 Worker 最近一段时间领过多少单（按交过稿或正持有的不同任务计）。 */
  recentClaims(worker: WorkerRow, sinceMs: number): number {
    return this.db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM (
         SELECT job_id FROM job_results WHERE worker_id = ? AND created_at >= ?
         UNION SELECT job_id FROM jobs WHERE locked_by_worker = ? AND status = 'locked')`,
      worker.worker_id, sinceMs, worker.worker_id,
    )!.n;
  }

  /** 按任务 id 重新组装载荷（测试和调试用）。 */
  payloadFor(jobId: string): JobPayload {
    return this.payload(this.job(jobId));
  }

  heartbeat(worker: WorkerRow, jobId: string, now: number): { locked_until: number } {
    return this.db.tx(() => {
      const j = this.ownedLockedJob(worker, jobId);
      const until = Math.max(j.locked_until ?? 0, Math.min(now + this.config.lockSec * 1000, (j.lock_started_at ?? now) + this.config.lockMaxSec * 1000));
      this.db.run(`UPDATE jobs SET locked_until = ? WHERE job_id = ?`, until, jobId);
      this.db.run(`UPDATE workers SET last_seen_at = ? WHERE worker_id = ?`, now, worker.worker_id);
      return { locked_until: until };
    });
  }

  abandon(worker: WorkerRow, jobId: string, now: number) {
    this.db.tx(() => {
      this.ownedLockedJob(worker, jobId);
      this.db.run(`UPDATE workers SET abandons = abandons + 1 WHERE worker_id = ?`, worker.worker_id);
      this.releaseJob(jobId, now);
    });
    this.notifyWork();
  }

  // ───────────────────────── 提交 ─────────────────────────

  submit(worker: WorkerRow, jobId: string, raw: unknown, modelName: string | null, now: number): SubmitResponse {
    const result = this.db.tx((): SubmitResponse => {
      const job = this.ownedLockedJob(worker, jobId);
      const enc = this.encounter(job.encounter_id);
      const ctx = this.stageContext(job, enc);
      const v = validateOutput(job.stage, raw, ctx, job.part, {
        findBlocked: (x) => this.blocklist.findInValue(x),
        recentDiaries: () => this.recentDiaries(job.encounter_id),
        dedupeThreshold: this.config.dedupeThreshold,
      });
      this.db.run(
        `INSERT INTO job_results (job_id, worker_id, model_name, accepted, errors_json, output_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        jobId, worker.worker_id, modelName, v.ok ? 1 : 0, v.ok ? null : JSON.stringify(v.errors),
        JSON.stringify(raw).slice(0, 200_000), now,
      );
      if (!v.ok) {
        this.db.run(`UPDATE workers SET jobs_rejected = jobs_rejected + 1 WHERE worker_id = ?`, worker.worker_id);
        // 先给接单者改稿重交的机会（锁不放），次数用完才放回队列
        const retriesLeft = this.config.maxSubmitRetries - (job.submit_tries + 1);
        if (retriesLeft >= 0) {
          this.db.run(`UPDATE jobs SET submit_tries = submit_tries + 1 WHERE job_id = ?`, jobId);
          return { accepted: false, errors: v.errors, can_retry: true, retries_left: retriesLeft };
        }
        this.releaseJob(jobId, now);
        return { accepted: false, errors: v.errors, can_retry: false, retries_left: 0 };
      }
      this.db.run(
        `UPDATE jobs SET status = 'done', output_json = ?, done_by_worker = ?, done_at = ?,
         locked_by_worker = NULL, locked_until = NULL WHERE job_id = ?`,
        JSON.stringify(v.output), worker.worker_id, now, jobId,
      );
      this.db.run(
        `UPDATE workers SET jobs_done = jobs_done + 1, model_name = COALESCE(?, model_name) WHERE worker_id = ?`,
        modelName, worker.worker_id,
      );
      if (job.stage === 'outline') this.expandAfterOutline(enc, v.output as OutlineOutput, now);
      if (job.stage === 'review') this.applyReview(enc, v.output as ReviewOutput, now);
      if (job.stage === 'memory') this.finalize(enc, now);
      return { accepted: true };
    });
    this.notifyWork();
    return result;
  }

  // ───────────────────────── 定时清扫 ─────────────────────────

  sweep(now: number) {
    this.db.tx(() => {
      this.releaseExpired(now);
      this.completeReturns(now);
    });
  }

  /** 某个玩家的宠物是否该回家了（玩家打开房间时也会触发，不必等定时器）。 */
  completeReturns(now: number, uid?: string) {
    const db = this.db;
    const minWanderMs = this.config.minWanderSec * 1000;
    const rows = db.all<OutingRow>(
      `SELECT o.* FROM outings o JOIN encounters e ON e.encounter_id = o.encounter_id
       WHERE o.status = 'in_encounter' AND e.status = 'done'
         AND (o.return_at <= ? OR o.started_at + ? <= ?) ${uid ? 'AND o.owner_uid = ?' : ''}`,
      ...(uid ? [now, minWanderMs, now, uid] : [now, minWanderMs, now]),
    );
    for (const o of rows) {
      db.tx(() => {
        const result = db.get<{ result_json: string }>(`SELECT result_json FROM encounters WHERE encounter_id = ?`, o.encounter_id)!;
        const r = JSON.parse(result.result_json) as { diaries: Record<string, DiaryOutput | undefined>; title: string };
        this.returnOuting(o, r.title, r.diaries[o.side ?? 'pet_a']?.hook, now);
      });
    }
  }

  // ───────────────────────── 内部：查询 ─────────────────────────

  private isOfficial(worker: WorkerRow) {
    return worker.kind === 'official';
  }

  private job(jobId: string): JobRow {
    const j = this.db.get<JobRow>(`SELECT * FROM jobs WHERE job_id = ?`, jobId);
    if (!j) throw new HttpError(404, '任务不存在');
    return j;
  }

  private encounter(id: string): EncounterRow {
    const e = this.db.get<EncounterRow>(`SELECT * FROM encounters WHERE encounter_id = ?`, id);
    if (!e) throw new HttpError(404, '奇遇不存在');
    return e;
  }

  private ownedLockedJob(worker: WorkerRow, jobId: string): JobRow {
    const j = this.job(jobId);
    if (j.status !== 'locked' || j.locked_by_worker !== worker.worker_id) {
      throw new HttpError(409, '这个任务不在你手上（可能已超时被重新派发）');
    }
    return j;
  }

  private depsDone(j: JobRow): boolean {
    const deps = STAGE_DEPS[j.stage];
    if (deps.length === 0) return true;
    const notDone = this.db.get<{ n: number }>(
      `SELECT COUNT(*) AS n FROM jobs WHERE encounter_id = ? AND stage IN (${deps.map(() => '?').join(',')}) AND status != 'done'`,
      j.encounter_id, ...deps,
    )!.n;
    return notDone === 0;
  }

  /**
   * 能不能把这道工序派给这个 Worker。
   * allowSelfWork=false 时：不能给自家宠物干活。
   * strict 模式额外要求：每个玩家在同一场奇遇里最多接 2 道工序；审稿人不能写过本场的任何稿子。
   * 官方保底 Worker 是受信方，不受 strict 限制，冷启动时一个人也能把整场跑完。
   * 工序挂单太久（节点太少凑不出合格人选）时也放宽 strict 限制，避免整场卡死。
   */
  private eligible(worker: WorkerRow, j: JobRow, enc: EncounterRow, now: number): boolean {
    if (!this.config.allowSelfWork && (worker.owner_uid === enc.owner_a_uid || worker.owner_uid === enc.owner_b_uid)) return false;
    if (this.config.workerIndependence === 'off' || this.isOfficial(worker)) return true;
    if (now - j.available_at >= this.config.strictRelaxSec * 1000) return true;
    const authored = this.db.all<{ stage: string }>(
      `SELECT j.stage FROM jobs j JOIN workers w ON w.worker_id = COALESCE(j.done_by_worker, j.locked_by_worker)
       WHERE j.encounter_id = ? AND w.owner_uid = ? AND j.status IN ('done', 'locked')`,
      enc.encounter_id, worker.owner_uid,
    );
    if (j.stage === 'review' && authored.some((a) => a.stage !== 'review' && a.stage !== 'memory')) return false;
    return authored.length < 2;
  }

  private recentDiaries(excludeEncounter: string): string[] {
    return this.db.all<{ output_json: string }>(
      `SELECT output_json FROM jobs WHERE stage = 'diary' AND status = 'done' AND encounter_id != ?
       ORDER BY done_at DESC LIMIT 100`,
      excludeEncounter,
    ).map((r) => (JSON.parse(r.output_json) as DiaryOutput).diary);
  }

  private doneOutputs(encounterId: string) {
    const rows = this.db.all<{ stage: Stage; part: string; output_json: string; done_by_worker: string }>(
      `SELECT stage, part, output_json, done_by_worker FROM jobs WHERE encounter_id = ? AND status = 'done'`, encounterId,
    );
    const of = <T>(stage: Stage) => rows.filter((r) => r.stage === stage).map((r) => ({ part: r.part, output: JSON.parse(r.output_json) as T }));
    return { rows, of };
  }

  private stageContext(j: JobRow, enc: EncounterRow): StageContext {
    const encounter = JSON.parse(enc.context_json) as EncounterContext;
    const { of } = this.doneOutputs(enc.encounter_id);
    const outline = of<OutlineOutput>('outline')[0]?.output;
    const scenes = of<SceneOutput>('scene').map((s) => s.output).sort((a, b) => a.act - b.act);
    const secret = of<SecretOutput>('secret')[0]?.output ?? null;
    const diaries = of<DiaryOutput>('diary').map((d) => d.output);
    const lore = of<LoreOutput>('lore')[0]?.output;
    switch (j.stage) {
      case 'outline': return { encounter };
      case 'scene': return { encounter, outline, act: Number(j.part) };
      case 'secret': return { encounter, outline };
      case 'diary': return { encounter, outline, scenes, secret, side: j.part as 'pet_a' | 'pet_b' };
      case 'lore': return { encounter, outline, scenes };
      case 'review': {
        const submissions = (['scene', 'secret', 'diary', 'lore'] as const).flatMap((stage) =>
          of<unknown>(stage).map((s) => ({ stage, part: s.part, output: s.output })));
        return { encounter, outline, submissions };
      }
      case 'memory': return { encounter, outline, diaries, secret, lore };
    }
  }

  private payload(j: JobRow): JobPayload {
    const enc = this.encounter(j.encounter_id);
    const context = this.stageContext(j, enc);
    const prompt = buildPrompt(j.stage, context);
    return {
      job_id: j.job_id,
      encounter_id: j.encounter_id,
      stage: j.stage,
      part: j.part,
      prompt_version: PROMPT_VERSION,
      reward_grains: j.reward_grains,
      lock_seconds: j.locked_until ? Math.max(1, Math.round((j.locked_until - Date.now()) / 1000)) : this.config.lockSec,
      ...prompt,
      context,
    };
  }

  // ───────────────────────── 内部：状态变更 ─────────────────────────

  private lock(jobId: string, worker: WorkerRow, now: number, lockSec: number) {
    this.db.run(
      `UPDATE jobs SET status = 'locked', locked_by_worker = ?, locked_until = ?, lock_started_at = ?, submit_tries = 0 WHERE job_id = ?`,
      worker.worker_id, now + lockSec * 1000, now, jobId,
    );
  }

  /** 放回队列。尝试次数用完则整场奇遇失败退款。 */
  private releaseJob(jobId: string, now: number) {
    const j = this.job(jobId);
    const attempts = j.attempts + 1;
    this.db.run(
      `UPDATE jobs SET status = 'pending', locked_by_worker = NULL, locked_until = NULL, lock_started_at = NULL,
       attempts = ?, available_at = ? WHERE job_id = ?`,
      attempts, now, jobId,
    );
    if (attempts >= this.config.maxJobAttempts) {
      this.failEncounter(this.encounter(j.encounter_id), `工序 ${j.stage}${j.part ? `#${j.part}` : ''} 多次失败`, now);
    }
  }

  private releaseExpired(now: number) {
    const expired = this.db.all<{ job_id: string; locked_by_worker: string }>(
      `SELECT job_id, locked_by_worker FROM jobs WHERE status = 'locked' AND locked_until < ?`, now,
    );
    for (const e of expired) {
      this.db.run(`UPDATE workers SET abandons = abandons + 1 WHERE worker_id = ?`, e.locked_by_worker);
      this.releaseJob(e.job_id, now);
    }
    if (expired.length) this.notifyWork();
  }

  /** 从流浪池里组一场新奇遇，并把大纲任务直接锁给当前 Worker。两只宠物在这一刻才配对，不提前占住。 */
  private tryCreateEncounter(worker: WorkerRow, now: number, lockSec: number): JobRow | null {
    const cutoff = this.isOfficial(worker) ? now - this.config.officialDelaySec * 1000 : now;
    const waiting = this.config.allowSelfWork
      ? this.db.all<OutingRow>(
        `SELECT * FROM outings WHERE status = 'waiting' AND started_at <= ? ORDER BY started_at`,
        cutoff,
      )
      : this.db.all<OutingRow>(
        `SELECT * FROM outings WHERE status = 'waiting' AND owner_uid != ? AND started_at <= ? ORDER BY started_at`,
        worker.owner_uid, cutoff,
      );
    for (const a of waiting) {
      if (a.mode === 'solo') return this.createEncounter(a, null, worker, now, lockSec);
      const partners = waiting.filter((b) => b !== a && b.mode === 'pair' && b.owner_uid !== a.owner_uid);
      if (partners.length) {
        // 尽量不和上一场刚见过的同一只宠物再配对。
        const last = this.db.get<{ pet_a_id: string; pet_b_id: string | null }>(
          `SELECT pet_a_id, pet_b_id FROM encounters WHERE kind = 'pair' AND (pet_a_id = ? OR pet_b_id = ?) ORDER BY created_at DESC LIMIT 1`,
          a.pet_id, a.pet_id,
        );
        const lastPartner = last ? (last.pet_a_id === a.pet_id ? last.pet_b_id : last.pet_a_id) : null;
        const b = partners.find((p) => p.pet_id !== lastPartner) ?? partners[0]!;
        return this.createEncounter(a, b, worker, now, lockSec);
      }
      if (now - a.started_at >= this.config.pairTimeoutSec * 1000) return this.createEncounter(a, null, worker, now, lockSec);
    }
    return null;
  }

  private createEncounter(a: OutingRow, b: OutingRow | null, worker: WorkerRow, now: number, lockSec: number): JobRow {
    const db = this.db;
    const encounterId = newId('enc');
    const ctx = b
      ? buildPairContext(db, a, b)
      : buildSoloContext(db, a, worldQuotaLeft(db, WILD_QUOTA, this.config.wildItemsPerDay, now));
    db.run(
      `INSERT INTO encounters (encounter_id, kind, outing_a_id, outing_b_id, pet_a_id, pet_b_id, owner_a_uid, owner_b_uid,
       npc_id, prompt_version, context_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      encounterId, ctx.kind, a.outing_id, b?.outing_id ?? null, a.pet_id, b?.pet_id ?? null, a.owner_uid,
      b?.owner_uid ?? null, ctx.npc?.npc_id ?? null, PROMPT_VERSION, JSON.stringify(ctx), now,
    );
    db.run(`UPDATE outings SET status = 'in_encounter', encounter_id = ?, side = 'pet_a' WHERE outing_id = ?`, encounterId, a.outing_id);
    if (b) db.run(`UPDATE outings SET status = 'in_encounter', encounter_id = ?, side = 'pet_b' WHERE outing_id = ?`, encounterId, b.outing_id);
    const rewards = b ? PAIR_REWARDS : SOLO_REWARDS;
    const jobId = this.insertJob(encounterId, 'outline', '', rewards.outline, now);
    this.lock(jobId, worker, now, lockSec);
    return this.job(jobId);
  }

  private insertJob(encounterId: string, stage: Stage, part: string, reward: number, now: number): string {
    const jobId = newId('job');
    this.db.run(
      `INSERT INTO jobs (job_id, encounter_id, stage, part, reward_grains, available_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      jobId, encounterId, stage, part, reward, now, now,
    );
    return jobId;
  }

  /** 大纲通过后，按幕数和出场角色一次性建好后续所有工序。依赖关系在领取时检查。 */
  private expandAfterOutline(enc: EncounterRow, outline: OutlineOutput, now: number) {
    const ctx = JSON.parse(enc.context_json) as EncounterContext;
    const R = enc.kind === 'pair' ? PAIR_REWARDS : SOLO_REWARDS;
    const n = outline.acts.length;
    for (let i = 1; i <= n; i++) {
      const share = Math.floor(R.scene / n) + (i === n ? R.scene % n : 0);
      this.insertJob(enc.encounter_id, 'scene', String(i), share, now);
    }
    const src = secretSources(ctx);
    if (src.for_pet_a || src.for_pet_b) {
      this.insertJob(enc.encounter_id, 'secret', '', R.secret, now);
    } else {
      // 双方都没带八卦，这道工序省掉，奖励并给大纲，保持总量守恒。
      this.db.run(`UPDATE jobs SET reward_grains = reward_grains + ? WHERE encounter_id = ? AND stage = 'outline'`, R.secret, enc.encounter_id);
    }
    const sides = enc.kind === 'pair' ? ['pet_a', 'pet_b'] : ['pet_a'];
    sides.forEach((side, i) => {
      const share = Math.floor(R.diary / sides.length) + (i === sides.length - 1 ? R.diary % sides.length : 0);
      this.insertJob(enc.encounter_id, 'diary', side, share, now);
    });
    this.insertJob(enc.encounter_id, 'lore', '', R.lore, now);
    this.insertJob(enc.encounter_id, 'review', '', R.review, now);
    this.insertJob(enc.encounter_id, 'memory', '', R.memory, now);
    this.db.run(`UPDATE encounters SET location_id = ? WHERE encounter_id = ?`, outline.location_id, enc.encounter_id);
  }

  /** 审稿打回：被点名的稿子连同依赖它的稿子一起重写，审稿本身也重来。超过轮数上限就放行。 */
  private applyReview(enc: EncounterRow, review: ReviewOutput, now: number) {
    if (review.verdict !== 'rewrite' || enc.review_rounds >= this.config.maxReviewRounds) return;
    const all = this.db.all<JobRow>(`SELECT * FROM jobs WHERE encounter_id = ?`, enc.encounter_id);
    const reset = new Set<string>();
    for (const t of review.rewrite) {
      for (const j of all) if (j.stage === t.stage && (!t.part || j.part === t.part)) reset.add(j.job_id);
    }
    const stagesReset = new Set(all.filter((j) => reset.has(j.job_id)).map((j) => j.stage));
    for (const j of all) {
      const cascade = (stagesReset.has('scene') && (j.stage === 'diary' || j.stage === 'lore'))
        || (stagesReset.has('secret') && j.stage === 'diary')
        || j.stage === 'review';
      if (cascade) reset.add(j.job_id);
    }
    for (const id of reset) {
      this.db.run(
        `UPDATE jobs SET status = 'pending', output_json = NULL, done_by_worker = NULL, done_at = NULL,
         locked_by_worker = NULL, locked_until = NULL, attempts = attempts + 1, available_at = ? WHERE job_id = ?`,
        now, id,
      );
    }
    this.db.run(`UPDATE encounters SET review_rounds = review_rounds + 1 WHERE encounter_id = ?`, enc.encounter_id);
  }

  /** 全部工序完成：原子地落定交换、掉落、八卦、记忆、关系和奖励。 */
  private finalize(enc: EncounterRow, now: number) {
    const db = this.db;
    const ctx = JSON.parse(enc.context_json) as EncounterContext;
    const { rows, of } = this.doneOutputs(enc.encounter_id);
    const outline = of<OutlineOutput>('outline')[0]!.output;
    const scenes = of<SceneOutput>('scene').map((s) => s.output).sort((a, b) => a.act - b.act);
    const diaries = Object.fromEntries(of<DiaryOutput>('diary').map((d) => [d.part, d.output]));
    const secret = of<SecretOutput>('secret')[0]?.output ?? null;
    const lore = of<LoreOutput>('lore')[0]!.output;
    const review = of<ReviewOutput>('review')[0]!.output;
    const memory = of<MemoryOutput>('memory')[0]!.output;
    const outA = db.get<OutingRow>(`SELECT * FROM outings WHERE outing_id = ?`, enc.outing_a_id)!;
    const outB = enc.outing_b_id ? db.get<OutingRow>(`SELECT * FROM outings WHERE outing_id = ?`, enc.outing_b_id)! : null;
    const loreOf = (id: string) => lore.item_lore.find((x) => x.item_id === id);
    const transfers: { item_id: string; name: string; to: 'pet_a' | 'pet_b'; new_lore: string | null }[] = [];

    const moveItem = (itemId: string, from: { uid: string | null; pet: string | null; outing: string | null },
      to: { uid: string; pet: string; outing: string }, loreKey: string) => {
      const l = loreOf(loreKey);
      db.run(`UPDATE items SET owner_uid = ?, status = 'backpack', trade_count = trade_count + 1 WHERE item_id = ?`, to.uid, itemId);
      db.run(`DELETE FROM room_placements WHERE ref_kind = 'item' AND ref_id = ?`, itemId);
      if (from.outing) db.run(`DELETE FROM outing_items WHERE outing_id = ? AND item_id = ?`, from.outing, itemId);
      db.run(`INSERT OR IGNORE INTO outing_items (outing_id, item_id) VALUES (?, ?)`, to.outing, itemId);
      db.run(
        `INSERT INTO item_transfers (transfer_id, item_id, from_uid, to_uid, from_pet_id, to_pet_id, encounter_id, location_id,
         new_lore, item_voice, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId('tr'), itemId, from.uid, to.uid, from.pet, to.pet, enc.encounter_id, outline.location_id,
        l?.new_lore ?? null, l?.item_voice ?? null, now,
      );
      const item = db.get<{ name: string; creator_uid: string }>(`SELECT name, creator_uid FROM items WHERE item_id = ?`, itemId)!;
      transfers.push({ item_id: itemId, name: item.name, to: to.pet === enc.pet_a_id ? 'pet_a' : 'pet_b', new_lore: l?.new_lore ?? null });
      // Geocaching 式易手通知：造物者哪怕很久没上线，也会知道自己做的东西又去了哪里。
      if (item.creator_uid !== from.uid && item.creator_uid !== to.uid && item.creator_uid !== SYSTEM_UID_WORLD) {
        this.notify(item.creator_uid, 'item_moved', { item_id: itemId, name: item.name, new_lore: l?.new_lore ?? null }, now);
      }
    };

    // 交换（服务端再校验一次：两件物品必须还在各自主人的背包里）
    if (enc.kind === 'pair' && outB && outline.trade?.happened && outline.trade.a_gives_item_id && outline.trade.b_gives_item_id) {
      const aItem = outline.trade.a_gives_item_id;
      const bItem = outline.trade.b_gives_item_id;
      const okA = db.get(`SELECT 1 FROM items i JOIN outing_items oi ON oi.item_id = i.item_id WHERE i.item_id = ? AND i.owner_uid = ? AND oi.outing_id = ?`, aItem, outA.owner_uid, outA.outing_id);
      const okB = db.get(`SELECT 1 FROM items i JOIN outing_items oi ON oi.item_id = i.item_id WHERE i.item_id = ? AND i.owner_uid = ? AND oi.outing_id = ?`, bItem, outB.owner_uid, outB.outing_id);
      if (okA && okB) {
        moveItem(aItem, { uid: outA.owner_uid, pet: outA.pet_id, outing: outA.outing_id }, { uid: outB.owner_uid, pet: outB.pet_id, outing: outB.outing_id }, aItem);
        moveItem(bItem, { uid: outB.owner_uid, pet: outB.pet_id, outing: outB.outing_id }, { uid: outA.owner_uid, pet: outA.pet_id, outing: outA.outing_id }, bItem);
      }
    }

    // 独行：从漂流瓶池捡到，或者 NPC 送的野生物品（每日限量）
    if (enc.kind === 'solo') {
      const to = { uid: outA.owner_uid, pet: outA.pet_id, outing: outA.outing_id };
      const findId = outline.find?.item_id;
      if (findId && db.get(`SELECT 1 FROM items WHERE item_id = ? AND status = 'drift_pool'`, findId)) {
        moveItem(findId, { uid: null, pet: null, outing: null }, to, findId);
      }
      const wild = outline.find?.wild_item;
      if (wild && takeWorldQuota(db, WILD_QUOTA, this.config.wildItemsPerDay, now)) {
        const itemId = newId('item');
        db.run(
          `INSERT INTO items (item_id, owner_uid, creator_uid, name, description, status, created_at)
           VALUES (?, ?, ?, ?, ?, 'backpack', ?)`,
          itemId, outA.owner_uid, SYSTEM_UID_WORLD, wild.name, wild.description, now,
        );
        db.run(`UPDATE items SET trade_count = -1 WHERE item_id = ?`, itemId); // moveItem 会 +1，野生物品首次落地不算易手
        moveItem(itemId, { uid: null, pet: null, outing: null }, to, 'wild');
      }
    }

    // 只看不拿
    for (const s of outline.sightings) {
      const pet = s.pet === 'pet_a' ? enc.pet_a_id : enc.pet_b_id;
      if (pet) {
        db.run(
          `INSERT INTO item_sightings (sighting_id, item_id, by_pet_id, encounter_id, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
          newId('sight'), s.item_id, pet, enc.encounter_id, s.note, now,
        );
      }
    }

    // 八卦变异：生成下一代，交给接收方的主人
    const receivers = { for_pet_a: outA, for_pet_b: outB } as const;
    for (const key of ['for_pet_a', 'for_pet_b'] as const) {
      const m = secret?.[key];
      const receiver = receivers[key];
      if (!m || !receiver) continue;
      const parent = db.get<{ origin_uid: string; generation: number }>(
        `SELECT origin_uid, generation FROM secrets WHERE secret_id = ?`, m.source_secret_id,
      );
      if (!parent) continue;
      db.run(
        `INSERT INTO secrets (secret_id, origin_uid, owner_uid, parent_secret_id, current_text, clue_word, generation,
         from_encounter_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId('sec'), parent.origin_uid, receiver.owner_uid, m.source_secret_id, m.text, m.clue_word,
        parent.generation + 1, enc.encounter_id, now,
      );
    }

    // 记忆与关系
    for (const [ref, petId] of [['pet_a', enc.pet_a_id], ['pet_b', enc.pet_b_id]] as const) {
      const mems = memory.memories[ref];
      if (!petId || !mems) continue;
      for (const m of mems) {
        db.run(
          `INSERT INTO pet_memories (memory_id, pet_id, type, about, text, encounter_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          newId('mem'), petId, m.type, m.about ?? null, m.text, enc.encounter_id, now,
        );
      }
    }
    if (enc.pet_b_id && memory.relationship_suggestion) {
      const [low, high] = relationshipKey(enc.pet_a_id, enc.pet_b_id);
      const r = memory.relationship_suggestion;
      db.run(
        `INSERT INTO relationships (pet_low, pet_high, type, intimacy, tension, encounter_count, last_encounter_id, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)
         ON CONFLICT(pet_low, pet_high) DO UPDATE SET type = excluded.type, intimacy = intimacy + excluded.intimacy,
         tension = tension + excluded.tension, encounter_count = encounter_count + 1,
         last_encounter_id = excluded.last_encounter_id, updated_at = excluded.updated_at`,
        low, high, r.type, r.intimacy_delta, r.tension_delta, enc.encounter_id, now,
      );
    }

    // 地点传说
    const loc = db.get<{ lore_json: string; name: string; background: string }>(
      `SELECT lore_json, name, background FROM locations WHERE location_id = ?`, outline.location_id,
    )!;
    const locLore = [...(JSON.parse(loc.lore_json) as string[]), lore.location_lore].slice(-20);
    db.run(`UPDATE locations SET lore_json = ? WHERE location_id = ?`, JSON.stringify(locLore), outline.location_id);

    // 组装最终结果（八卦只存变异后的文本，原文不外泄）
    const result = {
      kind: enc.kind,
      title: outline.title,
      scene_card: outline.scene_card,
      location: { location_id: outline.location_id, name: loc.name, background: loc.background },
      npc: ctx.npc ? { npc_id: ctx.npc.npc_id, name: ctx.npc.name } : null,
      pets: {
        pet_a: { pet_id: enc.pet_a_id, name: ctx.pet_a.name },
        pet_b: ctx.pet_b && enc.pet_b_id ? { pet_id: enc.pet_b_id, name: ctx.pet_b.name } : null,
      },
      acts: outline.acts,
      conflict: outline.conflict,
      trade: outline.trade ?? null,
      find: outline.find ?? null,
      transfers,
      scenes,
      diaries,
      secrets: {
        for_pet_a: secret?.for_pet_a?.text ?? null,
        for_pet_b: secret?.for_pet_b?.text ?? null,
      },
      item_lore: lore.item_lore,
      location_lore: lore.location_lore,
      playback: lore.playback,
      review: { scores: review.scores, notes: review.notes },
    };
    db.run(
      `UPDATE encounters SET status = 'done', result_json = ?, finished_at = ? WHERE encounter_id = ?`,
      JSON.stringify(result), now, enc.encounter_id,
    );

    // 发奖励：按 Worker 的主人汇总，受上限约束
    const workers = db.all<{ worker_id: string; owner_uid: string }>(
      `SELECT worker_id, owner_uid FROM workers WHERE worker_id IN (${rows.map(() => '?').join(',')})`,
      ...rows.map((r) => r.done_by_worker),
    );
    const ownerOf = new Map(workers.map((w) => [w.worker_id, w.owner_uid]));
    const jobs = db.all<{ done_by_worker: string; reward_grains: number }>(
      `SELECT done_by_worker, reward_grains FROM jobs WHERE encounter_id = ? AND status = 'done'`, enc.encounter_id,
    );
    const byOwner = new Map<string, number>();
    for (const j of jobs) {
      const owner = ownerOf.get(j.done_by_worker);
      if (owner) byOwner.set(owner, (byOwner.get(owner) ?? 0) + j.reward_grains);
    }
    for (const [owner, amount] of byOwner) {
      const credited = creditJobReward(db, owner, amount, enc.encounter_id, now);
      if (!db.get(`SELECT 1 FROM users WHERE uid = ? AND is_system = 1`, owner)) {
        // 抢先围观：参与写作的玩家比宠物主人更早读到全文
        this.notify(owner, 'preview_ready', { encounter_id: enc.encounter_id, title: outline.title, grains: credited }, now);
      }
    }

    // 定回家时间：最短流浪时长保留期待感；已满足时长（或配置为 0）时立刻回家
    for (const o of [outA, outB]) {
      if (!o) continue;
      const returnAt = Math.max(o.started_at + this.config.minWanderSec * 1000, now);
      db.run(`UPDATE outings SET return_at = ? WHERE outing_id = ?`, returnAt, o.outing_id);
      if (returnAt <= now) {
        this.returnOuting(o, result.title, result.diaries[o.side ?? 'pet_a']?.hook, now);
      }
    }
  }

  private returnOuting(o: OutingRow, title: string, hook: string | undefined, now: number) {
    this.bringHome(o, now);
    this.notify(o.owner_uid, 'pet_returned', {
      encounter_id: o.encounter_id,
      title,
      hook: hook ?? '宠物回家了',
    }, now);
  }

  private failEncounter(enc: EncounterRow, reason: string, now: number) {
    const db = this.db;
    db.run(`UPDATE encounters SET status = 'failed', finished_at = ? WHERE encounter_id = ?`, now, enc.encounter_id);
    db.run(`UPDATE jobs SET status = 'failed', locked_by_worker = NULL WHERE encounter_id = ? AND status != 'done'`, enc.encounter_id);
    for (const id of [enc.outing_a_id, enc.outing_b_id]) {
      if (!id) continue;
      const o = db.get<OutingRow>(`SELECT * FROM outings WHERE outing_id = ?`, id)!;
      this.bringHome(o, now);
      addGrains(db, o.owner_uid, o.food_spent, 'refund', enc.encounter_id, now);
      this.notify(o.owner_uid, 'pet_lost', { encounter_id: enc.encounter_id, reason, refund_grains: o.food_spent }, now);
    }
  }

  /** 宠物回家：随身物品摆回房间（换来的新物品找个空位放下），八卦回到留言板。 */
  private bringHome(o: OutingRow, now: number) {
    const db = this.db;
    db.run(`UPDATE outings SET status = 'returned', returned_at = ? WHERE outing_id = ?`, now, o.outing_id);
    db.run(`UPDATE pets SET status = 'home' WHERE pet_id = ?`, o.pet_id);
    const items = db.all<{ item_id: string }>(`SELECT item_id FROM outing_items WHERE outing_id = ?`, o.outing_id);
    for (const { item_id } of items) {
      db.run(`UPDATE items SET status = 'room' WHERE item_id = ? AND owner_uid = ?`, item_id, o.owner_uid);
      if (!db.get(`SELECT 1 FROM room_placements WHERE ref_kind = 'item' AND ref_id = ?`, item_id)) {
        placeRandomly(db, o.owner_uid, 'item', item_id);
      }
    }
    if (o.secret_id) db.run(`UPDATE secrets SET status = 'home' WHERE secret_id = ?`, o.secret_id);
  }

  notify(uid: string, kind: string, payload: unknown, now: number) {
    this.db.run(
      `INSERT INTO notifications (uid, kind, payload_json, created_at) VALUES (?, ?, ?, ?)`,
      uid, kind, JSON.stringify(payload), now,
    );
  }
}

/** 在房间地板区域随机找个网格位置放下。 */
export function placeRandomly(db: Db, uid: string, refKind: 'item' | 'pet', refId: string) {
  const cols = Math.floor((ROOM_WIDTH - SPRITE_SIZE) / ROOM_GRID);
  const rowsTop = Math.floor((ROOM_HEIGHT * 0.45) / ROOM_GRID);
  const rows = Math.floor((ROOM_HEIGHT - SPRITE_SIZE) / ROOM_GRID);
  const x = (1 + Math.floor(Math.random() * (cols - 1))) * ROOM_GRID;
  const y = (rowsTop + Math.floor(Math.random() * (rows - rowsTop))) * ROOM_GRID;
  const z = (db.get<{ z: number | null }>(`SELECT MAX(z_index) AS z FROM room_placements WHERE uid = ?`, uid)?.z ?? 0) + 1;
  db.run(
    `INSERT OR REPLACE INTO room_placements (ref_kind, ref_id, uid, pos_x, pos_y, z_index) VALUES (?, ?, ?, ?, ?, ?)`,
    refKind, refId, uid, x, y, z,
  );
}
