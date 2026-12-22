import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { HOUSE_CODE_ALPHABET, HOUSE_CODE_LEN, normalizeRelationType } from '@pets/shared';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  food_grains INTEGER NOT NULL DEFAULT 0,
  reputation REAL NOT NULL DEFAULT 0,
  trust_tier INTEGER NOT NULL DEFAULT 0,
  is_system INTEGER NOT NULL DEFAULT 0,
  last_subsidy_day TEXT,
  last_active_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_player_signup ON users(created_at) WHERE is_system = 0;

CREATE TABLE IF NOT EXISTS auth_identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  uid TEXT NOT NULL REFERENCES users(uid),
  created_at INTEGER NOT NULL,
  PRIMARY KEY(provider, subject),
  UNIQUE(uid, provider)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  uid TEXT NOT NULL REFERENCES users(uid),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_uid ON sessions(uid, expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS registration_settings (
  singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
  mode TEXT NOT NULL,
  total INTEGER NOT NULL,
  daily INTEGER NOT NULL
);
-- 仅追加，最新一行生效。版本 0 表示内置默认值，回滚也发布新版本。
CREATE TABLE IF NOT EXISTS mcp_rule_versions (
  version INTEGER PRIMARY KEY,
  settings TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  restored_from INTEGER
);
CREATE TABLE IF NOT EXISTS invite_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  issued_by TEXT NOT NULL,
  target_linuxdo TEXT,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  used_at INTEGER,
  used_by TEXT REFERENCES users(uid)
);
CREATE TABLE IF NOT EXISTS waitlist (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(provider, subject)
);
CREATE TABLE IF NOT EXISTS upload_usage (
  uid TEXT PRIMARY KEY REFERENCES users(uid),
  day TEXT NOT NULL,
  bytes INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS workers (
  worker_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL REFERENCES users(uid),
  kind TEXT NOT NULL,                -- cli / web / official / mcp / revoked
  name TEXT NOT NULL,
  model_name TEXT,
  token_hash TEXT UNIQUE NOT NULL,
  jobs_done INTEGER NOT NULL DEFAULT 0,
  jobs_rejected INTEGER NOT NULL DEFAULT 0,
  abandons INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_workers_owner ON workers(owner_uid,kind);
CREATE TABLE IF NOT EXISTS food_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,              -- signup / outing / job_reward / subsidy / refund / social_* / pantry
  ref_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ledger_uid ON food_ledger(uid, created_at);

-- 街坊粮仓：每行是一位写手某场奇遇超出上限的稿费，按先进先出被领走
CREATE TABLE IF NOT EXISTS pantry (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  donor_uid TEXT NOT NULL,
  amount INTEGER NOT NULL,
  left_grains INTEGER NOT NULL,
  ref_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pantry_left ON pantry(id) WHERE left_grains > 0;
CREATE INDEX IF NOT EXISTS idx_pantry_donor ON pantry(donor_uid);

CREATE TABLE IF NOT EXISTS pets (
  pet_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL UNIQUE REFERENCES users(uid),   -- Phase 0：每人 1 只
  name TEXT NOT NULL,
  personality TEXT NOT NULL,
  catchphrase TEXT NOT NULL,
  hidden_obsession TEXT NOT NULL,
  voice_notes_json TEXT NOT NULL DEFAULT '[]',
  pixel_icon_url TEXT,
  detail_image_url TEXT,
  status TEXT NOT NULL DEFAULT 'home',                    -- home / wandering
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS items (
  item_id TEXT PRIMARY KEY,
  owner_uid TEXT NOT NULL,
  creator_uid TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  wish_text TEXT,
  pixel_icon_url TEXT,
  detail_image_url TEXT,
  is_roamable INTEGER NOT NULL DEFAULT 1,
  is_treasured INTEGER NOT NULL DEFAULT 0,
  trade_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'room',                    -- room / backpack / drift_pool
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_uid, status);

CREATE TABLE IF NOT EXISTS room_placements (
  ref_kind TEXT NOT NULL,                                 -- pet / item
  ref_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  pos_x INTEGER NOT NULL,
  pos_y INTEGER NOT NULL,
  z_index INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (ref_kind, ref_id)
);

CREATE TABLE IF NOT EXISTS item_transfers (
  transfer_id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  from_uid TEXT,
  to_uid TEXT NOT NULL,
  from_pet_id TEXT,
  to_pet_id TEXT,
  encounter_id TEXT,
  location_id TEXT,
  new_lore TEXT,
  item_voice TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transfers_item ON item_transfers(item_id, created_at);

CREATE TABLE IF NOT EXISTS item_sightings (
  sighting_id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  by_pet_id TEXT NOT NULL,
  encounter_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS secrets (
  secret_id TEXT PRIMARY KEY,
  origin_uid TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  parent_secret_id TEXT,
  origin_text TEXT,                                       -- 只有第 0 代有，且只给原作者看
  current_text TEXT NOT NULL,
  clue_word TEXT,
  generation INTEGER NOT NULL DEFAULT 0,
  from_encounter_id TEXT,
  status TEXT NOT NULL DEFAULT 'home',                    -- home / carried
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_secrets_owner ON secrets(owner_uid);

CREATE TABLE IF NOT EXISTS outings (
  outing_id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  mode TEXT NOT NULL,                                     -- pair / solo
  lang TEXT NOT NULL DEFAULT 'zh',                        -- zh / en
  tip_text TEXT,
  secret_id TEXT,
  food_spent INTEGER NOT NULL,
  encounter_id TEXT,
  side TEXT,                                              -- pet_a / pet_b
  status TEXT NOT NULL DEFAULT 'waiting',                 -- waiting / in_encounter / returned
  started_at INTEGER NOT NULL,
  return_at INTEGER,
  returned_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_outings_status ON outings(status, started_at);

CREATE INDEX IF NOT EXISTS idx_outings_active_owner ON outings(owner_uid, started_at DESC) WHERE status != 'returned';
CREATE INDEX IF NOT EXISTS idx_outings_owner_status ON outings(owner_uid, status, encounter_id);
CREATE TABLE IF NOT EXISTS outing_items (
  outing_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (outing_id, item_id)
);

CREATE TABLE IF NOT EXISTS encounters (
  encounter_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                                     -- pair / solo
  lang TEXT NOT NULL DEFAULT 'zh',                        -- zh / en
  outing_a_id TEXT NOT NULL,
  outing_b_id TEXT,
  pet_a_id TEXT NOT NULL,
  pet_b_id TEXT,
  owner_a_uid TEXT NOT NULL,
  owner_b_uid TEXT,
  npc_id TEXT,
  location_id TEXT,
  status TEXT NOT NULL DEFAULT 'building',                -- building / done / failed
  prompt_version TEXT NOT NULL,
  context_json TEXT NOT NULL,
  result_json TEXT,
  review_rounds INTEGER NOT NULL DEFAULT 0,
  rating_a TEXT,
  rating_b TEXT,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);

CREATE TABLE IF NOT EXISTS jobs (
  job_id TEXT PRIMARY KEY,
  encounter_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  part TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',                 -- pending / locked / done / failed
  reward_grains INTEGER NOT NULL,
  locked_by_worker TEXT,
  locked_until INTEGER,
  lock_started_at INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  submit_tries INTEGER NOT NULL DEFAULT 0,
  review_feedback TEXT,
  output_json TEXT,
  done_by_worker TEXT,
  available_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  done_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, available_at);
CREATE INDEX IF NOT EXISTS idx_jobs_encounter ON jobs(encounter_id);

CREATE INDEX IF NOT EXISTS idx_jobs_held ON jobs(locked_by_worker) WHERE status = 'locked';
CREATE INDEX IF NOT EXISTS idx_jobs_done ON jobs(done_by_worker, done_at DESC) WHERE status = 'done';
CREATE INDEX IF NOT EXISTS idx_recent_diaries ON jobs(done_at DESC)
  WHERE ((stage = 'polish' AND part IN ('pet_a', 'pet_b')) OR stage = 'diary') AND status = 'done';
CREATE TABLE IF NOT EXISTS job_results (
  result_id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  model_name TEXT,
  accepted INTEGER NOT NULL,
  errors_json TEXT,
  output_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_results_worker ON job_results(worker_id,created_at DESC,job_id);
CREATE TABLE IF NOT EXISTS pet_memories (
  memory_id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL,
  type TEXT NOT NULL,
  about TEXT,
  text TEXT NOT NULL,
  encounter_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memories_pet ON pet_memories(pet_id, created_at);

CREATE TABLE IF NOT EXISTS relationships (
  pet_low TEXT NOT NULL,
  pet_high TEXT NOT NULL,
  type TEXT NOT NULL,
  intimacy INTEGER NOT NULL DEFAULT 0,
  tension INTEGER NOT NULL DEFAULT 0,
  encounter_count INTEGER NOT NULL DEFAULT 0,
  last_encounter_id TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (pet_low, pet_high)
);

CREATE TABLE IF NOT EXISTS npcs (
  npc_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  persona TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locations (
  location_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  background TEXT NOT NULL,
  lore_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS art_jobs (
  id TEXT PRIMARY KEY, uid TEXT NOT NULL, kind TEXT NOT NULL, prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', cost INTEGER NOT NULL, created INTEGER NOT NULL,
  worker TEXT, locked_until INTEGER, attempts INTEGER DEFAULT 0, errors INTEGER DEFAULT 0,
  result TEXT, finished INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS art_active ON art_jobs(uid) WHERE status IN ('pending','locked');
CREATE INDEX IF NOT EXISTS art_queue ON art_jobs(status,created);
CREATE INDEX IF NOT EXISTS art_cleanup ON art_jobs(created) WHERE prompt!='';
CREATE INDEX IF NOT EXISTS art_completed ON art_jobs(worker,finished);
CREATE INDEX IF NOT EXISTS art_user ON art_jobs(uid,created);
CREATE TABLE IF NOT EXISTS art_claims (
  job_id TEXT NOT NULL, worker TEXT NOT NULL, owner TEXT NOT NULL, claimed INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS art_usage ON art_claims(owner,claimed);
CREATE TABLE IF NOT EXISTS notifications (
  notif_id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  read_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notif_uid ON notifications(uid, created_at);

CREATE TABLE IF NOT EXISTS reports (
  report_id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_uid TEXT NOT NULL,
  target_kind TEXT NOT NULL,
  target_ref TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS world_quota (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind)
);

-- 好友关系与申请（不含拉黑，拉黑独立存 user_blocks 避免双边冲突）
CREATE TABLE IF NOT EXISTS friendships (
  user_low TEXT NOT NULL,
  user_high TEXT NOT NULL,
  status TEXT NOT NULL,                                   -- pending / accepted
  initiator_uid TEXT NOT NULL,
  source_encounter_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_low, user_high)
);
CREATE INDEX IF NOT EXISTS idx_friendships_low ON friendships(user_low, status);
CREATE INDEX IF NOT EXISTS idx_friendships_high ON friendships(user_high, status);

-- 单向拉黑表
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_uid TEXT NOT NULL,
  blocked_uid TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_uid, blocked_uid)
);
CREATE INDEX IF NOT EXISTS idx_blocks_blocked ON user_blocks(blocked_uid);

-- 双向约伴纸条
CREATE TABLE IF NOT EXISTS outing_invites (
  invite_id TEXT PRIMARY KEY,
  from_uid TEXT NOT NULL,
  to_uid TEXT NOT NULL,
  from_pet_id TEXT NOT NULL,
  to_pet_id TEXT NOT NULL,
  from_outing_id TEXT NOT NULL,
  to_outing_id TEXT,
  note TEXT,
  fallback_to_public INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending',                 -- pending / accepted / declined / expired / cancelled
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_invites_to ON outing_invites(to_uid, status, expires_at);
CREATE INDEX IF NOT EXISTS idx_invites_from ON outing_invites(from_uid, status);
CREATE INDEX IF NOT EXISTS idx_invites_status_exp ON outing_invites(status, expires_at);

-- 串门访客脚印/像素贴纸（每人每日对同一小屋限留 1 个）
CREATE TABLE IF NOT EXISTS room_footprints (
  footprint_id TEXT PRIMARY KEY,
  host_uid TEXT NOT NULL,
  visitor_uid TEXT NOT NULL,
  visitor_pet_id TEXT,
  sticker TEXT NOT NULL,                                  -- paw / fish / melon / star
  day TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE(host_uid, visitor_uid, day)
);
CREATE INDEX IF NOT EXISTS idx_footprints_host ON room_footprints(host_uid, created_at DESC);

-- 宠物短篇续篇线索（每只宠物最多保留 1 条 active，3 趟本人实际出门并结算内可自然接续一次）
CREATE TABLE IF NOT EXISTS pet_sequel_hooks (
  hook_id TEXT PRIMARY KEY,
  pet_id TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  source_encounter_id TEXT NOT NULL,
  seed_id TEXT NOT NULL,
  arc_step INTEGER NOT NULL DEFAULT 1,
  source_title TEXT NOT NULL,
  source_summary TEXT NOT NULL,
  key_detail TEXT NOT NULL,
  next_hint TEXT NOT NULL,
  preferred_npcs_json TEXT NOT NULL DEFAULT '[]',
  partner_pet_id TEXT,
  partner_owner_uid TEXT,
  partner_pet_name TEXT,
  friend_cue TEXT,
  remaining_trips INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'active',                  -- active / consumed / expired / replaced
  consumed_encounter_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sequel_hooks_pet ON pet_sequel_hooks(pet_id, status, created_at DESC);
`;

export type Row = Record<string, SQLInputValue>;

export class Db {
  readonly raw: DatabaseSync;
  private depth = 0;

  constructor(file: string) {
    this.raw = new DatabaseSync(file);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
    this.raw.exec(SCHEMA);
    this.migrate();
  }

  /** 给旧数据库补上后来新增的列、回填门牌号、建立新列索引，并将旧版中文关系类型归一为规范键名。 */
  private migrate() {
    const add: [string, string, string][] = [
      ['jobs', 'mcp_rules_version', 'INTEGER'],
      ['jobs', 'submit_tries', 'INTEGER NOT NULL DEFAULT 0'],
      ['jobs', 'review_feedback', 'TEXT'],
      ['pets', 'voice_notes_json', "TEXT NOT NULL DEFAULT '[]'"],
      ['outings', 'lang', "TEXT NOT NULL DEFAULT 'zh'"],
      ['encounters', 'lang', "TEXT NOT NULL DEFAULT 'zh'"],
      ['users', 'house_code', 'TEXT'],
      ['users', 'room_visibility', "TEXT NOT NULL DEFAULT 'friends_only'"],
      ['users', 'allow_guest_outing', 'INTEGER NOT NULL DEFAULT 1'],
      ['users', 'last_lang', "TEXT NOT NULL DEFAULT 'zh'"],
      ['outings', 'target_pet_id', 'TEXT'],
      ['outings', 'target_mode', 'TEXT'],
      ['outings', 'target_outing_id', 'TEXT'],
      ['outings', 'target_deadline_at', 'INTEGER'],
      ['outings', 'pool_entered_at', 'INTEGER'],
      ['outings', 'paired_at', 'INTEGER'],
      ['outings', 'fallback_to_public', 'INTEGER NOT NULL DEFAULT 1'],
      ['outings', 'free_recall', 'INTEGER NOT NULL DEFAULT 0'],
      ['outings', 'invite_id', 'TEXT'],
      ['outings', 'rule_version', 'INTEGER NOT NULL DEFAULT 1'],
      ['outings', 'origin_channel', "TEXT NOT NULL DEFAULT 'random'"],
      ['outings', 'solo_invite_eligible', 'INTEGER NOT NULL DEFAULT 0'],
      ['outings', 'solo_invite_rolled', 'INTEGER'],
      ['outings', 'prev_own_kind', 'TEXT'],
      ['outings', 'first_pool_entered_at', 'INTEGER'],
      ['outings', 'claimed_at', 'INTEGER'],
      ['outings', 'shadow_early_solo_at', 'INTEGER'],
      ['encounters', 'outing_relation', "TEXT NOT NULL DEFAULT 'random'"],
      ['encounters', 'solo_reason', 'TEXT'],
      ['encounters', 'story_seed_id', 'TEXT'],
      ['encounters', 'sequel_of_encounter_id', 'TEXT'],
      ['encounters', 'sequel_hook_id', 'TEXT'],
      ['encounters', 'read_a_at', 'INTEGER'],
      ['encounters', 'read_b_at', 'INTEGER'],
      ['room_placements', 'display_size', 'INTEGER NOT NULL DEFAULT 32'],
      ['pets', 'art_source', 'TEXT'],
      ['items', 'art_source', 'TEXT'],
    ];
    for (const [table, column, type] of add) {
      const cols = this.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);
      if (!cols.includes(column)) this.raw.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
    // 先补齐老用户的 6 位防混淆门牌号，再建唯一索引
    const needCodes = this.all<{ uid: string }>(`SELECT uid FROM users WHERE is_system = 0 AND house_code IS NULL`);
    if (needCodes.length) {
      this.tx(() => {
        for (const u of needCodes) {
          this.run(`UPDATE users SET house_code = ? WHERE uid = ?`, generateHouseCode(this), u.uid);
        }
      });
    }
    this.raw.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_house_code ON users(house_code) WHERE house_code IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_outings_target ON outings(status, target_mode, target_deadline_at);
      CREATE INDEX IF NOT EXISTS idx_encounters_owner_b ON encounters(owner_b_uid, status, finished_at DESC);
      CREATE INDEX IF NOT EXISTS idx_encounters_pet_a_done ON encounters(pet_a_id, status, finished_at DESC);
      CREATE INDEX IF NOT EXISTS idx_encounters_pet_b_done ON encounters(pet_b_id, status, finished_at DESC);
    `);
    const rels = this.all<{ pet_low: string; pet_high: string; type: string }>(
      `SELECT pet_low, pet_high, type FROM relationships`,
    );
    for (const r of rels) {
      const norm = normalizeRelationType(r.type);
      if (norm && norm !== r.type) {
        this.run(`UPDATE relationships SET type = ? WHERE pet_low = ? AND pet_high = ?`, norm, r.pet_low, r.pet_high);
      }
    }
    // 房间从 320 加宽到 480：旧摆放整体右移 80，保持在房间正中。user_version 保证只执行一次。
    this.tx(() => {
      const { user_version } = this.get<{ user_version: number }>('PRAGMA user_version')!;
      if (user_version >= 1) return;
      this.run('UPDATE room_placements SET pos_x = pos_x + 80');
      this.raw.exec('PRAGMA user_version = 1');
    });
  }

  run(sql: string, ...params: SQLInputValue[]) {
    return this.raw.prepare(sql).run(...params);
  }

  get<T = Row>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.raw.prepare(sql).get(...params) as T | undefined;
  }

  all<T = Row>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.raw.prepare(sql).all(...params) as T[];
  }

  /** 事务。可以嵌套调用，只有最外层真正提交。 */
  tx<T>(fn: () => T): T {
    if (this.depth > 0) {
      this.depth++;
      try { return fn(); } finally { this.depth--; }
    }
    this.raw.exec('BEGIN IMMEDIATE');
    this.depth = 1;
    try {
      const result = fn();
      this.raw.exec('COMMIT');
      return result;
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    } finally {
      this.depth = 0;
    }
  }

  close() {
    this.raw.close();
  }
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString('base64url')}`;
}

export function newToken(): string {
  return randomBytes(24).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function utcDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** 生成 6 位防混淆且全库唯一的门牌号。 */
export function generateHouseCode(db: Db): string {
  for (let tries = 0; tries < 32; tries++) {
    const bytes = randomBytes(HOUSE_CODE_LEN);
    let code = '';
    for (let i = 0; i < HOUSE_CODE_LEN; i++) {
      code += HOUSE_CODE_ALPHABET[bytes[i]! % HOUSE_CODE_ALPHABET.length]!;
    }
    if (!db.get(`SELECT 1 FROM users WHERE house_code = ?`, code)) return code;
  }
  throw new Error('Failed to generate unique house code');
}

export function pairKey(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}
