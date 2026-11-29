#!/usr/bin/env node
'use strict';
/**
 * 本地预检 / CI 门禁唯一入口（零 npm 依赖）。
 *
 *   node tools/preflight.js [--json] [--network] [--strict]
 *
 * 判级：
 *   - 通过：符合预期；
 *   - 警告：不阻塞，默认模式 exit 0；--strict 下参与阻断；
 *   - 失败：必然 exit 1。
 *   - CI 环境下（CI / GITHUB_ACTIONS），开发者工具、出网、分支三项自动降级为
 *     「不阻断的警告」，保证 --strict 在无开发者工具、无外网的 CI 里也能通过。
 */

var fs = require('fs');
var path = require('path');
var spawnSync = require('child_process').spawnSync;

var PASS = '通过';
var WARN = '警告';
var FAIL = '失败';

var ROOT = path.resolve(__dirname, '..');
var IS_CI = /^(1|true)$/i.test(process.env.CI || '') ||
  /^(1|true)$/i.test(process.env.GITHUB_ACTIONS || '');

/* ------------------------------------------------------------------ */
/* 参数                                                                */
/* ------------------------------------------------------------------ */

var opts = { json: false, network: false, strict: false, help: false };
process.argv.slice(2).forEach(function (arg) {
  if (arg === '--json') opts.json = true;
  else if (arg === '--network') opts.network = true;
  else if (arg === '--strict') opts.strict = true;
  else if (arg === '--help' || arg === '-h') opts.help = true;
  else {
    console.error('未知参数: ' + arg);
    console.error('用法: node tools/preflight.js [--json] [--network] [--strict]');
    process.exit(2);
  }
});

if (opts.help) {
  console.log('用法: node tools/preflight.js [--json] [--network] [--strict]');
  console.log('  --json     以 JSON 输出（stdout 仅 JSON，可 JSON.parse）');
  console.log('  --network  额外执行 git ls-remote origin（3 秒超时）');
  console.log('  --strict   黄项也阻断（CI 环境无关项除外）');
  process.exit(0);
}

/* ------------------------------------------------------------------ */
/* 通用工具                                                            */
/* ------------------------------------------------------------------ */

function exists(p) {
  try { return fs.existsSync(p); } catch (e) { return false; }
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; }
}

function run(cmd, args, timeout) {
  return spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: timeout || 120000,
    windowsHide: true
  });
}

function tail(text, lines) {
  var arr = String(text || '').trim().split(/\r?\n/);
  return arr.slice(-lines).join(' | ');
}

function displayWidth(str) {
  var w = 0;
  for (var i = 0; i < str.length; i++) {
    var code = str.charCodeAt(i);
    var wide = (code >= 0x1100 && (
      code <= 0x115f || code === 0x2329 || code === 0x232a ||
      (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6)
    ));
    w += wide ? 2 : 1;
  }
  return w;
}

function padEnd(str, width) {
  return str + new Array(Math.max(0, width - displayWidth(str)) + 1).join(' ');
}

/* ------------------------------------------------------------------ */
/* 1. Node 版本                                                        */
/* ------------------------------------------------------------------ */

function checkNode() {
  var major = parseInt(String(process.versions.node).split('.')[0], 10);
  return {
    id: 1,
    name: 'Node 版本 >= 18',
    status: major >= 18 ? PASS : FAIL,
    evidence: 'v' + process.versions.node
  };
}

/* ------------------------------------------------------------------ */
/* 2. 仓库根识别                                                       */
/* ------------------------------------------------------------------ */

var ROOT_MARKERS = ['project.config.json', 'game.json', 'game.js'];

function checkRoot() {
  var missing = ROOT_MARKERS.filter(function (f) { return !exists(path.join(ROOT, f)); });
  return {
    id: 2,
    name: '仓库根识别',
    status: missing.length === 0 ? PASS : FAIL,
    evidence: missing.length === 0
      ? '找到 ' + ROOT_MARKERS.join(' / ')
      : '缺少 ' + missing.join(' / ') + '（根目录 ' + ROOT + '）'
  };
}

/* ------------------------------------------------------------------ */
/* 3. 交付形态一致性                                                   */
/* ------------------------------------------------------------------ */

