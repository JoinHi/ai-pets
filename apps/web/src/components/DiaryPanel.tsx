import { useEffect, useState } from 'react';
import { api, type EncounterBrief } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { Icon } from './Icon.tsx';

export function DiaryPanel({ onOpen }: { onOpen: (id: string) => void }) {
  const { p, fmtDate } = useI18n();
  const [list, setList] = useState<EncounterBrief[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ mine: EncounterBrief[] }>('/api/encounters').then((r) => setList(r.mine), (e) => setError(e.message));
  }, []);

  const tripBadge = (e: EncounterBrief) => {
    if (e.kind === 'solo') {
      return e.npc_name
        ? p(`街坊奇遇 · ${e.npc_name}`, `Local · ${e.npc_name}`)
        : p('街坊奇遇', 'Local Encounter');
    }
    if (e.partner_name) {
      return e.is_reunion
        ? p(`再会 · ${e.partner_name}`, `Reunion · ${e.partner_name}`)
        : p(`初见 · ${e.partner_name}`, `First Met · ${e.partner_name}`);
    }
    return p('结伴串门', 'Pair Hangout');
  };

  return (
    <div className="section">
      <div className="sec-head">
        <h3>{p('奇遇日记簿', 'Adventure Diaries')}</h3>
        {list && list.length > 0 && <span className="aside">{p(`共 ${list.length} 篇`, `${list.length} entries`)}</span>}
      </div>
      {error && <p className="err">{error}</p>}
      {list === null && !error && <p className="hint">{p('正在翻开手账本……', 'Flipping open your journal...')}</p>}
      {list?.length === 0 && (
        <div className="empty">
          {p('手账本还是空白的。送小家伙出门串门，它回家后会把旅途里的趣事一页页写在这里！', 'Your journal is blank! Send your pet out for a stroll and they will fill these pages on their return.')}
        </div>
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
                  {!e.rated && <span className="tag coral">{p('新篇', 'New')}</span>}
                  {e.guest_mode && <span className="tag mint">{p('请客兜风', 'Guest Stroll')}</span>}
                  {!e.guest_mode && e.outing_relation === 'friend_invite' && <span className="tag">{p('好友约伴', 'Friend Hangout')}</span>}
                  {e.has_previous_episode && <span className="tag sky">{p('续篇', 'Sequel')}</span>}
                  {e.bilingual_mode && <span className="tag lavender">{p('双语奇遇', 'Bilingual')}</span>}
                </span>
                <span className="excerpt clip">{e.hook}</span>
                <span className="meta">
                  {fmtDate(e.finished_at)} · {e.location} · {tripBadge(e)}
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
