// 故事小铺（原“星际算力站”）：柔和去工程化的双语持续助力看板 + MCP 三步引导 + 钥匙管理 + 抢先围观。

import { useEffect, useRef, useState } from 'react';
import { formatFood, type Lang } from '@pets/shared';
import { api, type EncounterBrief } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Icon } from './Icon.tsx';

interface WorkerInfo {
  worker_id: string;
  name: string;
  key_version: string;
  model_name: string | null;
  jobs_done: number;
  jobs_rejected: number;
  abandons: number;
  last_seen_at: number | null;
  active_stage: string | null;
  active_part: string | null;
}

interface ActiveJobInfo {
  job_id: string;
  stage: string;
  part: string;
  lock_started_at: number | null;
  worker_id: string;
  worker_name: string;
}

interface RecentDoneInfo {
  job_id: string;
  stage: string;
  part: string;
  reward_grains: number;
  done_at: number;
  encounter_status: string;
}

type WorkshopKey = { worker_id: string; key_version: string; token: string };

type ClientId = 'claude' | 'codex' | 'antigravity' | 'other';

function mcpSetup(client: ClientId, url: string, lang: Lang): { where: string; snippet: string; note?: string } {
  const en = lang === 'en';
  switch (client) {
    case 'claude':
      return { where: en ? 'Run in your terminal:' : '在终端里运行：', snippet: `claude mcp add --transport http bagua ${url}` };
    case 'codex':
      return {
        where: en ? 'Add to ~/.codex/config.toml:' : '加到 ~/.codex/config.toml：',
        snippet: `[mcp_servers.bagua]\nurl = "${url}"`,
        note: en
          ? 'If your Codex build does not support url yet, use command = "npx" and args = ["-y", "mcp-remote", "<the URL above>"].'
          : '如果你的 Codex 版本还不支持 url 写法，改用 command = "npx" 和 args = ["-y", "mcp-remote", "上面的地址"]。',
      };
    case 'antigravity':
      return {
        where: en ? 'Open mcp_config.json in your Agent MCP settings and add:' : '在 Agent 面板的 MCP 设置里打开 mcp_config.json，加入：',
        snippet: JSON.stringify({ mcpServers: { bagua: { serverUrl: url } } }, null, 2),
      };
    default:
      return {
        where: en ? 'Add a Streamable HTTP MCP server in your client with this URL:' : '在客户端里添加一个 Streamable HTTP 类型的 MCP 服务，地址填：',
        snippet: url,
      };
  }
}

interface WorkersResponse {
  workers: WorkerInfo[];
  earned_grains: number;
  shared_grains: number;
  total_done: number;
  today_done: number;
  active_job: ActiveJobInfo | null;
  recent_done: RecentDoneInfo[];
  queue: { waiting: number; pending: number };
  mcp_jobs_per_hour: number;
}