function checkCompileType() {
  var cfg = readJson(path.join(ROOT, 'project.config.json'));
  if (!cfg) {
    return { id: 3, name: '交付形态一致性', status: FAIL, evidence: 'project.config.json 无法解析' };
  }
  var ct = cfg.compileType;
  if (ct === 'game') {
    var need = ['game.js', 'game.json'];
    var missing = need.filter(function (f) { return !exists(path.join(ROOT, f)); });
    return {
      id: 3,
      name: '交付形态一致性',
      status: missing.length === 0 ? PASS : FAIL,
      evidence: missing.length === 0
        ? 'compileType=game，game.js / game.json 均存在'
        : 'compileType=game，但缺少 ' + missing.join(' / ')
    };
  }
  if (ct === 'miniprogram') {
    var ok = exists(path.join(ROOT, 'app.json'));
    return {
      id: 3,
      name: '交付形态一致性',
      status: ok ? PASS : FAIL,
      evidence: ok ? 'compileType=miniprogram，app.json 存在' : 'compileType=miniprogram，但缺少 app.json'
    };
  }
  return {
    id: 3,
    name: '交付形态一致性',
    status: FAIL,
    evidence: 'compileType=' + String(ct) + '，仅支持 game / miniprogram'
  };
}

/* ------------------------------------------------------------------ */
/* 4. AppID 有效性                                                     */
/* ------------------------------------------------------------------ */

function checkAppId() {
  var cfg = readJson(path.join(ROOT, 'project.config.json'));
  if (!cfg) {
    return { id: 4, name: 'AppID 有效性', status: FAIL, evidence: 'project.config.json 无法解析' };
  }
  var appid = typeof cfg.appid === 'string' ? cfg.appid.trim() : '';
  if (!appid) {
    return { id: 4, name: 'AppID 有效性', status: FAIL, evidence: 'appid 为空' };
  }
  if (appid === 'touristappid') {
    return {
      id: 4,
      name: 'AppID 有效性',
      status: WARN,
      evidence: 'touristappid 仅模拟器可用，CLI/真机不可用；发布前需换成正式 AppID'
    };
  }
  if (/^wx[0-9a-fA-F]{16}$/.test(appid)) {
    return { id: 4, name: 'AppID 有效性', status: PASS, evidence: appid + '（wx + 16 位十六进制）' };
  }
  return {
    id: 4,
    name: 'AppID 有效性',
    status: FAIL,
    evidence: '格式不符：' + appid + '（应为 wx + 16 位十六进制）'
  };
}

/* ------------------------------------------------------------------ */
/* 5. 开发者工具 CLI 可达性                                            */
/* ------------------------------------------------------------------ */

var DEVTOOLS_CLI = 'D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\wechatidecli.cmd';

function checkDevtools() {
  if (process.platform !== 'win32') {
    return {
      id: 5,
      name: '开发者工具 CLI 可达',
      status: WARN,
      evidence: '当前系统 ' + process.platform + '，开发者工具 CLI 仅 Windows 可用（CI 降级）',
      soft: IS_CI
    };
  }
  if (exists(DEVTOOLS_CLI)) {
    return { id: 5, name: '开发者工具 CLI 可达', status: PASS, evidence: DEVTOOLS_CLI };
  }
  return {
    id: 5,
    name: '开发者工具 CLI 可达',
    status: WARN,
    evidence: '未找到 ' + DEVTOOLS_CLI + '；请安装开发者工具或确认安装路径',
    soft: IS_CI
  };
}

/* ------------------------------------------------------------------ */
/* 6. 工作区状态                                                       */
/* ------------------------------------------------------------------ */

