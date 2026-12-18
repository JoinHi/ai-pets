import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildApp, type App } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { Db, hashToken } from '../src/db.ts';
import { admissions, issueInvite } from '../src/registration.ts';
import { endpoints } from '../src/identity.ts';

async function fixture(t: TestContext, options: Partial<Config> = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pets-identity-'));
  const config = loadConfig({
    dataDir, devSignup: false, registrationMode: 'invite', registrationCap: 20, dailyCap: 20, minTrust: 1,
    publicOrigin: 'https://game.example', linuxDo: { id: 'client', secret: 'secret' }, authSocket: null,
    turnstile: null, officialWorkerToken: null, webDistDir: dataDir, ...options,
  });
  const game = await buildApp(config);
  t.after(async () => { await game.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const profile = { id: 123, active: true, silenced: false, trust_level: 1 };
  const challenge = { success: true, hostname: 'game.example', action: 'register' };
  let pkce = '';
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    assert.equal(options.redirect, 'error');
    if (url === endpoints.token) {
      assert.equal(headers.get('authorization'), 'Basic ' + Buffer.from('client:secret').toString('base64'));
      const fields = new URLSearchParams(String(options.body));
      assert.equal(fields.get('redirect_uri'), 'https://game.example/api/auth/linuxdo/callback');
      pkce = createHash('sha256').update(fields.get('code_verifier')!).digest('base64url');
      return Response.json({ access_token: 'private-access-token' });
    }
    if (url === endpoints.challenge) return Response.json(challenge);
    assert.equal(url, endpoints.profile);
    assert.equal(headers.get('authorization'), 'Bearer private-access-token');
    return Response.json(profile);
  });
  return { ...game, config, profile, challenge, pkce: () => pkce };
}

function browser({ app }: App) {
  const jar: Record<string, string> = {};
  async function send(url: string, payload?: Record<string, unknown>) {
    const res = await app.inject({
      url, method: payload ? 'POST' : 'GET', payload, cookies: jar,
      headers: { 'x-pets': '1', origin: 'https://game.example' },
    });
    for (const c of res.cookies) {
      if (!c.value) delete jar[c.name];
      else jar[c.name] = c.value;
    }
    return res;
  }
  async function begin(link = false) {
    const start = await send('/api/auth/linuxdo/start', { link });
    assert.equal(start.statusCode, 200, start.body);
    const url = new URL(start.json().url);
    assert.equal(url.origin, 'https://connect.linux.do');
    assert.ok(!url.searchParams.has('client_secret'));
    const callback = '/api/auth/linuxdo/callback?code=code&state=' + url.searchParams.get('state');
    return { url, callback };
  }
  async function login(link = false) {
    const { callback } = await begin(link);
    return (await send(callback)).headers.location;
  }
  const register = (invite_code?: string, challenge?: string) => send('/api/auth/register', { nickname: '小树', invite_code, challenge });
  return { send, jar, begin, login, register };
}

test('OAuth 验证浏览器、一次性 state、PKCE，生产环境禁止裸注册和身份伪造', async t => {
  const game = await fixture(t);
  const a = browser(game);
  assert.equal((await a.send('/api/auth/register', { nickname: 'x', provider: 'linuxdo', id: '123' })).statusCode, 401);
  const { callback, url } = await a.begin();
  assert.equal((await browser(game).send(callback)).headers.location, '/?auth=failed');
  assert.equal((await a.send(callback)).headers.location, '/');
  assert.equal(game.pkce(), url.searchParams.get('code_challenge'));
  assert.equal((await a.send(callback)).headers.location, '/?auth=failed');
  assert.equal((await a.register()).statusCode, 403);
  assert.equal(admissions(game.db, game.config).players, 0);
  game.profile.active = false;
  assert.equal(await browser(game).login(), '/?auth=failed');
  game.profile.active = true;
  game.profile.silenced = true;
  assert.equal(await browser(game).login(), '/?auth=failed');
});

