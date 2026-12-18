// 图片存储。业务代码只依赖 StorageProvider 接口；MVP 存本地磁盘，以后换成 R2/S3 只需新增一个实现。

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { LIMITS, SPRITE_SIZE, type Lang } from '@pets/shared';
import { HttpError } from './economy.ts';
import { pickText } from './serverI18n.ts';

export interface StorageProvider {
  /** 保存文件，返回可公开访问的 URL。同样的内容返回同样的 URL。 */
  put(data: Buffer, ext: string): Promise<string>;
}

export class LocalStorage implements StorageProvider {
  readonly dir: string;
  readonly publicBase: string;

  constructor(dir: string, publicBase = '/files') {
    this.dir = dir;
    this.publicBase = publicBase;
  }

  async put(data: Buffer, ext: string): Promise<string> {
    const hash = createHash('sha256').update(data).digest('hex');
    const rel = path.join(hash.slice(0, 2), `${hash}.${ext}`);
    const abs = path.join(this.dir, rel);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    try {
      await fs.writeFile(abs, data, { flag: 'wx' });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
    return `${this.publicBase}/${rel.split(path.sep).join('/')}`;
  }
}

/** 按文件头魔数判断真实格式，只放行 PNG / JPEG / WebP。 */
export function sniffImage(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buf.length >= 33 && buf.toString('ascii', 12, 16) === 'IHDR' && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

function pngSize(buf: Buffer): [number, number] {
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

export function checkUpload(buf: Buffer, kind: 'pixel' | 'detail', lang: Lang = 'zh'): string {
  if (buf.length === 0) throw new HttpError(400, pickText(lang, '文件是空的', 'Uploaded file is empty'));
  if (buf.length > LIMITS.uploadBytes) throw new HttpError(413, pickText(lang, '图片不能超过 1MB', 'Image must be 1MB or smaller'));
  const type = sniffImage(buf);
  if (!type) throw new HttpError(415, pickText(lang, '只支持 PNG、JPEG、WebP 图片', 'Only PNG, JPEG, and WebP images are supported'));
  if (kind === 'pixel') {
    if (type !== 'png') throw new HttpError(415, pickText(lang, '像素摆件必须是 PNG', 'Pixel sprite must be a PNG'));
    const [w, h] = pngSize(buf);
    if (w !== SPRITE_SIZE || h !== SPRITE_SIZE) {
      throw new HttpError(400, pickText(lang, `像素摆件必须是 ${SPRITE_SIZE}×${SPRITE_SIZE}`, `Pixel sprite must be ${SPRITE_SIZE}×${SPRITE_SIZE}`));
    }
  }
  return type;
}