function checkWorkspace() {
  var inside = run('git', ['rev-parse', '--is-inside-work-tree'], 10000);
  if (inside.status !== 0 || String(inside.stdout).trim() !== 'true') {
    return {
      id: 6,
      name: '工作区状态',
      status: WARN,
      evidence: '不是 git 工作区或 git 不可用',
      soft: IS_CI
    };
  }

  var st = run('git', ['status', '--porcelain'], 20000);
  var dirtyLines = String(st.stdout || '').trim().split(/\r?\n/).filter(Boolean);

  var branch = process.env.GITHUB_HEAD_REF || process.env.GITHUB_REF_NAME || '';
  if (!branch) {
    var br = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 10000);
    branch = String(br.stdout || '').trim();
  }
  if (!branch || branch === 'HEAD') branch = '(detached)';

  if (dirtyLines.length > 0) {
    var sample = dirtyLines.slice(0, 3).join('，');
    return {
      id: 6,
      name: '工作区状态',
      status: FAIL,
      evidence: dirtyLines.length + ' 个未提交改动：' + sample + (dirtyLines.length > 3 ? ' …' : '')
    };
  }

  if (/^hifox-/.test(branch)) {
    return { id: 6, name: '工作区状态', status: PASS, evidence: 'clean，分支 ' + branch };
  }
  if (branch === 'main' || branch === 'master') {
    return {
      id: 6,
      name: '工作区状态',
      status: WARN,
      evidence: 'clean，但当前在 ' + branch + '；应在 hifox-* 分支开发',
      soft: IS_CI
    };
  }
  return {
    id: 6,
    name: '工作区状态',
    status: WARN,
    evidence: 'clean，但分支 ' + branch + ' 不是 hifox-*',
    soft: IS_CI
  };
}

/* ------------------------------------------------------------------ */
/* 7. 单元测试                                                         */
/* ------------------------------------------------------------------ */

var UNIT_TESTS = ['board', 'engine', 'state', 'qa-supplement'];

function parseTestSummary(out) {
  var passed = 0;
  var failed = 0;
  var mp = /->\s*(\d+)\s+passed/.exec(out);
  if (mp) passed = parseInt(mp[1], 10);
  var mf = /(\d+)\s+failed/.exec(out);
  if (mf) failed = parseInt(mf[1], 10);
  return { passed: passed, failed: failed };
}

function checkUnitTests() {
  var parts = [];
  var bad = [];

  UNIT_TESTS.forEach(function (name) {
    var file = 'tests/' + name + '.test.js';
    if (!exists(path.join(ROOT, file))) {
      bad.push(name + '(缺失)');
      parts.push(name + ' 缺失');
      return;
    }
    var r = run(process.execPath, [file], 120000);
    var out = String(r.stdout || '') + '\n' + String(r.stderr || '');
    var s = parseTestSummary(out);
    if (r.status !== 0 || s.failed > 0) {
      bad.push(name + '(' + s.failed + ' failed, exit ' + r.status + ')');
      parts.push(name + ' ' + s.passed + ' passed / ' + s.failed + ' failed');
      if (s.passed === 0 && s.failed === 0) {
        parts.push(name + ' 无输出：' + tail(out, 1));
      }
    } else {
      parts.push(name + ' ' + s.passed + ' passed');
    }
  });

  return {
    id: 7,
    name: '单元测试',
    status: bad.length === 0 ? PASS : FAIL,
    evidence: bad.length === 0
      ? parts.join('，')
      : '失败 ' + bad.join('，') + '；' + parts.join('，')
  };
}

/* ------------------------------------------------------------------ */
/* 8. 宿主自测                                                         */
/* ------------------------------------------------------------------ */

var HOST_CHECKS = ['tools/layout-check.js', 'tools/runtime-smoke.js'];

function checkHostSelftest() {
  var parts = [];
  var bad = [];

  HOST_CHECKS.forEach(function (file) {
    if (!exists(path.join(ROOT, file))) {
      bad.push(file + '(缺失)');
      parts.push(file + ' 缺失');
      return;
    }
    var r = run(process.execPath, [file], 60000);
    var out = String(r.stdout || '') + '\n' + String(r.stderr || '');
    var m = /->\s*(\d+)\s+passed/.exec(out);
    var n = m ? parseInt(m[1], 10) : 0;
    if (r.status !== 0) {
      bad.push(path.basename(file) + '(exit ' + r.status + ')');
      parts.push(path.basename(file) + ' 失败：' + tail(out, 1));
    } else {
      parts.push(path.basename(file) + ' ' + n + ' passed');
    }
  });

  return {
    id: 8,
    name: '宿主自测',
    status: bad.length === 0 ? PASS : FAIL,
    evidence: parts.join('，')
  };
}

/* ------------------------------------------------------------------ */
/* 9. 零网络静态扫描                                                   */
/* ------------------------------------------------------------------ */

