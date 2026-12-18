// 仅在游戏服务器本地管理规则，不创建数据库或执行应用迁移。
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { loadConfig } from './config.ts';
import { applyPatch, patchSchema, readRevision } from './mcpRules.ts';

const [cmd, ...args] = process.argv.slice(2);
const usage = 'show [版本] | history | check JSON | set JSON [预期版本] | rollback 版本 [预期版本]（JSON 可用 - 从标准输入读取）';
const version = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().nonnegative());
const print = (data: unknown) => console.log(JSON.stringify(data, null, 2));

function run(db: DatabaseSync) {
  if (cmd === 'show' && args.length <= 1) {
    return print(readRevision(db, version.optional().parse(args[0])));
  }
  if (cmd === 'history' && !args.length) {
    return print(db.prepare('SELECT version,created_at,restored_from FROM mcp_rule_versions ORDER BY version DESC LIMIT 50').all());
  }
  if (!['set', 'check', 'rollback'].includes(cmd ?? '') || !args.length || args.length > (cmd === 'check' ? 1 : 2)) {
    throw new Error(usage);
  }

  const input = args[0]!;
  const restore = cmd === 'rollback' ? version.parse(input) : null;
  const patch = restore === null
    ? patchSchema.parse(JSON.parse(input === '-' ? readFileSync(0, 'utf8') : input))
    : null;
  const expected = version.optional().parse(args[1]);

  // 修改时先取得写锁，再按最新版本合并，以免并发发布丢失字段。
  if (cmd !== 'check') db.exec('BEGIN IMMEDIATE');
  const current = readRevision(db);
  if (expected !== undefined && expected !== current.version) throw new Error(`规则已变更，当前版本 ${current.version}`);
  const settings = restore === null
    ? applyPatch(current.settings, patch!)
    : readRevision(db, restore).settings;
  if (cmd === 'check') return print({ based_on: current.version, settings });
  const result = db.prepare('INSERT INTO mcp_rule_versions(settings,created_at,restored_from) VALUES(?,?,?)')
    .run(JSON.stringify(settings), Date.now(), restore);
  db.exec('COMMIT');
  print({ version: Number(result.lastInsertRowid), settings });
}

try {
  const file = path.join(loadConfig().dataDir, 'pets.db');
  if (!existsSync(file)) throw new Error('未找到游戏数据库，请检查 DATA_DIR');
  const db = new DatabaseSync(file, { readOnly: cmd !== 'set' && cmd !== 'rollback' });
  try {
    db.exec('PRAGMA busy_timeout=5000');
    run(db);
  } finally {
    db.close(); // 未提交的更改会自动回滚
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
}
