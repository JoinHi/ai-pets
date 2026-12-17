// 调用任意兼容 OpenAI Chat Completions 格式的接口：本地 Ollama、LM Studio、vLLM、OpenRouter、各类中转。

import type { JobPayload } from '@pets/shared';

export { parseJsonLoose } from '@pets/shared';

export interface LlmOptions {
  baseUrl: string;
  apiKey: string | null;
  model: string;
  jsonMode: boolean;
  timeoutMs: number;
}

export async function chat(opts: LlmOptions, job: JobPayload): Promise<string> {
  const url = `${opts.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: job.messages,
    max_tokens: job.max_tokens,
    temperature: job.temperature,
  };
  if (opts.jsonMode) body.response_format = { type: 'json_object' };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(opts.timeoutMs),
  });
  if (res.status === 400 && opts.jsonMode) {
    // 有些服务不支持 response_format，关掉后重试，之后也不再带
    opts.jsonMode = false;
    return chat(opts, job);
  }
  if (!res.ok) throw new Error(`模型接口返回 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json() as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('模型没有返回内容');
  return content;
}
