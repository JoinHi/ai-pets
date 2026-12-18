import { request } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import type { Config } from './config.ts';
import type { Identity } from './registration.ts';

export const endpoints = {
  token: 'https://connect.linux.do/oauth2/token',
  profile: 'https://connect.linux.do/api/user',
  challenge: 'https://challenges.cloudflare.com/turnstile/v0/siteverify',
};

export type Endpoint = keyof typeof endpoints;
export interface Exchange { authorization?: string; body?: string }

export async function external(endpoint: Endpoint, exchange: Exchange) {
  const result = await fetch(endpoints[endpoint], {
    method: endpoint === 'profile' ? 'GET' : 'POST',
    redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: {
      accept: 'application/json',
      ...(exchange.authorization && { authorization: exchange.authorization }),
      ...(exchange.body && { 'content-type': 'application/x-www-form-urlencoded' }),
    },
    body: exchange.body,
  });
  if (!result.ok) throw new Error('Provider rejected request');
  return result.json();
}

// 生产环境主进程仅能访问本机，通过受限的 Unix 套接字转发三个固定请求。
function exchange(config: Config, endpoint: Endpoint, input: Exchange): Promise<unknown> {
  if (!config.authSocket) return external(endpoint, input);
  return new Promise((resolve, reject) => {
    const req = request({
      socketPath: config.authSocket!, path: '/' + endpoint, method: 'POST',
      signal: AbortSignal.timeout(10_000), agent: false,
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('error', reject);
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('Identity gateway failure'));
        try { resolve(JSON.parse(data)); } catch (err) { reject(err); }
      });
    });
    req.on('error', reject);
    req.end(JSON.stringify(input));
  });
}

const callback = (config: Config) => config.publicOrigin + '/api/auth/linuxdo/callback';

export function authorize(config: Config, state: string) {
  const verifier = randomBytes(32).toString('base64url');
  const query = new URLSearchParams({
    response_type: 'code', client_id: config.linuxDo!.id, redirect_uri: callback(config), state,
    code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'),
  });
  return { url: 'https://connect.linux.do/oauth2/authorize?' + query, verifier };
}

export async function linuxIdentity(config: Config, code: string, verifier: string): Promise<Identity> {
  const { id, secret } = config.linuxDo!;
  const token = z.object({ access_token: z.string().min(1) }).parse(await exchange(config, 'token', {
    authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64'),
    body: new URLSearchParams({
      grant_type: 'authorization_code', code, redirect_uri: callback(config), code_verifier: verifier,
    }).toString(),
  }));
  const profile = z.object({
    id: z.union([z.number().int().positive(), z.string().regex(/^[1-9]\d*$/)]),
    active: z.literal(true), silenced: z.literal(false).optional(), trust_level: z.number().int().min(0).max(4),
  }).parse(await exchange(config, 'profile', { authorization: 'Bearer ' + token.access_token }));
  return { provider: 'linuxdo', subject: String(profile.id), trust: profile.trust_level };
}

export async function checkChallenge(config: Config, response?: string) {
  if (!config.turnstile) return true;
  if (!response) return false;
  try {
    const result = await exchange(config, 'challenge', {
      body: new URLSearchParams({ secret: config.turnstile.secret, response }).toString(),
    });
    return z.object({
      success: z.literal(true), hostname: z.literal(new URL(config.publicOrigin).hostname), action: z.literal('register'),
    }).safeParse(result).success;
  } catch {
    return false;
  }
}
