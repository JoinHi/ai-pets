// 仅在服务器上执行。面向运营人员，不提供公网管理端口。
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { Db } from './db.ts';
import { cap, loadConfig, modes } from './config.ts';
import { admissions, issueInvite } from './registration.ts';

const config = loadConfig();
const file = path.join(config.dataDir, 'pets.db');
if (!fs.existsSync(file)) throw new Error('未找到游戏数据库，请检查 DATA_DIR');
const db = new Db(file);
const [cmd, ...args] = process.argv.slice(2);
const positive = z.coerce.number().int().min(1);
try {
  switch (cmd) {
    case 'status':
      console.table([admissions(db, config)]);
      break;
    case 'set': {
      const [mode, total, daily] = z.tuple([modes, cap, cap]).parse(args);
      db.run('INSERT OR REPLACE INTO registration_settings VALUES(1,?,?,?)', mode, total, daily);
      console.table([admissions(db, config)]);
      break;
    }
    case 'issue': {
      const [quantity = '1', days = '7', target] = args;
      const count = positive.max(500).parse(quantity);
      const ttl = positive.max(365).parse(days);
      const subject = z.string().regex(/^[1-9]\d*$/).optional().parse(target) ?? null;
      const now = Date.now();
      const codes = db.tx(() => Array.from({ length: count }, () => issueInvite(db, now, ttl, subject, 'admin')));
      for (const { id, code } of codes) console.log(id, code);
      break;
    }
    case 'revoke':
      if (!db.run('UPDATE invite_codes SET revoked_at=? WHERE id=? AND used_at IS NULL AND revoked_at IS NULL',
        Date.now(), z.string().parse(args[0])).changes) throw new Error('找不到可撤销的邀请码');
      break;
    case 'list':
      console.table(db.all('SELECT id,issued_by,target_linuxdo,expires_at,revoked_at,used_by FROM invite_codes ORDER BY created_at DESC LIMIT 500'));
      break;
    case 'waitlist':
      console.table(db.all('SELECT * FROM waitlist ORDER BY created_at'));
      break;
    default:
      throw new Error('status | set MODE TOTAL DAILY | issue [数量] [天数] [LINUX DO ID] | revoke ID | list | waitlist');
  }
} finally {
  db.close();
}
