// 选图 → 本地生成 32×32 像素摆件预览 + 压缩详情图。上传在表单提交时才发生。

import { useEffect, useRef, useState } from 'react';
import { api } from '../api.ts';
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
      <span className="label">专属形象图<span className="opt">可选</span></span>
      <div className="picker">
        <div className="preview-box">
          {img
            ? <canvas ref={previewRef} width={96} height={96} className="px" />
            : <img src={fallback} width={96} height={96} className="px" alt="默认形象" />}
        </div>
        <div className="controls">
          <span className="meta">
            {img
              ? '这是它在小木屋里的 32×32 像素样子，原图压缩后会作为高清图鉴展示。'
              : '照片、手绘、AI 生图都可以，会在本地转成 32×32 像素徽章。不传图就直接用左边的可爱随机形象！'}
          </span>
          <label className="btn ghost small file-btn">
            <Icon name="sparkle" size={14} />
            {img ? '换一张图' : '挑选一张图'}
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => void choose(e.target.files?.[0])} />
          </label>
          {img && (
            <>
              <label className="check">
                <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} /> 去掉纯色背景并自动描边
              </label>
              <label className="slider">
                <span className="meta">裁剪范围</span>
                <input type="range" min={0.3} max={1} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
              </label>
              <button type="button" className="link-btn" onClick={() => { setImg(null); detailRef.current = null; }}>
                恢复随机形象
              </button>
            </>
          )}
          {error && <p className="err">{error}</p>}
        </div>
      </div>
    </div>
  );
}
