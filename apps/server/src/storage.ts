// 图片存储。业务代码只依赖 StorageProvider 接口；MVP 存本地磁盘，以后换成 R2/S3 只需新增一个实现。

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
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
