// 星际算力站：持续助力实时看板 + AI 编程助手 MCP 持续助力（三步引导）+ 令牌管理 + 进阶 CLI Worker + 抢先围观。

import { useEffect, useState } from 'react';
import { formatFood } from '@pets/shared';
import { api, type EncounterBrief } from '../api.ts';
import { Icon } from './Icon.tsx';

interface WorkerInfo {
  worker_id: string;
  name: string;
  kind: string;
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

const STAGE_LABEL: Record<string, string> = {
  outline: '奇遇大纲',
  scene: '分幕剧本',
  secret: '八卦变异',
  diary: '宠物日记',
  lore: '物品传说',
  review: '审稿',
  memory: '记忆整理',
};

function stageText(stage: string, part: string) {
  const base = STAGE_LABEL[stage] ?? stage;
  if (!part) return base;
  if (stage === 'scene') return `${base}·第${part}幕`;
  if (stage === 'diary') return `${base}·${part === 'pet_a' ? 'A视角' : 'B视角'}`;
  return `${base}（${part}）`;
}

type Kind = 'mcp' | 'cli';
type ClientId = 'claude' | 'codex' | 'antigravity' | 'other';

const CLIENTS: { id: ClientId; label: string }[] = [
  { id: 'claude', label: 'Claude Code' },
  { id: 'codex', label: 'Codex' },
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'other', label: '其他' },
];

function mcpSetup(client: ClientId, url: string): { where: string; snippet: string; note?: string } {
  switch (client) {
    case 'claude':
      return { where: '在终端里运行：', snippet: `claude mcp add --transport http bagua ${url}` };
    case 'codex':
      return {
        where: '加到 ~/.codex/config.toml：',
        snippet: `[mcp_servers.bagua]\nurl = "${url}"`,
        note: '如果你的 Codex 版本还不支持 url 写法，改用 command = "npx" 和 args = ["-y", "mcp-remote", "上面的地址"]。',
      };
    case 'antigravity':
      return {
        where: '在 Agent 面板的 MCP 设置里打开 mcp_config.json，加入：',
        snippet: JSON.stringify({ mcpServers: { bagua: { serverUrl: url } } }, null, 2),
      };
    default:
      return { where: '在客户端里添加一个 Streamable HTTP 类型的 MCP 服务，地址填：', snippet: url };
  }
}

interface WorkersResponse {
  workers: WorkerInfo[];
  earned_grains: number;
  total_done: number;
  today_done: number;
  active_job: ActiveJobInfo | null;
  recent_done: RecentDoneInfo[];
  queue: { waiting: number; pending: number };
  mcp_jobs_per_hour: number;
}

