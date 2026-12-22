import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLEAR, PALETTE, type ArtKind, type Drawing } from '@pets/shared';
import { useI18n } from '../../i18n.tsx';
import { blank, readSprite, thumbnail, type Tool } from './editor.ts';
import { PixelCanvas } from './PixelCanvas.tsx';
import { RoomView, type RoomStageData } from '../RoomView.tsx';
import { ArtPanel } from './ArtPanel.tsx';
import './studio.css';

type Props = {
  uid: string;
  kind: ArtKind;
  fallback: string;
  value: Drawing | null;
  onChange: (d: Drawing) => void;
  existing?: boolean;
  room?: RoomStageData;
};
type Mode = 'draw' | 'ai' | 'drafts';
interface Draft extends Drawing {
  id: string;
  kind: ArtKind;
}
function readDrafts(key: string): Draft[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]');
  } catch {
    return [];
  }
}
export function StudioPicker(props: Props) {
  const { p } = useI18n();
  const [mode, open] = useState<Mode | null>(null);
  const previewSrc = useMemo(
    () => (props.value ? thumbnail(props.value.pixels) : props.fallback),
    [props.value, props.fallback],
  );
  return (
    <div className="field">
      <span className="label">{p('像素画室', 'Pixel Studio')} · 32 × 32</span>
      <div className="picker">
        <div className="preview-box">
          <img
            className="px"
            width="88"
            height="88"
            src={previewSrc}
            alt={p('当前形象', 'Current sprite')}
          />
        </div>
        <div className="controls">
          <button type="button" className="btn mint small" onClick={() => open('draw')}>
            {props.existing || props.value ? p('重画形象', 'Edit pixels') : p('自己画', 'Draw')}
          </button>
          <button type="button" className="btn ghost small" onClick={() => open('ai')}>
            ✦ {p('AI 帮我画', 'AI Studio')}
          </button>
          <button type="button" className="ps-link" onClick={() => open('drafts')}>
            {p('本机草稿', 'Local drafts')}
          </button>
        </div>
      </div>
      {mode && createPortal(<Studio {...props} initial={mode} close={() => open(null)} />, document.body)}
    </div>
  );
}
function Studio({
  uid,
  kind,
  fallback,
  value,
  onChange,
  existing,
  room,
  initial,
  close,
}: Props & { initial: Mode; close: () => void }) {
  const { p } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const key = 'bellbrook:art:' + uid;
  const [mode, tab] = useState<Mode>(initial);
  const [art, set] = useState<Drawing>(value ?? blank);
  const [past, undoStack] = useState<Drawing[]>([]);
  const [future, redoStack] = useState<Drawing[]>([]);
  const [grid, gridOn] = useState(true);
  const [mirror, sym] = useState(false);
  const [tool, select] = useState<Tool>('pen');
  const [color, ink] = useState(0);
  const [size, brush] = useState(1);
  const [drafts, list] = useState(() => readDrafts(key));
  const [message, tell] = useState('');
  const id = useRef('');
  const changed = useRef(false);
  // 打开画室时的画面。没有改动就不算重画，避免误存。
  const original = useRef<number[] | null>(value?.pixels ?? null);
  const [preview, show] = useState(false);
  const tools: Record<Tool, string> = {
    pen: p('画笔', 'Pen'),
    erase: p('橡皮', 'Erase'),
    fill: p('填充', 'Fill'),
    pick: p('吸色', 'Pick'),
    move: p('移动', 'Move'),
  };
  const isBlank = art.pixels.every((c) => c === CLEAR);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const stop = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', stop, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let mounted = true;
    if (existing && !value)
      readSprite(fallback)
        .then((pixels) => {
          if (!mounted) return;
          original.current = pixels;
          if (!changed.current) set({ pixels, source: room?.pet?.art_source ?? 'default' });
        })
        .catch(() => {
          if (mounted) tell(p('原形象读取失败，仍可重新绘制', 'Cannot read old sprite. You can still redraw.'));
        });
    return () => {
      mounted = false;
      el.close();
      window.removeEventListener('keydown', stop, true);
      document.body.style.overflow = prev;
    };
  }, []);
  function persist(next: Draft[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      list(next);
      return true;
    } catch {
      tell(p('本机空间不足，未能保存草稿', 'Could not save draft locally'));
      return false;
    }
  }
  function save(d: Drawing, copy = false) {
    if (!id.current || copy) id.current = Date.now().toString();
    const next = [{ ...d, id: id.current, kind }, ...readDrafts(key).filter((x) => x.id !== id.current)].slice(
      0,
      10,
    );
    if (persist(next)) tell(p('草稿已保存在本机', 'Draft saved locally'));
  }
  function apply(d: Drawing) {
    changed.current = true;
    set(d);
    if (d.pixels.some((c) => c !== CLEAR)) save(d);
  }
  function commit(d: Drawing) {
    undoStack([...past.slice(-49), art]);
    redoStack([]);
    apply(d);
  }
  function edit(pixels: number[]) {
    if (pixels.every((c, i) => c === art.pixels[i])) return;
    commit({ pixels, source: art.source === 'ai' || art.source === 'mixed' ? 'mixed' : 'hand' });
  }
  function finish(d: Drawing) {
    onChange(d);
    close();
  }
  function done() {
    if (original.current?.every((c, i) => c === art.pixels[i])) close();
    else finish(art);
  }
  function pick(c: number) {
    ink(c);
    if (tool !== 'fill') select('pen');
  }
  const thumb = useMemo(() => thumbnail(art.pixels), [art.pixels]);
  const roomStage = useMemo(
    () => ({ pet: room?.pet ?? null, items: room?.items ?? [], outing: null }),
    [room?.pet, room?.items],
  );
  const roomPreview = useMemo(() => ({ kind, src: thumb }), [kind, thumb]);
  const matchingDrafts = useMemo(
    () => drafts.filter((d) => d.kind === kind).map((d) => ({ draft: d, src: thumbnail(d.pixels) })),
    [drafts, kind],
  );
  return (
    <dialog
      aria-label={p('像素画室', 'Pixel studio')}
      className="ps"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (mode !== 'draw' || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
        e.preventDefault();
        dialog.current?.querySelector<HTMLButtonElement>(e.shiftKey ? '[data-redo]' : '[data-undo]')?.click();
      }}
    >
      <div className="ps-page">
        <header className="ps-row">
          <button type="button" onClick={close}>‹ {p('返回', 'Back')}</button>
          <strong>{kind === 'pet' ? p('画伙伴', 'Pet studio') : p('画礼物', 'Gift studio')}</strong>
          <button type="button" className="btn mint small" disabled={isBlank || mode !== 'draw'} onClick={done}>
            {p('完成', 'Done')} ✓
          </button>
        </header>
        <nav>
          {(['draw', 'ai', 'drafts'] as const).map((m, i) => (
            <button type="button" key={m} aria-pressed={m === mode} onClick={() => tab(m)}>
              {[p('手绘', 'Draw'), p('✦ AI 生成', '✦ AI Studio'), p('草稿', 'Drafts')][i]}
            </button>
          ))}
        </nav>
        {mode === 'draw' && (
          <>
            <div className="ps-row ps-tools">
              <button
                type="button"
                data-undo
                disabled={!past.length}
                onClick={() => {
                  apply(past.at(-1)!);
                  undoStack(past.slice(0, -1));
                  redoStack([...future, art]);
                }}
              >
                ↶ {p('撤销', 'Undo')}
              </button>
              <button
                type="button"
                data-redo
                disabled={!future.length}
                onClick={() => {
                  apply(future.at(-1)!);
                  undoStack([...past, art]);
                  redoStack(future.slice(0, -1));
                }}
              >
                ↷ {p('重做', 'Redo')}
              </button>
              <button type="button" aria-pressed={grid} onClick={() => gridOn(!grid)}>
                {p('网格', 'Grid')}
              </button>
              <button type="button" aria-pressed={mirror} onClick={() => sym(!mirror)}>
                {p('对称', 'Mirror')}
              </button>
              <button type="button" aria-pressed={preview} onClick={() => show(!preview)}>
                {p('预览', 'Room')}
              </button>
            </div>
            {preview ? (
              <div className="ps-room">
                <RoomView
                  compact
                  readOnly
                  room={roomStage}
                  preview={roomPreview}
                  onOpenItem={() => {}}
                />
                <button type="button" onClick={() => show(false)}>{p('回到画布', 'Back to canvas')}</button>
              </div>
            ) : (
              <PixelCanvas pixels={art.pixels} commit={edit} {...{ tool, color, size, mirror, grid, pick }} />
            )}
            <div className="ps-row ps-tools">
              {(Object.keys(tools) as Tool[]).map((t) => (
                <button type="button" key={t} aria-pressed={tool === t} onClick={() => select(t)}>
                  {tools[t]}
                </button>
              ))}
            </div>
            <div className="ps-bottom">
              <div className="ps-palette">
                {PALETTE.map((c, i) => (
                  <button
                    type="button"
                    key={c}
                    title={c}
                    aria-label={c}
                    aria-pressed={color === i}
                    style={{ background: c }}
                    onClick={() => pick(i)}
                  />
                ))}
              </div>
              <aside>
                <img src={thumb} width={48} height={48} className="px" alt={p('缩略图', 'Preview')} />
                <div className="ps-row">
                  {[1, 2, 3].map((n) => (
                    <button type="button" key={n} aria-pressed={size === n} onClick={() => brush(n)}>
                      {n}
                    </button>
                  ))}
                </div>
                <small>32 × 32</small>
              </aside>
            </div>
            <div className="ps-row">
              <button
                type="button"
                disabled={isBlank}
                onClick={() => {
                  if (confirm(p('清空画布？', 'Clear the canvas?'))) commit(blank());
                }}
              >
                {p('清空', 'Clear')}
              </button>
              <small aria-live="polite">{message}</small>
              <button type="button" disabled={isBlank} onClick={() => save(art, true)}>
                {p('另存草稿', 'Save copy')}
              </button>
            </div>
          </>
        )}
        {mode === 'ai' && (
          <ArtPanel
            kind={kind}
            onUse={(pixels, done) => {
              const d: Drawing = { source: 'ai', pixels };
              if (done) {
                finish(d);
                return;
              }
              id.current = '';
              commit(d);
              show(false);
              tab('draw');
            }}
          />
        )}
        {mode === 'drafts' && (
          <section>
            <p>
              {p(
                '本机最多保存 10 张草稿，超出后替换最早的一张。这里只显示同类草稿。',
                'Up to 10 local drafts. Oldest replaced first. Only matching drafts shown.',
              )}
            </p>
            {matchingDrafts.length === 0 && (
              <p>{p('还没有草稿，画几笔试试吧。', 'No drafts yet. Try drawing!')}</p>
            )}
            {matchingDrafts.map(({ draft: d, src }) => (
                <div className="ps-row ps-draft" key={d.id}>
                  <img className="px" width={64} src={src} alt="" />
                  <button
                    type="button"
                    onClick={() => {
                      id.current = d.id;
                      // Each draft owns its own undo history.
                      undoStack([]);
                      redoStack([]);
                      changed.current = true;
                      set({ source: d.source, pixels: d.pixels });
                      show(false);
                      tab('draw');
                    }}
                  >
                    {p('继续画', 'Resume')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(p('删除这张草稿？', 'Delete draft?'))) {
                        persist(readDrafts(key).filter((x) => x.id !== d.id));
                        if (id.current === d.id) id.current = '';
                      }
                    }}
                  >
                    {p('删除', 'Delete')}
                  </button>
                </div>
              ))}
          </section>
        )}
      </div>
    </dialog>
  );
}
