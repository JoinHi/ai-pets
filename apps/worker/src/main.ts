#!/usr/bin/env node
// 星际串门八卦社 CLI Worker：把你多余的算力贡献给世界，换干粮和抢先围观权。
//
// 本地 Ollama：
//   node apps/worker/src/main.ts --token <worker令牌> --base-url http://localhost:11434/v1 --model qwen2.5:14b
// 任意兼容 OpenAI 格式的接口：
//   node apps/worker/src/main.ts --token <worker令牌> --base-url https://openrouter.ai/api/v1 --api-key sk-... --model <模型名>
// 不接模型，跑通流程用：
//   node apps/worker/src/main.ts --token <worker令牌> --mock

import { parseArgs } from 'node:util';
import { runWorker } from './loop.ts';

const { values } = parseArgs({
  options: {
    server: { type: 'string', default: process.env.PETS_SERVER ?? 'http://127.0.0.1:8787' },
    token: { type: 'string', default: process.env.PETS_WORKER_TOKEN },
    mock: { type: 'boolean', default: false },
    'base-url': { type: 'string', default: process.env.LLM_BASE_URL },
    'api-key': { type: 'string', default: process.env.LLM_API_KEY },
    model: { type: 'string', default: process.env.LLM_MODEL },
    'no-json-mode': { type: 'boolean', default: false },
    'timeout-min': { type: 'string', default: '15' },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (values.help || !values.token || (!values.mock && (!values['base-url'] || !values.model))) {
  console.log(`用法：
  node apps/worker/src/main.ts --token <worker令牌> --base-url <接口地址> --model <模型名> [--api-key <key>]
  node apps/worker/src/main.ts --token <worker令牌> --mock

选项：
  --server        游戏服务器地址（默认 http://127.0.0.1:8787，环境变量 PETS_SERVER）
  --token         在网页“贡献算力”里生成的 Worker 令牌（环境变量 PETS_WORKER_TOKEN）
  --base-url      兼容 OpenAI 格式的接口地址，例如 http://localhost:11434/v1（环境变量 LLM_BASE_URL）
  --api-key       接口密钥，本地模型可以不填（环境变量 LLM_API_KEY）
  --model         模型名（环境变量 LLM_MODEL）
  --mock          不调用模型，生成占位内容，用于调试
  --no-json-mode  接口不支持 response_format 时关闭 JSON 模式
  --timeout-min   单次生成超时分钟数（默认 15）

提醒：部分 AI 包月或编程套餐禁止把凭证用于第三方用途，请先确认你的服务条款，优先使用按量计费的 API 或本地模型。`);
  process.exit(values.help ? 0 : 1);
}

const controller = new AbortController();
let stopping = false;
process.on('SIGINT', () => {
  if (stopping) process.exit(1);
  stopping = true;
  console.log('\n正在停止（再按一次 Ctrl-C 强制退出）……');
  controller.abort();
});

console.log(`Worker 启动：服务器 ${values.server}，${values.mock ? 'mock 模式' : `模型 ${values.model} @ ${values['base-url']}`}`);
const stats = await runWorker({
  server: values.server!,
  token: values.token,
  signal: controller.signal,
  llm: values.mock ? null : {
    baseUrl: values['base-url']!,
    apiKey: values['api-key'] ?? null,
    model: values.model!,
    jsonMode: !values['no-json-mode'],
    timeoutMs: Number(values['timeout-min']) * 60_000,
  },
});
console.log(`已停止。通过 ${stats.accepted}，退回 ${stats.rejected}，失败 ${stats.failed}`);
