'use strict';

// 调用本机 Stable Audio 3 Small-SFX 服务生成音效与 BGM。
//
// 服务源码：D:\workspace\workbuddy\github\stable-audio-3-demo
// 启动方式：PYTHONPATH= .venv/Scripts/python.exe app.py（127.0.0.1:7860）
// 本脚本会自行拉起服务、串行生成、下载、降采样到 22050Hz，并在结束后关闭服务。
//
// 用法：node tools/gen-audio-stable.mjs [--only=drop,clear]

import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const API = 'http://127.0.0.1:7860';
const SERVICE = 'D:\\workspace\\workbuddy\\github\\stable-audio-3-demo';
const PY = path.join(SERVICE, '.venv', 'Scripts', 'python.exe');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'assets', 'audio');
const RAW_DIR = path.join(ROOT, 'artifacts', 'audio-raw');

const ITEMS = [
  {
    name: 'drop',
    prompt: 'soft wooden block landing on a wooden board, gentle low thud with a tiny warm click, dry and close, casual puzzle game one-shot',
    duration: 0.25, peak: -12, seed: 2026120501, oneShot: true
  },
  {
    name: 'clear',
    prompt: 'bright gentle success chime, two soft bell notes ascending, warm and clean, casual puzzle game clear reward one-shot, no music',
    duration: 0.6, peak: -12, seed: 2026120502, oneShot: true
  },
  {
    name: 'rotate',
    prompt: 'short soft wooden block rotate click, light mechanical tick with a tiny pitch rise, dry and subtle, casual puzzle game one-shot',
    duration: 0.2, peak: -13, seed: 2026120503, oneShot: true
  },
  {
    name: 'chain',
    prompt: 'quick ascending three-note sparkle chime, playful and rewarding, casual puzzle game combo one-shot, clean and bright',
    duration: 0.7, peak: -11, seed: 2026120504, oneShot: true
  },
  {
    name: 'over',
    prompt: 'soft gentle game over cue, two descending warm marimba notes, not harsh, casual puzzle game one-shot',
    duration: 0.9, peak: -12, seed: 2026120505, oneShot: true
  },
  {
    name: 'bgm',
    prompt: 'gentle warm ambient background music for a cozy block puzzle game, soft felt piano and warm analog pad, steady slow 70 bpm bed, sparse melodic notes, no drums, no vocals, seamless loop, calm and uplifting',
    duration: 30, peak: -14, seed: 2026120506, oneShot: false, loopFade: 2.0
  }
];

const argv = process.argv.slice(2);
const onlyArg = argv.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean) : null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(...a) { console.log(...a); }

function readWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('不是 WAV 文件');
  }
  let off = 12;
  let fmt = null;
  let data = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === 'fmt ') {
      fmt = {
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14)
      };
    } else if (id === 'data') {
      data = buf.subarray(body, body + size);
    }
    off = body + size + (size % 2);
  }
  if (!fmt || !data) throw new Error('WAV 缺少 fmt/data');
  if (fmt.channels !== 1 || fmt.bits !== 16) throw new Error('只支持 mono/16bit WAV');
  const samples = new Int16Array(data.length / 2);
  for (let i = 0; i < samples.length; i++) samples[i] = data.readInt16LE(i * 2);
  return { samples, sampleRate: fmt.sampleRate };
}

function writeWav(file, samples, sampleRate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) buf.writeInt16LE(samples[i], 44 + i * 2);
  return writeFile(file, buf);
}

function fadeEdges(samples, sampleRate, ms) {
  const n = Math.min(Math.floor(sampleRate * ms / 1000), Math.floor(samples.length / 4));
  for (let i = 0; i < n; i++) {
    const g = i / n;
    samples[i] = Math.round(samples[i] * g);
    samples[samples.length - 1 - i] = Math.round(samples[samples.length - 1 - i] * g);
  }
}

function crossfadeLoop(samples, sampleRate, seconds) {
  const fade = Math.floor(sampleRate * seconds);
  if (samples.length <= fade * 2) return samples;
  const length = samples.length - fade;
  const out = samples.slice(0, length);
  for (let j = 0; j < fade; j++) {
    const t = j / fade;
    out[length - fade + j] = Math.round(samples[length - fade + j] * (1 - t) + samples[j] * t);
  }
  return out;
}

function downsample2(samples) {
  const out = new Int16Array(Math.floor(samples.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = (samples[2 * i] + samples[2 * i + 1]) >> 1;
  }
  return out;
}

async function waitReady(maxSeconds) {
  for (let i = 0; i < maxSeconds; i++) {
    try {
      const res = await fetch(`${API}/api/status`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const s = await res.json();
        if (s.status === 'ready') return s;
      }
    } catch (e) {
      // 服务还在加载
    }
    await sleep(1000);
  }
  throw new Error('音频服务启动超时');
}

async function generate(item) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${API}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: item.prompt,
        duration: item.duration,
        steps: 8,
        seed: item.seed,
        mono: true,
        peak_db: item.peak,
        one_shot: item.oneShot
      })
    });
    if (res.status === 429 || res.status === 503) {
      log(`[wait] ${item.name}: 服务忙，5 秒后重试`);
      await sleep(5000);
      continue;
    }
    const meta = await res.json();
    if (!res.ok) throw new Error(`${item.name}: ${JSON.stringify(meta)}`);
    return meta;
  }
  throw new Error(`${item.name}: 重试次数用尽`);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  await mkdir(RAW_DIR, { recursive: true });

  const items = ONLY ? ITEMS.filter((i) => ONLY.includes(i.name)) : ITEMS;
  if (!items.length) throw new Error('没有匹配的音效名');

  log('[service] 启动 Stable Audio 3 Small-SFX ...');
  const server = spawn(PY, ['app.py'], {
    cwd: SERVICE,
    env: { ...process.env, PYTHONPATH: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d.toString(); });
  server.stderr.on('data', (d) => { serverLog += d.toString(); });

  try {
    const status = await waitReady(120);
    log(`[service] ready device=${status.device} sr=${status.sample_rate}`);

    for (const item of items) {
      const started = Date.now();
      const meta = await generate(item);
      const wavRes = await fetch(`${API}/outputs/${meta.file}`);
      if (!wavRes.ok) throw new Error(`下载失败 ${wavRes.status}`);
      const raw = Buffer.from(await wavRes.arrayBuffer());
      await writeFile(path.join(RAW_DIR, `${item.name}.wav`), raw);

      const parsed = readWav(raw);
      let samples = parsed.samples;
      if (item.loopFade) samples = crossfadeLoop(samples, parsed.sampleRate, item.loopFade);
      else fadeEdges(samples, parsed.sampleRate, 4);

      const half = downsample2(samples);
      const outRate = parsed.sampleRate / 2;
      await writeWav(path.join(OUT_DIR, `${item.name}.wav`), half, outRate);

      const size = (44 + half.length * 2) / 1024;
      log(`[ok] ${item.name}.wav ${size.toFixed(1)}KB ${(half.length / outRate).toFixed(2)}s @${outRate}Hz ` +
        `seed=${meta.seed} 生成${((Date.now() - started) / 1000).toFixed(1)}s`);
    }
    log('全部音频生成完成');
  } finally {
    try { server.kill(); } catch (e) {}
    await sleep(500);
    try { server.kill('SIGKILL'); } catch (e) {}
    if (serverLog && process.env.DEBUG_AUDIO) console.log(serverLog);
  }
}

main().catch((err) => {
  console.error('[fail]', err.message);
  process.exit(1);
});
