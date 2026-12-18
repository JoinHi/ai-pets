// 选图 → 本地生成 32×32 像素摆件预览 + 压缩详情图。上传在表单提交时才发生。

import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
import { useI18n } from '../i18n.tsx';
import { compressDetail, loadImage, pixelate, spriteToBlob } from '../pixel.ts';
import { Icon } from './Icon.tsx';

export interface PickedImage {
  pixel: HTMLCanvasElement;
  detail: Blob;
}

export async function uploadPicked(p: PickedImage | null, fallbackDataUrl: string): Promise<{ pixel_icon_url: string; detail_image_url?: string }> {
  if (!p) {
    const blob = await (await fetch(fallbackDataUrl)).blob();
    return { pixel_icon_url: (await api.upload(blob, 'pixel')).url };
  }
  const [pixel, detail] = await Promise.all([
    api.upload(await spriteToBlob(p.pixel), 'pixel'),
    api.upload(p.detail, 'detail'),
  ]);
  return { pixel_icon_url: pixel.url, detail_image_url: detail.url };
}

export function ImagePicker({ onChange, fallback }: { onChange: (p: PickedImage | null) => void; fallback: string }) {
  const { p } = useI18n();
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const detailRef = useRef<Blob | null>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);

  async function choose(file: File | undefined) {
    setError(null);
    if (!file) return;
    try {
      const image = await loadImage(file);
      detailRef.current = await compressDetail(image);
      setImg(image);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    if (!img || !detailRef.current) { onChange(null); return; }
    const sprite = pixelate(img, { removeBackground: removeBg, zoom });
    const out = previewRef.current;
    if (out) {
      const ctx = out.getContext('2d')!;
      ctx.clearRect(0, 0, out.width, out.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite, 0, 0, out.width, out.height);
    }
    onChange({ pixel: sprite, detail: detailRef.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img, removeBg, zoom]);

  return (
    <div className="field">
      <span className="label">{p('专属形象图', 'Custom Picture')}<span className="opt">{p('可选', 'optional')}</span></span>
      <div className="picker">
        <div className="preview-box">
          {img
            ? <canvas ref={previewRef} width={96} height={96} className="px" />
            : <img src={fallback} width={96} height={96} className="px" alt={p('默认形象', 'Default sprite')} />}
        </div>
        <div className="controls">
          <span className="meta">
            {img
              ? p('这是它在小木屋里的 32×32 像素样子，原图压缩后会作为高清卡片展示。', 'Here is its 32×32 pixel look for the cottage; the compressed original shows in detail cards.')
              : p('照片、手绘、插画都可以，会在浏览器里自动做成 32×32 像素小图。不传图就直接用左边的可爱随机形象！', 'Photos, doodles, or art all work—pixelated right in your browser into a 32×32 sprite. Leave blank to keep the cute random one!')}
          </span>
          <label className="btn ghost small file-btn">
            <Icon name="sparkle" size={14} />
            {img ? p('换一张图', 'Change Picture') : p('挑一张图', 'Pick a Picture')}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void choose(e.target.files?.[0])} />
          </label>
          {img && (
            <>
              <label className="check">
                <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} /> {p('去掉纯色背景并自动描边', 'Remove solid background & outline')}
              </label>
              <label className="slider">
                <span className="meta">{p('裁剪范围', 'Zoom crop')}</span>
                <input type="range" min={0.3} max={1} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
              </label>
              <button type="button" className="link-btn" onClick={() => { setImg(null); detailRef.current = null; }}>
                {p('恢复随机形象', 'Use random sprite')}
              </button>
            </>
          )}
          {error && <p className="err">{error}</p>}
        </div>
      </div>
    </div>
  );
}