test('定向邀请、过期、撤销与重放。会话有期限，可退出且防跨站写入', async t => {
  const game = await fixture(t);
  const { db, app } = game;
  const a = browser(game);
  await a.login();
  const invite = (target: string | null = null, days = 1) => issueInvite(db, Date.now(), days, target, 'admin');
  const revoked = invite();
  db.run('UPDATE invite_codes SET revoked_at=1 WHERE id=?', revoked.id);
  for (const invalid of [invite('456'), invite(null, -1), revoked]) {
    assert.equal((await a.register(invalid.code)).statusCode, 403);
  }
  const issued = invite('123');
  const res = await a.register(issued.code);
  assert.equal(res.statusCode, 200, res.body);
  assert.equal(res.json().token, undefined);
  const c = res.cookies.find(c => c.name === '__Host-pets_session')!;
  assert.ok(c.httpOnly && c.secure && c.sameSite === 'Lax' && c.path === '/');
  assert.equal(db.get('SELECT used_by FROM invite_codes WHERE id=?', issued.id)?.used_by, res.json().uid);
  assert.equal((await a.send('/api/home')).json().me.food_grains, 300);
  assert.equal((await a.send('/api/home')).headers['cache-control'], 'private, no-store');
  for (const headers of [{}, { 'x-pets': '1', origin: 'https://other.example' }]) {
    assert.equal((await app.inject({ url: '/api/auth/logout', method: 'POST', headers, cookies: a.jar })).statusCode, 403);
  }
  const copy = browser(game);
  Object.assign(copy.jar, a.jar);
  await a.send('/api/auth/logout', {});
  assert.equal((await copy.send('/api/me')).statusCode, 401);
  game.profile.id++;
  const b = browser(game);
  await b.login();
  assert.equal((await b.register(issued.code)).statusCode, 403);
  assert.equal(admissions(db, game.config).players, 1);
  game.profile.id--;
  db.run("INSERT INTO registration_settings VALUES(1,'closed',1,1)");
  assert.equal(await a.login(), '/');
  assert.equal((await a.send('/api/me')).json().uid, res.json().uid);
  db.run('UPDATE sessions SET expires_at=1');
  assert.equal((await a.send('/api/me')).statusCode, 401);
});

test('最后一个名额并发争用不超发，剩余邀请码可在下一批核销，系统账号不计数', async t => {
  const game = await fixture(t, { registrationCap: 1, dailyCap: 1 });
  const a = browser(game), b = browser(game);
  await a.login();
  game.profile.id++;
  await b.login();
  const { db } = game;
  const codes = [a,b].map(() => issueInvite(db, Date.now(), 7, null, 'test').code);
  const results = await Promise.all([a.register(codes[0]), b.register(codes[1])]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200,403]);
  assert.equal(db.get('SELECT count(*) n FROM invite_codes WHERE used_at IS NOT NULL')?.n, 1);
  assert.equal(db.get("SELECT count(*) n FROM food_ledger WHERE reason='signup'")?.n, 1);
  const i = results.findIndex(r => r.statusCode === 403);
  const loser = [a,b][i]!;
  assert.equal((await loser.send('/api/auth/status')).json().reason, 'full');
  await loser.send('/api/auth/waitlist', {});
  await loser.send('/api/auth/waitlist', {});
  assert.equal(db.get('SELECT count(*) n FROM waitlist')?.n, 1);
  db.run("INSERT INTO registration_settings VALUES(1,'invite',2,1)");
  assert.equal((await loser.send('/api/auth/status')).json().reason, 'daily');
  db.run('UPDATE registration_settings SET daily=2');
  assert.equal((await loser.register(codes[i])).statusCode, 200);
  assert.equal(db.get('SELECT count(*) n FROM waitlist')?.n, 0);
});

