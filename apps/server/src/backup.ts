// 在线备份：SQLite 用官方 backup 接口拷一份一致的快照，上传文件按内容哈希命名、只增不改，增量复制即可。
// 在仓库根目录运行：DATA_DIR=./data BACKUP_DIR=./backups node apps/server/src/backup.ts

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';

const dataDir = path.resolve(process.env.DATA_DIR ?? 'data');
const backupDir = path.resolve(process.env.BACKUP_DIR ?? path.join(dataDir, '..', 'bagua-backups'));
const keep = Number(process.env.BACKUP_KEEP ?? 14);

fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.join(backupDir, `pets-${stamp}.db`);

const db = new DatabaseSync(path.join(dataDir, 'pets.db'), { readOnly: true });
await backup(db, dest);
db.close();

// 旧的数据库快照只留最近 keep 份
const snaps = fs.readdirSync(backupDir).filter((f) => /^pets-.*\.db$/.test(f)).sort();
for (const old of snaps.slice(0, Math.max(0, snaps.length - keep))) fs.rmSync(path.join(backupDir, old));

// 上传文件按哈希分目录存放，只补拷备份里还没有的
const src = path.join(dataDir, 'uploads');
if (fs.existsSync(src)) fs.cpSync(src, path.join(backupDir, 'uploads'), { recursive: true, force: false });
console.log(`备份完成：${path.basename(dest)}`);