var SCAN_DIRS = ['core', 'controllers', 'render', 'runtime', 'services'];
var SCAN_FILES = ['game.js'];
var NET_RULES = [
  { name: 'wx.request', re: /\bwx\.request\b/ },
  { name: 'wx.uploadFile', re: /\bwx\.uploadFile\b/ },
  { name: 'wx.downloadFile', re: /\bwx\.downloadFile\b/ },
  { name: 'fetch(', re: /\bfetch\s*\(/ },
  { name: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/ },
  { name: 'WebSocket', re: /\bWebSocket\b/ },
  { name: 'http://', re: /http:\/\// },
  { name: 'https://', re: /https:\/\// }
];

// 去掉 // 与 /* */ 注释，保留字符串原文（字符串里的 URL 仍会被判红）。
function stripComments(src) {
  var out = '';
  var i = 0;
  var n = src.length;
  var state = 'code';

  while (i < n) {
    var ch = src.charAt(i);
    var next = src.charAt(i + 1);

    if (state === 'code') {
      if (ch === '/' && next === '/') { state = 'line'; out += '  '; i += 2; continue; }
      if (ch === '/' && next === '*') { state = 'block'; out += '  '; i += 2; continue; }
      if (ch === "'") { state = 'single'; out += ch; i += 1; continue; }
      if (ch === '"') { state = 'double'; out += ch; i += 1; continue; }
      if (ch === '`') { state = 'template'; out += ch; i += 1; continue; }
      out += ch;
      i += 1;
      continue;
    }

    if (state === 'line') {
      if (ch === '\n') { state = 'code'; out += '\n'; } else { out += ' '; }
      i += 1;
      continue;
    }

    if (state === 'block') {
      if (ch === '*' && next === '/') { state = 'code'; out += '  '; i += 2; continue; }
      out += (ch === '\n') ? '\n' : ' ';
      i += 1;
      continue;
    }

    // 字符串内部
    out += ch;
    if (ch === '\\') {
      if (i + 1 < n) { out += src.charAt(i + 1); i += 2; continue; }
      i += 1;
      continue;
    }
    if ((state === 'single' && ch === "'") ||
        (state === 'double' && ch === '"') ||
        (state === 'template' && ch === '`')) {
      state = 'code';
    }
    i += 1;
  }

  return out;
}

function walk(dir, list) {
  var entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return list;
  }
  entries.forEach(function (ent) {
    if (ent.name === 'node_modules' || ent.name === '.git') return;
    var full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, list);
    else if (ent.isFile() && /\.js$/.test(ent.name)) list.push(full);
  });
  return list;
}

function checkNetworkScan() {
  var files = [];
  SCAN_DIRS.forEach(function (d) {
    var abs = path.join(ROOT, d);
    if (exists(abs)) walk(abs, files);
  });
  SCAN_FILES.forEach(function (f) {
    if (exists(path.join(ROOT, f))) files.push(path.join(ROOT, f));
  });

  var hits = [];
  files.forEach(function (file) {
    var raw;
    try { raw = fs.readFileSync(file, 'utf8'); } catch (e) { return; }
    var lines = stripComments(raw).split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      for (var j = 0; j < NET_RULES.length; j++) {
        if (NET_RULES[j].re.test(lines[i])) {
          hits.push(path.relative(ROOT, file).replace(/\\/g, '/') + ':' + (i + 1) + ' ' + NET_RULES[j].name);
        }
      }
    }
  });

  if (hits.length === 0) {
    return {
      id: 9,
      name: '零网络扫描',
      status: PASS,
      evidence: '扫描 ' + files.length + ' 个文件，0 命中（已排除注释与 assets/docs）'
    };
  }
  var shown = hits.slice(0, 3).join('；');
  return {
    id: 9,
    name: '零网络扫描',
    status: FAIL,
    evidence: '命中 ' + hits.length + ' 处：' + shown + (hits.length > 3 ? ' …' : '')
  };
}

/* ------------------------------------------------------------------ */
/* 10. 包体预估                                                        */
/* ------------------------------------------------------------------ */

var SIZE_EXCLUDE = { node_modules: 1, tools: 1, tests: 1, '.git': 1, docs: 1 };

function sumBytes(dir) {
  var total = 0;
  var entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    return 0;
  }
  entries.forEach(function (ent) {
    if (SIZE_EXCLUDE[ent.name]) return;
    var full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      total += sumBytes(full);
    } else if (ent.isFile()) {
      try { total += fs.statSync(full).size; } catch (e) { /* ignore */ }
    }
  });
  return total;
}