test('旧账号绑定保留资产，撤销旧钥匙与旧会话，不可跨小屋抢绑', async t => {
  const game = await fixture(t, { registrationMode: 'closed' });
  const { db } = game;
  for (const uid of ['first', 'second']) {
    db.run("INSERT INTO users(uid,nickname,token_hash,food_grains,created_at) VALUES(?,?,?,42,1)", uid, uid, hashToken(uid));
  }
  db.run("INSERT INTO pets(pet_id,owner_uid,name,personality,catchphrase,hidden_obsession,created_at) VALUES('p','first','cat','','','',1)");
  const a = browser(game), b = browser(game);
  const legacy = '/api/auth/legacy';
  assert.equal((await game.app.inject({ url: '/api/me', headers: { authorization: 'Bearer first' } })).statusCode, 401);
  await a.send(legacy, { token: 'first' });
  await b.send(legacy, { token: 'first' });
  assert.equal(await a.login(true), '/?auth=linked');
  assert.equal((await b.send('/api/me')).statusCode, 401);
  assert.equal((await b.send(legacy, { token: 'first' })).statusCode, 401);
  await b.send(legacy, { token: 'second' });
  assert.equal(await b.login(true), '/?auth=conflict');
  assert.equal((await b.send('/api/me')).json().uid, 'second');
  const me = (await a.send('/api/me')).json();
  assert.equal(me.pet.pet_id, 'p');
  assert.equal(me.food_grains, 142, '原有 42 粒保留，外加当天口粮 100 粒');
  assert.equal((await a.send('/api/auth/legacy/rotate', {})).statusCode, 403);
});

test('限额模式依等级判断，Turnstile 必须验证且绑定域名和用途', async t => {
  const game = await fixture(t, { registrationMode: 'limited', turnstile: { siteKey: 'public', secret: 'private' } });
  const a = browser(game);
  game.profile.trust_level = 0;
  await a.login();
  assert.equal((await a.send('/api/auth/status')).json().inviteRequired, true);
  assert.equal((await a.register(undefined, 'ok')).statusCode, 403);
  game.profile.trust_level = 1;
  await a.login();
  assert.equal((await a.register()).statusCode, 403);
  game.challenge.hostname = 'other.example';
  assert.equal((await a.register(undefined, 'bad')).statusCode, 403);
  game.challenge.hostname = 'game.example';
  game.challenge.action = 'other';
  assert.equal((await a.register(undefined, 'bad')).statusCode, 403);
  game.challenge.action = 'register';
  assert.equal((await a.register(undefined, 'ok')).statusCode, 200);
});

test('运营命令、备份轮换及恢复，旧库查询索引与上传配额', async t => {
  const game = await fixture(t);
  const { config, db } = game;
  const dir = config.dataDir;
  const cmd = (name: string, ...args: string[]) => execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../src', name + '.ts'), ...args], {
    encoding: 'utf8', env: { ...process.env, DATA_DIR: dir, BACKUP_DIR: path.join(dir, 'snapshots'), BACKUP_KEEP: '2' },
  });
  cmd('admissions', 'set', 'invite', '100', '5');
  const [,code] = cmd('admissions', 'issue').trim().split(' ');
  const user = browser(game);
  await user.login();
  assert.equal((await user.register(code)).statusCode, 200);
  const me = (await user.send('/api/me')).json();
  db.run('INSERT INTO upload_usage VALUES(?,?,?)', me.uid, new Date().toISOString().slice(0,10), 20*1024*1024);
  const res = await game.app.inject({ url: '/api/uploads', method: 'POST', cookies: user.jar, headers: { 'x-pets': '1', 'content-type': 'image/jpeg' }, payload: Buffer.from([255,216,255,0]) });
  assert.equal(res.statusCode, 429);
  fs.writeFileSync(path.join(dir,'uploads','sample'), 'upload');
  for (let i=0;i<3;i++) cmd('backup');
  const files = fs.readdirSync(path.join(dir, 'snapshots')).filter(x => x.endsWith('.db'));
  assert.equal(files.length, 2);
  assert.equal(fs.readFileSync(path.join(dir,'snapshots','uploads','sample'), 'utf8'), 'upload');
  const restored = new Db(path.join(dir, 'snapshots', files[1]!));
  try {
    assert.equal(admissions(restored, config).total, 100);
    assert.equal(restored.get('SELECT uid FROM auth_identities')?.uid, me.uid);
    assert.match(String(restored.get("EXPLAIN QUERY PLAN SELECT * FROM outings WHERE owner_uid='a' AND status!='returned' ORDER BY started_at DESC LIMIT 1")?.detail), /idx_outings_active_owner/);
  } finally { restored.close(); }
});