export function ContributePanel({ uid, onOpenEncounter, notify }: { uid: string; onOpenEncounter: (id: string) => void; notify: (m: string) => void }) {
  const { lang, p, fmtDateTime, fmtTime, stageText } = useI18n();
  const [data, setData] = useState<WorkersResponse | null>(null);
  const [previews, setPreviews] = useState<EncounterBrief[]>([]);
  const [client, setClient] = useState<ClientId>('claude');
  const storageKey = `pets_mcp:${uid}`;
  const [address, setAddress] = useState<WorkshopKey | null>(null);
  const temporary = useRef<WorkshopKey | null>(null);
  const revision = useRef(0);

  function saveAddress(key: WorkshopKey | null) {
    revision.current++;
    setAddress(key);
    temporary.current = key;
  }

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const version = revision.current;
    const [w, e] = await Promise.all([
      api.get<WorkersResponse>('/api/workers'),
      api.get<{ previews: EncounterBrief[] }>('/api/encounters'),
    ]);
    if (version !== revision.current) return;
    const key = temporary.current;
    const valid = key && w.workers.some((worker) =>
      worker.worker_id === key.worker_id && worker.key_version === key.key_version);
    setAddress(valid ? key : null);
    setData(w);
    setPreviews(e.previews);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
    // 迁移旧浏览器内的地址，只在本次打开期间显示。
    try {
      const previous = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
      if (typeof previous?.token === 'string' && /^[A-Za-z0-9_-]{32}$/.test(previous.token)) temporary.current = previous;
      localStorage.removeItem(storageKey);
    } catch { /* storage disabled */ }
    const timer = setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 10_000);
    return () => clearInterval(timer);
  }, [storageKey]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); await load(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  const create = () => run(async () => {
    saveAddress(await api.post<WorkshopKey>('/api/workers', {
      name: p('AI 写作助手', 'AI Writing Helper'), kind: 'mcp',
    }));
  });
  const rotate = (id: string) => run(async () => {
    saveAddress(await api.post<WorkshopKey>(`/api/workers/${id}/rotate`));
    notify(p('新地址已换好，旧地址立刻失效', 'Rotated—old address is now revoked'));
  });
  const revoke = (id: string) => run(async () => {
    await api.del(`/api/workers/${id}`);
    if (address?.worker_id === id) saveAddress(null);
    notify(p('这把写手钥匙已作废', 'Helper key revoked'));
  });

  const clients: { id: ClientId; label: string }[] = [
    { id: 'claude', label: 'Claude Code' },
    { id: 'codex', label: 'Codex' },
    { id: 'antigravity', label: 'Antigravity' },
    { id: 'other', label: p('其他', 'Other') },
  ];

  const server = window.location.origin.replace(':5173', ':8787');
  const workers = data?.workers ?? [];
  const mcpToken = address?.token;
  const mcpUrl = mcpToken ? `${server}/mcp/${mcpToken}` : `${server}/mcp/${p('<你的专属钥匙>', '<YOUR_HELPER_KEY>')}`;
  const setup = mcpSetup(client, mcpUrl, lang);
  const copy = (text: string, msg = p('已复制', 'Copied')) => { void navigator.clipboard.writeText(text); notify(msg); };
  const online = (w: WorkerInfo) => Boolean(w.active_stage) || (w.last_seen_at !== null && Date.now() - w.last_seen_at < 120_000);
  const status = (w: WorkerInfo) => {
    if (w.active_stage) return p(`正在赶稿 · 「${stageText(w.active_stage, w.active_part ?? '')}」`, `Writing · ${stageText(w.active_stage, w.active_part ?? '')}`);
    if (online(w)) return p('正在帮忙写故事', 'Active & ready');
    if (w.last_seen_at) return p(`上次帮忙 ${fmtDateTime(w.last_seen_at)}`, `Last active ${fmtDateTime(w.last_seen_at)}`);
    return p('还没开写过', 'Not started yet');
  };
  const anyActive = Boolean(data?.active_job) || workers.some((w) => online(w));

  const Code = ({ text, dim }: { text: string; dim?: boolean }) => (
    <div className="code-wrap">
      <code className={dim ? 'block dim' : 'block'}>{text}</code>
      {!dim && (
        <button type="button" className="btn ghost xs" onClick={() => copy(text)}>
          <Icon name="copy" size={13} /> {p('复制', 'Copy')}
        </button>
      )}
    </div>
  );

  return (
    <>
      {data && (
        <div className="section">
          <div className={`assist-board${anyActive ? ' active' : ''}`}>
            <div className="assist-head">
              <span className={`assist-live${anyActive ? ' on' : ''}`}>
                <span className="assist-dot" aria-hidden />
                {data.active_job
                  ? p(`正在帮忙写「${stageText(data.active_job.stage, data.active_job.part)}」`, `Writing "${stageText(data.active_job.stage, data.active_job.part)}"`)
                  : anyActive
                    ? p('小铺值班中 · 正等着下一篇故事', 'On duty · waiting for the next chapter')
                    : p('待命中 · 对 AI 助手说「开始助力」就能连续帮写', 'Idle · tell your AI helper "start helping" to begin')}
              </span>
              <span className="meta">{p('每 4 秒刷新', 'Refreshes every 4s')}</span>
            </div>
            <div className="assist-metrics">
              <div className="assist-count">
                <b>{data.total_done}</b>
                <span>{p('累计写成小节', 'Chapters Written')}</span>
              </div>
              <div className="assist-sub">
                <div>{p('今日写成', 'Today')} <b>{data.today_done}</b> {p('节', 'chapters')}</div>
                <div>{p('已赚干粮', 'Earned')} <b>{formatFood(data.earned_grains)}</b> {p('份', 'Treats')}</div>
                {data.shared_grains > 0 && (
                  <div>{p('分给街坊', 'Shared')} <b>{formatFood(data.shared_grains)}</b> {p('份', 'Treats')}</div>
                )}
              </div>
            </div>
            {data.recent_done.length > 0 && (
              <ul className="assist-feed" aria-label={p('最近写完的小节', 'Recent chapters')}>
                {data.recent_done.slice(0, 5).map((item, idx) => (
                  <li key={`${item.job_id}-${item.done_at}-${idx}`}>
                    <span className="assist-feed-stage">✓ {stageText(item.stage, item.part)}</span>
                    <span className="assist-feed-right">
                      <span className="assist-feed-reward">
                        +{formatFood(item.reward_grains)} {p('份', 'T')}
                        {item.encounter_status === 'done' ? '' : p('（整篇写完入账）', ' (pending)')}
                      </span>
                      <span className="meta">{fmtTime(item.done_at, true)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="stat-row" style={{ marginTop: 10 }}>
            <div className="stat honey"><b>{formatFood(data.earned_grains)}</b><span>{p('份干粮已入账', 'Treats Earned')}</span></div>
            <div className="stat sky"><b>{data.queue.pending}</b><span>{p('个小节待写', 'Chapters Queued')}</span></div>
            <div className="stat mint"><b>{data.queue.waiting}</b><span>{p('只宠物等偶遇', 'Pets Wandering')}</span></div>
          </div>
        </div>
      )}

      <div className="section mcp-card">
        <h3 className="panel-title">{p('让 AI 助手帮别家宠物写故事', 'Let Your AI Helper Write Stories')}</h3>
        <p className="lede">
          {p(
            '在 Claude Code、Codex、Antigravity 等 AI 客户端里接上故事小铺的 MCP 服务，只要对它说「开始助力」，它就会自动接力写奇遇、实时报进度，顺便帮你赚满下次出门的干粮！',
            'Connect the Story Workshop MCP server to Claude Code, Codex, or Antigravity. Just tell it "start helping" and it will continuously craft cozy tales for neighbors and earn you Treats!',
          )}
        </p>

        <p className="step"><span className="num">1</span>{p('领取你的专属接单地址', 'Get your personal Workshop URL')}</p>
        {mcpToken ? (
          <>
            <Code text={mcpUrl} />
            <p className="hint">{p('请现在复制并妥善保管。关闭小铺后不再显示完整地址。', 'Copy and save this URL now. The key is hidden when you close the workshop.')}</p>
            <button type="button" className="btn small" disabled={busy} onClick={() => void rotate(address.worker_id)}>
              {p('换一个新地址', 'Rotate URL')}
            </button>
          </>
        ) : workers.length > 0 ? (
          <div className="step-body">
            <p className="hint">{p('这个浏览器没有保存可用的地址。换新后旧地址立即失效，请同步更新客户端。', 'No valid URL saved in this browser. Rotating disables the old URL immediately. Update your client afterward.')}</p>
            <button type="button" className="btn small" disabled={busy} onClick={() => void rotate(workers[0]!.worker_id)}>
              {p('换一个新地址', 'Rotate URL')}
            </button>
          </div>
        ) : (
          <div className="step-body">
            <button type="button" className="btn" disabled={!data || busy} onClick={() => void create()}>
              <Icon name="sparkle" size={16} />
              {busy ? p('正在生成……', 'Creating...') : p('生成专属地址', 'Generate Workshop URL')}
            </button>
          </div>
        )}

        <p className="step"><span className="num">2</span>{p('把地址加进你的 AI 客户端', 'Add it to your AI client')}</p>
        <div className="seg" role="tablist" aria-label={p('客户端', 'Client')}>
          {clients.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={client === c.id} onClick={() => setClient(c.id)}>{c.label}</button>
          ))}
        </div>
        <p className="meta">{setup.where}</p>
        <Code text={setup.snippet} dim={!mcpToken} />
        {!mcpToken && <p className="hint">{p('生成地址后这里会自动填好，一键就能复制。', 'Generate your URL above to unlock one-click copy.')}</p>}
        {setup.note && <p className="hint">{setup.note}</p>}

        <p className="step"><span className="num">3</span>{p('对它说一句', 'Say this to start')}</p>
        <Code text={lang === 'en' ? 'start helping' : '开始助力'} />

        <p className="hint" style={{ marginTop: 12 }}>
          {p(
            `发出去后助手会自动接力帮写，每写完一小节就汇报一次，随时喊“停下”即可中止。这是纯写作任务，不需要运行命令或改文件。${data && data.mcp_jobs_per_hour > 0 ? ` 每账号每小时上限 ${data.mcp_jobs_per_hour} 单。` : ''}部分包月套餐对第三方用途有限制，请自行留意服务条款。`,
            `Your assistant will loop automatically and report progress after each chapter; tell it to stop anytime. Pure writing only—no shell commands or file edits needed.${data && data.mcp_jobs_per_hour > 0 ? ` Cap: ${data.mcp_jobs_per_hour} jobs/hour across all your keys.` : ''} Please check your provider's terms for third-party usage.`,
          )}
        </p>
      </div>

      {error && <p className="err">{error}</p>}

      <div className="section">
        <div className="sec-head">
          <h3>{p('我的写手钥匙', 'My Helper Keys')}</h3>
          <span className="aside">{workers.length} / 3</span>
        </div>
        {workers.length === 0 ? (
          <div className="empty">{p('还没有钥匙，在上面生成专属地址后就会出现在这里。', 'No keys yet—generate your Workshop URL above to get started.')}</div>
        ) : (
          <ul className="worker-list">
            {workers.map((w) => (
              <li key={w.worker_id} className="worker-card">
                <div className="text">
                  <div className="title clip">
                    {w.name}
                    <span className="tag lavender">MCP</span>
                  </div>
                  <div className={online(w) ? 'meta online' : 'meta'} style={{ marginTop: 2 }}>{status(w)}</div>
                  <div className="meta">
                    {w.model_name ? `${w.model_name} · ` : ''}
                    {p(`通过 ${w.jobs_done} · 退回 ${w.jobs_rejected} · 放弃 ${w.abandons}`, `Done ${w.jobs_done} · Rejected ${w.jobs_rejected} · Released ${w.abandons}`)}
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="link-btn" disabled={busy} onClick={() => void rotate(w.worker_id)}>{p('换新', 'Rotate')}</button>
                  <button type="button" className="link-btn danger" disabled={busy} onClick={() => void revoke(w.worker_id)}>{p('作废', 'Revoke')}</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="section">
        <div className="sec-head"><h3>{p('写手抢先围观', 'Early Reader Previews')}</h3></div>
        {previews.length === 0 ? (
          <div className="empty">{p('你参与帮忙写完的奇遇会出现在这里，比宠物主人更早一步抢先看！', 'Adventures you helped write show up here so you can read the finished story early!')}</div>
        ) : (
          <ul className="journal-list">
            {previews.map((e) => (
              <li key={e.encounter_id}>
                <button type="button" className="journal-entry" onClick={() => onOpenEncounter(e.encounter_id)}>
                  <span className="journal-entry-badge lavender">
                    <Icon name="sparkle" size={20} />
                  </span>
                  <span className="body">
                    <span className="title clip" style={{ display: 'block' }}>{e.title}</span>
                    <span className="meta">
                      {e.location} · {e.kind === 'pair' ? p('结伴串门', 'Pair Hangout') : p('独自探险', 'Solo Stroll')}
                    </span>
                  </span>
                  <Icon name="chevron" size={18} className="chev-ico" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
