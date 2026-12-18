// 世界骨架初始化：写入首批 NPC、地点和系统账号（中文默认存库，运行时通过 worldData 按语言切换）。

import { TOWN_NAME } from '@pets/shared';
import type { Db } from './db.ts';
import { hashToken } from './db.ts';
import { SCENE_CARDS_BY_LANG, WORLD_LOCATIONS, WORLD_NPCS } from './worldData.ts';

export const SYSTEM_UID_WORLD = 'u_world';
export const SYSTEM_UID_OFFICIAL = 'u_official';
export const OFFICIAL_WORKER_ID = 'w_official';

export const SCENE_CARDS = SCENE_CARDS_BY_LANG.zh;

export function seedWorld(db: Db, officialWorkerToken: string | null) {
  const now = Date.now();
  db.tx(() => {
    for (const [uid, nickname] of [[SYSTEM_UID_WORLD, TOWN_NAME.zh], [SYSTEM_UID_OFFICIAL, '值班写手']] as const) {
      db.run(
        `INSERT INTO users (uid, nickname, is_system, created_at) VALUES (?, ?, 1, ?)
         ON CONFLICT(uid) DO UPDATE SET nickname = excluded.nickname`,
        uid, nickname, now,
      );
    }
    for (const npc of WORLD_NPCS) {
      db.run(
        `INSERT INTO npcs (npc_id, name, persona) VALUES (?, ?, ?)
         ON CONFLICT(npc_id) DO UPDATE SET name = excluded.name, persona = excluded.persona`,
        npc.npc_id, npc.name.zh, npc.persona.zh,
      );
    }
    for (const loc of WORLD_LOCATIONS) {
      db.run(
        `INSERT INTO locations (location_id, name, description, background) VALUES (?, ?, ?, ?)
         ON CONFLICT(location_id) DO UPDATE SET name = excluded.name, description = excluded.description, background = excluded.background`,
        loc.location_id, loc.name.zh, loc.description.zh, loc.background,
      );
    }
    if (officialWorkerToken) {
      const hash = hashToken(officialWorkerToken);
      db.run(
        `INSERT INTO workers (worker_id, owner_uid, kind, name, token_hash, created_at)
         VALUES (?, ?, 'official', '值班保底写手', ?, ?)
         ON CONFLICT(worker_id) DO UPDATE SET kind='official', token_hash = excluded.token_hash`,
        OFFICIAL_WORKER_ID, SYSTEM_UID_OFFICIAL, hash, now,
      );
    } else {
      db.run("UPDATE workers SET kind='revoked' WHERE worker_id=? AND kind='official'", OFFICIAL_WORKER_ID);
    }
  });
}