function checkPackageSize() {
  var bytes = sumBytes(ROOT);
  var mb = bytes / 1024 / 1024;
  var status = PASS;
  if (mb > 4) status = FAIL;
  else if (mb > 2) status = WARN;
  return {
    id: 10,
    name: '包体预估',
    status: status,
    evidence: mb.toFixed(2) + ' MB（' + bytes + ' 字节；阈值 2MB 警告 / 4MB 失败；排除 node_modules/tools/tests/.git/docs）'
  };
}

/* ------------------------------------------------------------------ */
/* 11. 出网（仅 --network）                                            */
/* ------------------------------------------------------------------ */

function checkNetwork() {
  var r = run('git', ['ls-remote', 'origin'], 3000);
  if (r.status === 0 && String(r.stdout || '').trim()) {
    var first = String(r.stdout).trim().split(/\r?\n/)[0];
    return { id: 11, name: '出网能力（--network）', status: PASS, evidence: 'git ls-remote origin 成功：' + first };
  }
  var err = r.error ? (r.error.code || r.error.message) : 'exit ' + r.status;
  return {
    id: 11,
    name: '出网能力（--network）',
    status: WARN,
    evidence: 'git ls-remote origin 失败（3 秒超时）：' + err
  };
}

/* ------------------------------------------------------------------ */
/* 执行与输出                                                          */
/* ------------------------------------------------------------------ */

var checks = [
  checkNode(),
  checkRoot(),
  checkCompileType(),
  checkAppId(),
  checkDevtools(),
  checkWorkspace(),
  checkUnitTests(),
  checkHostSelftest(),
  checkNetworkScan(),
  checkPackageSize()
];
if (opts.network) checks.push(checkNetwork());

var summary = { pass: 0, warn: 0, fail: 0 };
checks.forEach(function (c) {
  if (c.status === PASS) summary.pass += 1;
  else if (c.status === WARN) summary.warn += 1;
  else summary.fail += 1;
});

var blockingWarn = opts.strict && checks.some(function (c) {
  return c.status === WARN && !c.soft;
});
var exitCode = (summary.fail > 0 || blockingWarn) ? 1 : 0;

if (opts.json) {
  console.log(JSON.stringify({
    ok: exitCode === 0,
    exitCode: exitCode,
    root: ROOT,
    node: process.versions.node,
    ci: IS_CI,
    options: { strict: opts.strict, network: opts.network },
    summary: summary,
    checks: checks
  }, null, 2));
  process.exitCode = exitCode;
} else {
  var wId = Math.max(displayWidth('ID'), displayWidth('11'));
  var wName = Math.max.apply(null, checks.map(function (c) { return displayWidth(c.name); }).concat([displayWidth('检查项')]));
  var wStatus = displayWidth('结果');

  console.log('');
  console.log('preflight · ' + path.basename(ROOT) + ' · Node v' + process.versions.node +
    ' · ' + (IS_CI ? 'CI' : '本地') +
    ' · ' + (opts.strict ? 'strict' : '默认') +
    ' · 联网' + (opts.network ? '开' : '关'));
  console.log('');
  console.log(padEnd('ID', wId) + '  ' + padEnd('检查项', wName) + '  ' + padEnd('结果', wStatus) + '  依据');
  console.log(new Array(wId + 1).join('-') + '  ' +
    new Array(wName + 1).join('-') + '  ' +
    new Array(wStatus + 1).join('-') + '  ' +
    new Array(60).join('-'));

  checks.forEach(function (c) {
    console.log(padEnd(String(c.id), wId) + '  ' +
      padEnd(c.name, wName) + '  ' +
      padEnd(c.status, wStatus) + '  ' +
      c.evidence);
  });

  console.log('');
  console.log('汇总：通过 ' + summary.pass + ' / 警告 ' + summary.warn + ' / 失败 ' + summary.fail +
    '  →  exit ' + exitCode);
  if (summary.fail > 0) {
    console.log('阻断原因：存在失败项（红项必须修复）。');
  } else if (blockingWarn) {
    console.log('阻断原因：--strict 下有警告项（黄项必须修复或显式降级）。');
  } else if (summary.warn > 0) {
    if (opts.strict) {
      console.log('提示：警告项均为 CI 环境自动降级项，不参与阻断。');
    } else {
      console.log('提示：存在警告项，默认模式不阻断；加 --strict 可将其视为失败。');
    }
  }
  process.exitCode = exitCode;
}
