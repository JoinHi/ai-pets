// 独立进程，仅接收 systemd 创建的本地 Unix 套接字。不能指定任意 URL、请求头或重定向。
import { createServer } from 'node:http';
import { z } from 'zod';
import { external } from './identity.ts';

const input = z.object({ authorization: z.string().optional(), body: z.string().optional() }).strict();
const server = createServer(async (req, res) => {
  try {
    const endpoint = z.enum(['token', 'profile', 'challenge']).parse(req.url?.slice(1));
    if (req.method !== 'POST') throw new Error();
    let data = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      data += chunk;
      if (data.length > 32768) throw new Error();
    }
    const result = await external(endpoint, input.parse(JSON.parse(data)));
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
  } catch {
    res.writeHead(502).end();
  }
});
server.listen({ fd: 3 });
