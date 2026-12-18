// 仅允许调整助力策略和写作偏好。工具权限、稿件校验和游戏结算仍由代码定义。
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { STAGES } from '@pets/shared';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { sanitizeMaterial } from './safety.ts';

const note = z.string().trim().min(1).max(600).refine(
  s => sanitizeMaterial(s) === s && !/[\r\n\t\u2028\u2029]/.test(s),
  '写作偏好只能填写单行文字，不能包含素材标记或控制字符',
);
const scope = z.enum(['all', ...STAGES]);
const localizedNote = z.strictObject({ zh: note.optional(), en: note.optional() })
  .refine(n => n.zh || n.en, '至少填写一种语言');
const settingsSchema = z.strictObject({
  maintenance: z.boolean(),
  prefer_isolated_agent: z.boolean(),
  report_every: z.number().int().min(1).max(100),
  hourly_limit: z.number().int().min(0).max(10000).nullable(),
  lock_sec: z.number().int().min(30).max(3600).nullable(),
  claim_wait_sec: z.number().int().min(0).max(30),
  writing: z.partialRecord(scope, localizedNote),
});

type Settings = z.infer<typeof settingsSchema>;
const defaults: Settings = {
  maintenance: false,
  prefer_isolated_agent: true,
  report_every: 1,
  hourly_limit: null,
  lock_sec: null,
  claim_wait_sec: 20,
  writing: {},
};

// 运营可单改一道工序的一种语言，null 清除对应偏好。写入数据库的始终是完整快照。
const languagePatch = z.strictObject({ zh: note.nullish(), en: note.nullish() })
  .refine(n => Object.keys(n).length > 0, '请指定语言');
export const patchSchema = settingsSchema.partial().extend({
  writing: z.partialRecord(scope, languagePatch.nullable())
    .refine(w => Object.keys(w).length > 0, '请指定工序，清空全部偏好用 null').nullish(),
}).refine(p => Object.keys(p).length > 0, '请至少指定一个设置');

export function applyPatch(current: Settings, patch: z.infer<typeof patchSchema>): Settings {
  const writing = patch.writing === null ? {} : structuredClone(current.writing);
  for (const key of scope.options) {
    const change = patch.writing?.[key];
    if (change === undefined) continue;
    const merged = change === null ? {} : { ...writing[key], ...change };
    const { zh, en } = merged;
    if (zh || en) writing[key] = { zh: zh ?? undefined, en: en ?? undefined };
    else delete writing[key];
  }
  return settingsSchema.parse({ ...current, ...patch, writing });
}

export function readRevision(raw: DatabaseSync, version?: number) {
  if (version === 0) return { version: 0, settings: defaults };
  const row = version === undefined
    ? raw.prepare('SELECT version,settings FROM mcp_rule_versions ORDER BY version DESC LIMIT 1').get()
    : raw.prepare('SELECT version,settings FROM mcp_rule_versions WHERE version=?').get(version);
  if (!row) {
    if (version !== undefined) throw new Error(`找不到规则版本 ${version}`);
    return { version: 0, settings: defaults };
  }
  const settings = settingsSchema.parse({ ...defaults, ...JSON.parse(String(row.settings)) });
  return { version: Number(row.version), settings };
}

export function mcpRules(db: Db, config: Config) {
  const { version, settings } = readRevision(db.raw);
  return {
    ...settings,
    version,
    hourly_limit: settings.hourly_limit ?? config.mcpMaxJobsPerHour,
    lock_sec: settings.lock_sec ?? config.mcpLockSec,
  };
}

export type McpRules = ReturnType<typeof mcpRules>;