test('代理地址不可由外部请求随意覆盖，钥匙登录限流', async t => {
  const game = await fixture(t, { linuxDo: null, trustLocalProxy: true, registrationMode: 'open' });
  const b = browser(game);
  assert.equal((await b.send('/api/auth/status')).json().linuxdo, false);
  assert.equal((await b.send('/api/auth/status')).json().keySignup, true);
  for (let i=0; i<11; i++) {
    const response = await game.app.inject({
      method: 'POST', url: '/api/auth/legacy', remoteAddress: '192.0.2.1',
      headers: { 'x-pets':'1', 'x-forwarded-for': '10.1.1.' + i }, payload: { token: 'invalid' },
    });
    assert.equal(response.statusCode, i < 10 ? 401 : 429);
  }
});

test('重复授权只创建一个身份，失败时第二张券不被消耗', async t => {
  const game = await fixture(t);
  const a = browser(game), b = browser(game);
  await a.login();
  await b.login();
  const codes = [a,b].map(() => issueInvite(game.db, Date.now(), 7, null, 'test').code);
  const results = await Promise.all([a.register(codes[0]), b.register(codes[1])]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200,409]);
  assert.equal(game.db.get('SELECT count(*) n FROM invite_codes WHERE used_at IS NULL')?.n, 1);
  assert.equal(game.db.get('SELECT count(*) n FROM auth_identities')?.n, 1);
});

test('默认开放注册：LV0 无需邀请，同一出口可注册多名玩家，达到 1000 人后仅阻止新注册', async t => {
  const defaults = loadConfig();
  const game = await fixture(t, {
    registrationMode: defaults.registrationMode, registrationCap: defaults.registrationCap, dailyCap: defaults.dailyCap,
  });
  const { db, profile } = game;
  profile.trust_level = 0;
  db.raw.exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<996)
    INSERT INTO users(uid,nickname,created_at) SELECT 'old'||i,'player',unixepoch()*1000 FROM n`);
  const invite = issueInvite(db, Date.now(), 7, null, 'test');
  for (let i = 0; i < 4; i++) {
    profile.id = 2000 + i;
    const player = browser(game);
    assert.equal(await player.login(), '/');
    const status = (await player.send('/api/auth/status')).json();
    assert.equal(status.mode, 'open');
    assert.equal(status.inviteRequired, false);
    assert.equal(status.reason, null);
    assert.equal((await player.register(i === 0 ? invite.code : undefined)).statusCode, 200);
  }
  assert.equal(db.get('SELECT used_at FROM invite_codes WHERE id=?', invite.id)?.used_at, null);
  profile.id = 2004;
  const next = browser(game);
  await next.login();
  assert.equal((await next.send('/api/auth/status')).json().reason, 'full');
  assert.equal((await next.register()).statusCode, 403);
  assert.equal(admissions(db, game.config).players, 1000);
  profile.id = 2000;
  const returning = browser(game);
  await returning.login();
  assert.equal((await returning.send('/api/me')).statusCode, 200);
});

test('未启用 OAuth 时昵称注册、钥匙回家和每日限额', async t => {
  const game = await fixture(t, { linuxDo: null, registrationMode: 'open', dailyCap: 1 });
  const a = browser(game);
  const res = await a.register();
  assert.equal(res.statusCode, 200);
  const { token, uid } = res.json();
  assert.ok(token);
  assert.equal(game.db.get('SELECT token_hash FROM users WHERE uid=?', uid)?.token_hash, hashToken(token));
  assert.equal((await a.send('/api/me')).json().uid, uid);
  await a.send('/api/auth/logout', {});
  const b = browser(game);
  assert.equal((await b.send('/api/auth/status')).json().reason, 'daily');
  assert.equal((await b.register()).statusCode, 403);
  assert.equal((await b.send('/api/auth/legacy', { token })).statusCode, 200);
  assert.equal((await b.send('/api/me')).json().uid, uid);
});

test('同一 IP 每小时最多注册三个钥匙账号，失败不占名额，超限不消耗邀请码', async t => {
  const game = await fixture(t, { linuxDo: null });
  assert.equal((await browser(game).register()).statusCode, 403);
  for (let i = 0; i < 4; i++) {
    const invite = issueInvite(game.db, Date.now(), 7, null, 'test');
    assert.equal((await browser(game).register(invite.code)).statusCode, i < 3 ? 200 : 429);
  }
  assert.equal(admissions(game.db, game.config).players, 3);
  assert.equal(game.db.get('SELECT count(*) n FROM invite_codes WHERE used_at IS NULL')?.n, 1);
});
