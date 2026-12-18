// DATA_DIR=./data BACKUP_DIR=./backups node apps/server/src/backup.ts
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';

const dataDir = path.resolve(process.env.DATA_DIR ?? 'data');
const backupDir = path.resolve(process.env.BACKUP_DIR ?? path.join(dataDir, '..', 'bagua-backups'));
const keep = Number(process.env.BACKUP_KEEP ?? 3);
if (!Number.isSafeInteger(keep) || keep < 1) throw new Error('BACKUP_KEEP 必须是正整数');
process.umask(0o077);
fs.mkdirSync(backupDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dest = path.join(backupDir, `pets-${stamp}.db`);
const tmp = dest + '.partial';

const db = new DatabaseSync(path.join(dataDir, 'pets.db'), { readOnly: true });
try {
  await backup(db, tmp);
  const snapshot = new DatabaseSync(tmp, { readOnly: true });
  try {
    if (snapshot.prepare('PRAGMA integrity_check').get()?.integrity_check !== 'ok') {
      throw new Error('数据库备份完整性检查失败');
    }
  } finally { snapshot.close(); }
  // 图片按内容哈希命名。复制中断也不能留下一个被后续增量备份当作完整的文件。
  const src = path.join(dataDir, 'uploads');
  if (fs.existsSync(src)) {
    for (const file of fs.readdirSync(src, { recursive: true, withFileTypes: true })) {
      if (!file.isFile()) continue;
      const from = path.join(file.parentPath, file.name);
      const to = path.join(backupDir, 'uploads', path.relative(src, from));
      if (fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size) continue;
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to + '.partial');
      fs.renameSync(to + '.partial', to);
    }
  }
  fs.renameSync(tmp, dest);
} finally {
  db.close();
  for (const suffix of ['', '-wal', '-shm']) fs.rmSync(tmp + suffix, { force: true });
}

const snaps = fs.readdirSync(backupDir).filter(f => /^pets-\d{4}-\d\d-\d\dT[\d-]+Z\.db$/.test(f)).sort();
for (const old of snaps.slice(0, -keep)) fs.rmSync(path.join(backupDir, old));
console.log(`备份完成：${path.basename(dest)}`);
