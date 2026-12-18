// 像素小剧场：微缩画框舞台 + 气泡对白 + 播放进度条（双语适配）。

import { useEffect, useMemo, useState } from 'react';
import type { PlaybackStep } from '@pets/shared';
import { useI18n } from '../i18n.tsx';
import { Icon } from './Icon.tsx';

const BACKGROUNDS: Record<string, string> = {
  rain: 'linear-gradient(#5c789c, #8daec9 68%, #6e7b8a 68%)',
  night: 'linear-gradient(#2c3566, #535f99 68%, #5e506b 68%)',
  market: 'linear-gradient(#9fd4f2, #e5f5ff 65%, #e2a46f 65%)',
  indoor: 'linear-gradient(#f7e6cb, #edd3ae 65%, #c99768 65%)',
  day: 'linear-gradient(#8ed0fa, #d4f1ff 65%, #97d59b 65%)',
  dusk: 'linear-gradient(#8a84c9, #f2aa9f 65%, #8f7276 65%)',
};

const EMOTE_ZH: Record<string, string> = {
  happy: '♪', shock: '！', angry: '怒', smug: '哼', sad: '…', love: '♥', sweat: '汗', sleep: 'zZ', question: '？',
};
const EMOTE_EN: Record<string, string> = {
  happy: '♪', shock: '!', angry: '💢', smug: '😏', sad: '…', love: '♥', sweat: '💦', sleep: 'zZ', question: '?',
};

interface ActorState { x: number; visible: boolean; say: string | null; emote: string | null }

const W = 320;
const H = 140;
const S = 32;

export function Playback({ steps, duration, icons, background }: {
  steps: PlaybackStep[]; duration: number; icons: Record<string, string>; background: string;
}) {
  const { lang, p } = useI18n();
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [run, setRun] = useState(0);
  const scale = window.innerWidth <= 820 ? Math.min(1.5, Math.max(0.86, (window.innerWidth - 64) / W)) : 1.95;

  useEffect(() => {
    if (!playing) return;
    const started = performance.now() - t * 1000;
    let raf = 0;
    const tick = (now: number) => {
      const next = (now - started) / 1000;
      if (next >= duration + 1) { setT(duration + 1); setPlaying(false); return; }
      setT(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, run]);

  const { actors, swaps } = useMemo(() => {
    const actors: Record<string, ActorState> = {};
    const get = (id: string) => (actors[id] ??= { x: id === 'pet_a' ? 0.25 : 0.7, visible: false, say: null, emote: null });
    const swaps: { a: string; b: string; at: number }[] = [];
    for (const s of steps) {
      if (s.t > t) break;
      const a = get(s.actor);
      const age = t - s.t;
      switch (s.do) {
        case 'enter': a.visible = true; a.x = s.from === 'right' ? 0.7 : 0.25; break;
        case 'exit': a.visible = false; break;
        case 'move': a.visible = true; a.x = s.to_x ?? a.x; break;
        case 'say': a.visible = true; a.say = age < 3 ? s.text ?? null : null; break;
        case 'emote': a.visible = true; a.emote = age < 2 ? s.emote ?? null : null; break;
        case 'give': case 'swap_with': if (s.target) swaps.push({ a: s.actor, b: s.target, at: s.t }); break;
      }
    }
    return { actors, swaps };
  }, [steps, t]);

  const emoteMap = lang === 'en' ? EMOTE_EN : EMOTE_ZH;
  const people = Object.entries(actors).filter(([id]) => id === 'pet_a' || id === 'pet_b' || id === 'npc');
  const left = actors.pet_a?.x ?? 0.25;
  const right = (actors.pet_b ?? actors.npc)?.x ?? 0.7;
  const pct = duration > 0 ? Math.min(100, Math.round((Math.min(t, duration) / duration) * 100)) : 100;

  return (
    <div className="stage-wrap">
      <div className="stage-bezel">
        <div className="stage" style={{ width: W * scale, height: H * scale, background: BACKGROUNDS[background] ?? BACKGROUNDS.night }}>
          {people.map(([id, a]) => (
            <div key={id} className="actor" style={{ left: a.x * (W - S) * scale, top: (H - S - 18) * scale, opacity: a.visible ? 1 : 0, width: S * scale }}>
              {a.say && <div className="bubble">{a.say}</div>}
              {!a.say && a.emote && <div className="emote">{emoteMap[a.emote] ?? a.emote}</div>}
              <img
                src={icons[id]}
                width={S * scale}
                height={S * scale}
                className="px"
                alt=""
                style={{ transform: id === 'pet_a' ? undefined : 'scaleX(-1)' }}
              />
            </div>
          ))}
          {swaps.map((sw) => {
            if (t - sw.at > 3.5) return null;
            const k = Math.min(1, (t - sw.at) / 1.5);
            const lx = left * (W - S) * scale;
            const rx = right * (W - S) * scale;
            const y = (H - S - 52) * scale - Math.sin(k * Math.PI) * 20 * scale;
            return (
              <span key={`${sw.a}-${sw.at}`}>
                <img className="px floating-item" src={icons[sw.a]} width={24 * scale} height={24 * scale} alt="" style={{ left: lx + (rx - lx) * k, top: y }} />
                <img className="px floating-item" src={icons[sw.b]} width={24 * scale} height={24 * scale} alt="" style={{ left: rx + (lx - rx) * k, top: y }} />
              </span>
            );
          })}
        </div>
      </div>

      <div className="stage-controls">
        <span className="meta" style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
          {Math.min(duration, Math.floor(t))}s / {duration}s
        </span>
        <div className="stage-bar" aria-hidden>
          <div style={{ width: `${pct}%` }} />
        </div>
        <button
          type="button"
          className="btn ghost small"
          onClick={() => { setT(0); setPlaying(true); setRun((r) => r + 1); }}
        >
          <Icon name="replay" size={14} /> {playing ? p('重播', 'Restart') : p('再看一遍', 'Replay')}
        </button>
      </div>
    </div>
  );
}
