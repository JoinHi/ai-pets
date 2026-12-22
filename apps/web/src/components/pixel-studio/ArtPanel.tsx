import { useEffect, useMemo, useState } from 'react';
import { ART_COST, formatFood, type StudioState, type ArtKind } from '@pets/shared';
import { api } from '../../api.ts';
import { useI18n } from '../../i18n.tsx';
import { thumbnail } from './editor.ts';

export function ArtPanel({ kind, onUse }: { kind: ArtKind; onUse: (a: number[], finish: boolean) => void }) {
  const { p } = useI18n();
  const [state, set] = useState<StudioState>();
  const [prompt, write] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [revision, refresh] = useState(0);
  const [offset, rotate] = useState(0);
  const [selected, select] = useState('');
  const [choice, choose] = useState(0);
  const pet = kind === 'pet';
  const ideas = pet
    ? [
        p('戴绿色雨帽的小鸭子', 'A duck in a leafy rain hat'),
        p('一只长了脚的布丁', 'A walking pudding'),
        p('围红围巾的白猫', 'White cat in a red scarf'),
        p('抱着胡萝卜睡觉的兔子', 'Sleepy bunny hugging a carrot'),
        p('长蘑菇的小幽灵', 'Ghost with a mushroom hat'),
      ]
    : [
        p('装着星星的玻璃瓶', 'A jar of stars'),
        p('缝着补丁的小熊', 'A patched teddy bear'),
        p('会唱歌的茶壶', 'A singing teapot'),
        p('小鸭子雨伞', 'Duck umbrella'),
        p('一把巧克力钥匙', 'A chocolate key'),
      ];
  useEffect(() => {
    let closed = false,
      failed = false,
      timer: number;
    async function load() {
      try {
        const data = await api.get<StudioState>('/api/studio');
        if (closed) return;
        if (failed) fail('');
        failed = false;
        set(data);
        if (data.jobs.some((j) => j.status === 'pending' || j.status === 'locked'))
          timer = window.setTimeout(load, 3500);
      } catch (e) {
        if (closed) return;
        // 网络抖动时继续重试，恢复后自动清掉报错。
        failed = true;
        fail((e as Error).message);
        timer = window.setTimeout(load, 5000);
      }
    }
    void load();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [revision]);
  const active = state?.jobs.find((j) => j.status === 'pending' || j.status === 'locked');
  const jobs = state?.jobs.filter((j) => j.kind === kind) ?? [];
  const job = jobs.find((j) => j.id === selected) ?? jobs[0];
  const resultThumbs = useMemo(() => job?.results.map(thumbnail) ?? [], [job]);
  const cost = pet && state?.free ? 0 : ART_COST;
  async function submit(cancel = false) {
    wait(true);
    fail('');
    try {
      if (cancel && active) await api.del('/api/studio/' + active.id);
      else {
        const { id } = await api.post<{ id: string }>('/api/studio', { kind, prompt, cost });
        select(id);
        choose(0);
      }
      set(undefined);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
      refresh((x) => x + 1);
    }
  }
  return (
    <div className="ps-ai">
      <h3>
        {pet ? p('想画一只怎样的伙伴？', 'Describe your pet') : p('想送出一件怎样的礼物？', 'Describe your gift')}
      </h3>
      <textarea
        maxLength={200}
        rows={3}
        placeholder={ideas[0]}
        value={prompt}
        onChange={(e) => write(e.target.value)}
      />
      <div className="ps-row">
        <small>{prompt.length}/200</small>
        <button type="button" onClick={() => rotate(offset + 2)}>{p('换一批灵感', 'More ideas')} ↻</button>
      </div>
      <div className="ps-row">
        {[0, 1, 2].map((n) => {
          const text = ideas[(offset + n) % ideas.length];
          return (
            <button type="button" key={text} onClick={() => write(text)}>
              {text}
            </button>
          );
        })}
      </div>
      <p>
        {p(
          '描述会交给其他玩家的 AI 助力端，请勿填写隐私。每次生成两张，保留 7 天。',
          'Another player’s AI helper receives this text. Avoid personal details. Two options, kept for 7 days.',
        )}
      </p>
      {active ? (
        <div className="ps-note">
          <strong>
            {active.kind === 'pet' ? p('宠物', 'Pet') : p('礼物', 'Gift')} ·{' '}
            {active.status === 'pending' ? p('等待画师接单', 'Queued') : p('正在绘制', 'Drawing')}
          </strong>
          <p>
            {p(
              '可以离开画室或先手绘。画好后信箱会通知你，30 分钟超时退回费用。',
              'Draw or leave while waiting. Check your mailbox later. Refunded after 30 minutes.',
            )}
          </p>
          {active.status === 'pending' && (
            <button type="button" disabled={busy} onClick={() => submit(true)}>
              {p('取消并退回费用', 'Cancel & refund')}
            </button>
          )}
        </div>
      ) : (
        <button type="button" className="btn mint" disabled={busy || !state?.left || !prompt.trim()} onClick={() => submit()}>
          ✦ {p('生成两张', 'Generate pair')} ·{' '}
          {!state ? '…' : cost ? formatFood(cost) + p(' 份干粮', ' treats') : p('首次免费', 'First pair free')}{' '}
          {state && p(' · 今日剩 ' + state.left + ' 次', ' · ' + state.left + ' left today')}
        </button>
      )}
      {error && (
        <div className="err">
          {error}{' '}
          <button
            type="button"
            onClick={() => {
              fail('');
              refresh((x) => x + 1);
            }}
          >
            {p('刷新', 'Retry')}
          </button>
        </div>
      )}
      {job && (
        <>
          <select
            value={job.id}
            aria-label={p('画稿记录', 'History')}
            onChange={(e) => {
              select(e.target.value);
              choose(0);
            }}
          >
            {jobs.map((j, i) => (
              <option key={j.id} value={j.id}>
                #{jobs.length - i} · {j.prompt.slice(0, 30)}
              </option>
            ))}
          </select>
          {job.status === 'failed' && <p>{p('未能完成，已退回费用。', 'Failed, charge refunded.')}</p>}
          {job.status === 'cancelled' && <p>{p('已取消', 'Cancelled')}</p>}
          {job.results.length > 0 && (
            <>
              <div className="ps-options">
                {resultThumbs.map((src, i) => (
                  <button type="button" key={i} aria-pressed={choice === i} onClick={() => choose(i)}>
                    <img className="px" src={src} alt={i ? 'B' : 'A'} />
                  </button>
                ))}
              </div>
              <div className="ps-row">
                <button type="button" onClick={() => write(job.prompt)}>{p('修改描述', 'Edit prompt')}</button>
                <button type="button" onClick={() => onUse(job.results[choice], false)}>{p('接着画', 'Edit pixels')}</button>
                <button type="button" className="btn mint" onClick={() => onUse(job.results[choice], true)}>
                  {p('使用这张', 'Use this')}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