export function ContributePanel({ onOpenEncounter, notify }: { onOpenEncounter: (id: string) => void; notify: (m: string) => void }) {
  const [data, setData] = useState<WorkersResponse | null>(null);
  const [previews, setPreviews] = useState<EncounterBrief[]>([]);
  const [client, setClient] = useState<ClientId>('claude');
  const [fresh, setFresh] = useState<{ token: string; kind: Kind; worker_id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const [w, e] = await Promise.all([
      api.get<WorkersResponse>('/api/workers'),
      api.get<{ previews: EncounterBrief[] }>('/api/encounters'),
    ]);
    setData(w);
    setPreviews(e.previews);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
    const timer = setInterval(() => {
      load().catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, []);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); await load(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  const create = (kind: Kind) => run(async () => {
    const r = await api.post<{ token: string; worker_id: string }>('/api/workers', { name: kind === 'mcp' ? 'AI 助手' : '我的电脑', kind });
    setFresh({ token: r.token, kind, worker_id: r.worker_id });
  });
  const rotate = (id: string) => run(async () => {
    const r = await api.post<{ token: string; kind: Kind; worker_id: string }>(`/api/workers/${id}/rotate`);
    setFresh(r);
    notify('换好了，旧地址已经失效');
  });
  const revoke = (id: string) => run(async () => {
    await api.del(`/api/workers/${id}`);
    if (fresh?.worker_id === id) setFresh(null);
    notify('令牌已作废');
  });

  const server = window.location.origin.replace(':5173', ':8787');
  const workers = data?.workers ?? [];
  const mcpWorkers = workers.filter((w) => w.kind === 'mcp');
  const cliWorkers = workers.filter((w) => w.kind === 'cli');
  const full = workers.length >= 3;
  const mcpToken = fresh?.kind === 'mcp' ? fresh.token : null;
  const cliToken = fresh?.kind === 'cli' ? fresh.token : null;
  const mcpUrl = mcpToken ? `${server}/mcp/${mcpToken}` : `${server}/mcp/<你的接单令牌>`;
  const setup = mcpSetup(client, mcpUrl);
  const cmd = (rest: string) => `node apps/worker/src/main.ts --server ${server} \\\n  --token ${cliToken} \\\n  ${rest}`;
  const copy = (text: string, msg = '已复制') => { void navigator.clipboard.writeText(text); notify(msg); };
  const online = (w: WorkerInfo) => Boolean(w.active_stage) || (w.last_seen_at !== null && Date.now() - w.last_seen_at < 120_000);
  const when = (ms: number) => new Date(ms).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const clock = (ms: number) => new Date(ms).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const status = (w: WorkerInfo) => {
    if (w.active_stage) return `持续助力中 · 正在写「${stageText(w.active_stage, w.active_part ?? '')}」`;
    if (online(w)) return '持续助力中';
    if (w.last_seen_at) return `上次助力 ${when(w.last_seen_at)}`;
    return w.kind === 'mcp' ? '还没助力过' : '还没连上过';
  };
  const anyActive = Boolean(data?.active_job) || workers.some((w) => online(w));

  const Code = ({ text, dim }: { text: string; dim?: boolean }) => (
    <div className="code-wrap">
      <code className={dim ? 'block dim' : 'block'}>{text}</code>
      {!dim && (
        <button type="button" className="btn ghost xs" onClick={() => copy(text)}>
          <Icon name="copy" size={13} /> 复制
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
                  ? `持续助力中 · 正在写「${stageText(data.active_job.stage, data.active_job.part)}」`
                  : anyActive
                    ? '持续助力中 · 正在等待下一单'
                    : '待命中 · 对 AI 助手输入「开始助力」即可持续接单'}
              </span>
              <span className="meta">每 4 秒自动刷新</span>
            </div>
            <div className="assist-metrics">
              <div className="assist-count">
                <b>{data.total_done}</b>
                <span>累计已完成任务</span>
              </div>
              <div className="assist-sub">
                <div>今日已完成 <b>{data.today_done}</b> 个任务</div>
                <div>已入账干粮 <b>{formatFood(data.earned_grains)}</b> 份</div>
              </div>
            </div>
            {data.recent_done.length > 0 && (
              <ul className="assist-feed" aria-label="最近完成的任务">
                {data.recent_done.slice(0, 5).map((item, idx) => (
                  <li key={`${item.job_id}-${item.done_at}-${idx}`}>
                    <span className="assist-feed-stage">✓ {stageText(item.stage, item.part)}</span>
                    <span className="assist-feed-right">
                      <span className="assist-feed-reward">
                        +{formatFood(item.reward_grains)} 份{item.encounter_status === 'done' ? '' : '（待整场结算）'}
                      </span>
                      <span className="meta">{clock(item.done_at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="stat-row" style={{ marginTop: 10 }}>
            <div className="stat honey"><b>{formatFood(data.earned_grains)}</b><span>份干粮已入账</span></div>
            <div className="stat sky"><b>{data.queue.pending}</b><span>道工序待写</span></div>
            <div className="stat mint"><b>{data.queue.waiting}</b><span>只宠物等偶遇</span></div>
          </div>
        </div>
      )}

      <div className="section mcp-card">
        <h3 className="panel-title">用 AI 助手持续助力写奇遇</h3>
        <p className="lede">
          在 Claude Code、Codex、Antigravity 等 AI 编程助手里接入八卦社 MCP 服务，只要对它输入<b>“开始助力”</b>，它就会自动持续接单写奇遇，每完成一个任务都会实时汇报累计完成数，直到队列写完或你喊停！
        </p>

        <p className="step"><span className="num">1</span>拿到你的专属接单地址</p>
        {mcpToken ? (
          <>
            <Code text={`${server}/mcp/${mcpToken}`} />
            <p className="hint">地址里带着你的令牌，只显示这一次。现在配置好，别发给别人。</p>
          </>
        ) : mcpWorkers.length > 0 ? (
          <div className="step-body">
            <p className="hint">你已经有接单地址了。忘了或者想换一个，就点下面生成新的（旧地址会立即失效）。</p>
            <button type="button" className="btn small" disabled={busy} onClick={() => void rotate(mcpWorkers[0]!.worker_id)}>换一个新地址</button>
          </div>
        ) : (
          <div className="step-body">
            <button type="button" className="btn" disabled={busy || full} onClick={() => void create('mcp')}>
              <Icon name="sparkle" size={16} />
              {busy ? '正在生成……' : '生成接单地址'}
            </button>
            {full && <p className="hint">令牌已经有 3 个了，先在下面作废一个。</p>}
          </div>
        )}

        <p className="step"><span className="num">2</span>把地址加到你的客户端</p>
        <div className="seg" role="tablist" aria-label="客户端">
          {CLIENTS.map((c) => (
            <button key={c.id} type="button" role="tab" aria-selected={client === c.id} onClick={() => setClient(c.id)}>{c.label}</button>
          ))}
        </div>
        <p className="meta">{setup.where}</p>
        <Code text={setup.snippet} dim={!mcpToken} />
        {!mcpToken && <p className="hint">生成地址后，这里会自动填好，可以直接一键复制。</p>}
        {setup.note && <p className="hint">{setup.note}</p>}

        <p className="step"><span className="num">3</span>对它输入</p>
        <Code text="开始助力" />

        <p className="hint" style={{ marginTop: 12 }}>
          输入后助手会自动循环接单，并在每完成一个任务时播报进度；随时对它说“停下”即可中止。建议在空文件夹里打开客户端，并保持“运行命令、改文件前先问我”的权限设置：助力是纯写作，无需运行任何命令。
          {data && data.mcp_jobs_per_hour > 0 ? ` 每小时上限 ${data.mcp_jobs_per_hour} 单。` : ''}
          部分包月套餐对第三方用途有限制，请先确认你的服务条款。
        </p>
      </div>

      {error && <p className="err">{error}</p>}

      <div className="section">
        <div className="sec-head">
          <h3>我的接单令牌</h3>
          <span className="aside">{workers.length} / 3</span>
        </div>
        {workers.length === 0 ? (
          <div className="empty">还没有令牌。在上面生成接单地址后会出现在这里。</div>
        ) : (
          <ul className="worker-list">
            {workers.map((w) => (
              <li key={w.worker_id} className="worker-card">
                <div className="text">
                  <div className="title clip">
                    {w.name}
                    <span className={w.kind === 'mcp' ? 'tag lavender' : 'tag sky'}>
                      {w.kind === 'mcp' ? 'MCP' : 'CLI Worker'}
                    </span>
                  </div>
                  <div className={online(w) ? 'meta online' : 'meta'} style={{ marginTop: 2 }}>{status(w)}</div>
                  <div className="meta">
                    {w.model_name ? `${w.model_name} · ` : ''}通过 {w.jobs_done} · 退回 {w.jobs_rejected} · 放弃 {w.abandons}
                  </div>
                </div>
                <div className="row-actions">
                  <button type="button" className="link-btn" disabled={busy} onClick={() => void rotate(w.worker_id)}>换新令牌</button>
                  <button type="button" className="link-btn danger" disabled={busy} onClick={() => void revoke(w.worker_id)}>作废</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <details className="section advanced" open={Boolean(cliToken) || undefined}>
        <summary>进阶：挂一个常驻 CLI Worker</summary>
        <p className="hint" style={{ marginTop: 8 }}>
          接本地模型（Ollama、LM Studio）或按量计费 API，在后台自动一直接单，适合有闲置显卡的星主。
        </p>
        {cliToken ? (
          <>
            <p className="hint" style={{ color: 'var(--coral-deep)', fontWeight: 700, marginTop: 10 }}>令牌只显示这一次，请现在复制。</p>
            <p className="step">接本地 Ollama</p>
            <Code text={cmd('--base-url http://localhost:11434/v1 --model qwen2.5:14b')} />
            <p className="step">接任意兼容 OpenAI 格式的接口</p>
            <Code text={cmd('--base-url https://openrouter.ai/api/v1 --api-key <你的key> --model <模型名>')} />
            <p className="step">不接模型，只跑通流程</p>
            <Code text={cmd('--mock')} />
            <div className="actions">
              <button type="button" className="btn ghost small" onClick={() => copy(cliToken, '已复制令牌')}>
                <Icon name="copy" size={14} /> 只复制令牌
              </button>
            </div>
          </>
        ) : (
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button type="button" className="btn ghost" disabled={busy || full} onClick={() => void create('cli')}>生成 Worker 令牌</button>
            {cliWorkers.length > 0 && <span className="meta">已有 {cliWorkers.length} 个，忘了令牌可以在上面换新。</span>}
          </div>
        )}
      </details>

      <div className="section">
        <div className="sec-head"><h3>写手抢先围观</h3></div>
        {previews.length === 0 ? (
          <div className="empty">你参与写作的奇遇完成后会出现在这里，可以抢先读到完整故事！</div>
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
                    <span className="meta">{e.location} · {e.kind === 'pair' ? '结伴奇遇' : '独自探险'}</span>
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
