import { useEffect, useState } from 'react';
import { api, type EncounterBrief } from '../api.ts';
import { Icon } from './Icon.tsx';

const day = (ms: number) => new Date(ms).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });

export function DiaryPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const [list, setList] = useState<EncounterBrief[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ mine: EncounterBrief[] }>('/api/encounters').then((r) => setList(r.mine), (e) => setError(e.message));
  }, []);

  return (
    <div className="section">
      <div className="sec-head">
        <h3>奇遇日记簿</h3>
        {list && list.length > 0 && <span className="aside">共 {list.length} 篇</span>}
      </div>
      {error && <p className="err">{error}</p>}
      {list === null && !error && <p className="hint">正在翻开手账本……</p>}
      {list?.length === 0 && (
        <div className="empty">手账本还是空白的。送宠物出门串门，它回家后会把旅途经历一页页写在这里！</div>
      )}
      <ul className="journal-list">
        {list?.map((e) => (
          <li key={e.encounter_id}>
            <button type="button" className="journal-entry" onClick={() => onOpen(e.encounter_id)}>
              <span className={e.kind === 'solo' ? 'journal-entry-badge solo' : 'journal-entry-badge'}>
                <Icon name={e.kind === 'solo' ? 'compass' : 'book'} size={21} />
              </span>
              <span className="body">
                <span className="title" style={{ display: 'block' }}>
                  {e.title}
                  {!e.rated && <span className="tag coral">新篇</span>}
                </span>
                <span className="excerpt clip">{e.hook}</span>
                <span className="meta">
                  {day(e.finished_at)} · {e.location} · {e.kind === 'pair' ? '结伴奇遇' : '独自探险'}
                </span>
              </span>
              <Icon name="chevron" size={18} className="chev-ico" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
