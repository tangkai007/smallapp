'use strict';
// QA 补充测试：集成链路、写满降级、快照、调试桥门控、零网络静态扫描。
// 零外部依赖：node tests/qa-supplement.test.js

var assert = require('assert');
var fs = require('fs');
var path = require('path');

// ---------- 可控的 wx 模拟（仅本地存储 + 能力探测；不提供任何联网 API） ----------
var store = {};
var calls = [];
global.wx = {
  canIUse: function (name) {
    calls.push(['canIUse', name]);
    return name !== 'createInnerAudioContext'; // 关闭音效，避免引入播放器
  },
  getStorageSync: function (k) {
    calls.push(['getStorageSync', k]);
    return store[k] === undefined ? '' : store[k];
  },
  setStorageSync: function (k, v) {
    calls.push(['setStorageSync', k]);
    store[k] = v;
  }
};

// ---------- 可控定时器（手动 flush，避免真实等待） ----------
var timers = [];
var nextTimerId = 1;
global.setTimeout = function (fn, ms) {
  var id = nextTimerId++;
  timers.push({ id: id, fn: fn, ms: ms });
  return id;
};
global.clearTimeout = function (id) {
  timers = timers.filter(function (t) { return t.id !== id; });
};
function flush() {
  var batch = timers;
  timers = [];
  batch.forEach(function (t) { t.fn(); });
}
function pending() { return timers.slice(); }

// 页面模块调用全局 Page()，测试里捕获定义以供 onLoad/onUnload 直接调用。
var lastPageDef = null;
global.Page = function (def) { lastPageDef = def; };

var C = require('../core/constants');
var board = require('../core/board');
var stateCore = require('../core/state');
var storage = require('../services/storage');
var GameController = require('../controllers/game-controller');

var K = C.STORAGE_KEYS;
var passed = 0;
var failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    failed++;
    console.log('  FAIL ' + name + '\n       ' + ((e && e.stack) || e));
  }
}
function newPage() {
  return { data: {}, setData: function (d) { Object.assign(this.data, d); } };
}
function freshStore(seed) {
  store = {};
  calls = [];
  delete wx.__BP__;
  if (seed !== undefined) store[K.DEBUG_SEED] = seed >>> 0;
}
function findMove(ctrl) {
  for (var s = 0; s < C.TRAY_SIZE; s++) {
    if (!ctrl.state.tray[s]) continue;
    for (var r = 0; r < C.SIZE; r++) {
      for (var c = 0; c < C.SIZE; c++) {
        if (board.canPlace(ctrl.state.cells, ctrl.state.tray[s], r, c).ok) {
          return { slot: s, r: r, c: c };
        }
      }
    }
  }
  return null;
}
function networkCalls() {
  var forbidden = /request|cloud|login|getUserInfo|report|socket|http|upload|download|ad\b|rewarded|interstitial|subscribe|openSetting|authorize/i;
  return calls.filter(function (c) { return forbidden.test(c[0]); });
}
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}
function loadPageDef(seed) {
  store = {};
  calls = [];
  delete wx.__BP__;
  lastPageDef = null;
  if (seed !== undefined) store[K.DEBUG_SEED] = seed >>> 0;
  var file = require.resolve('../pages/game/game');
  delete require.cache[file];
  require(file);
  return lastPageDef;
}

console.log('qa-supplement.test.js');

test('连续 10 次有效落子：零联网 API、盘面合法、可提交推进', function () {
  freshStore(20261128);
  var ctrl = new GameController(newPage());
  var accepted = 0;
  for (var n = 0; n < 10; n++) {
    var move = findMove(ctrl);
    assert.ok(move, '第 ' + (n + 1) + ' 次应存在合法落点');
    assert.strictEqual(ctrl.dispatch(move.slot, move.r, move.c), true);
    accepted++;
    flush();
    assert.strictEqual(ctrl.state.phase, C.PHASE.READY);
  }
  assert.strictEqual(accepted, 10);
  assert.strictEqual(ctrl.state.cells.length, 100);
  assert.strictEqual(board.isValidCells(ctrl.state.cells), true);
  assert.deepStrictEqual(networkCalls(), []);
  ctrl.destroy();
});

test('无效落点：不改盘、不扣分、不落盘、轻反馈 <=200ms', function () {
  freshStore(777);
  var ctrl = new GameController(newPage());
  ctrl.state.cells = new Array(100).fill('square');
  ctrl.state.score = 64;
  var before = ctrl.state.cells.slice();
  var writesBefore = calls.filter(function (c) { return c[0] === 'setStorageSync'; }).length;
  assert.strictEqual(ctrl.dispatch(0, 0, 0), false);
  assert.deepStrictEqual(ctrl.state.cells, before);
  assert.strictEqual(ctrl.state.score, 64);
  assert.strictEqual(ctrl.shake, true);
  var writesAfter = calls.filter(function (c) { return c[0] === 'setStorageSync'; }).length;
  assert.strictEqual(writesAfter, writesBefore, '无效落点不得落盘');
  assert.ok(pending().some(function (t) { return t.ms > 0 && t.ms <= 200; }));
  flush();
  assert.strictEqual(ctrl.shake, false);
  ctrl.destroy();
});

test('动画中切后台 onHide：先提交再落盘，前后台进度一致', function () {
  freshStore(888);
  var ctrl = new GameController(newPage());
  var move = findMove(ctrl);
  assert.strictEqual(ctrl.dispatch(move.slot, move.r, move.c), true);
  assert.strictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  ctrl.onHide();
  assert.notStrictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  var saved = store[K.SESSION];
  assert.ok(saved, 'onHide 必须落盘');
  assert.deepStrictEqual(saved.cells, ctrl.state.cells);
  assert.strictEqual(saved.score, ctrl.state.score);
  flush(); // 提交定时器已被 onHide 清除
  assert.notStrictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  ctrl.destroy();
});

test('存储写满降级：session 写失败时仍保住最高分、不抛错', function () {
  freshStore();
  var originalSet = global.wx.setStorageSync;
  global.wx.setStorageSync = function (k, v) {
    if (k === K.SESSION) throw new Error('QUOTA_EXCEEDED');
    return originalSet(k, v);
  };
  try {
    var session = stateCore.toSession(stateCore.createNewGame(1, 500, null));
    var ok = storage.saveSession(session, 321);
    assert.strictEqual(ok, false);
    assert.strictEqual(store[K.BEST], 321);
    assert.strictEqual(store[K.SESSION], undefined);
  } finally {
    global.wx.setStorageSync = originalSet;
  }
});

test('快照校验：脏数据被拒绝，best 不被当局分数覆盖为更低值', function () {
  freshStore();
  var valid = stateCore.toSession(stateCore.createNewGame(5, 10, null));
  assert.strictEqual(stateCore.isValidSession(valid), true);
  var bad = [
    Object.assign({}, valid, { cells: [3].concat(valid.cells.slice(1)) }),
    Object.assign({}, valid, { cells: valid.cells.slice(1) }),
    Object.assign({}, valid, { tray: [null, 'unknown', null] }),
    Object.assign({}, valid, { rngState: 0x100000000 }),
    Object.assign({}, valid, { score: NaN }),
    Object.assign({}, valid, { phase: 'MOVING' }),
    Object.assign({}, valid, { v: 2 })
  ];
  bad.forEach(function (s) {
    assert.strictEqual(stateCore.isValidSession(s), false);
    assert.strictEqual(stateCore.restoreGame(s, 0, null), null);
  });
  assert.strictEqual(stateCore.restoreGame(valid, 0, null).best, 10);
  assert.strictEqual(stateCore.restoreGame(Object.assign({}, valid, { score: 999 }), 100, null).best, 999);
});

test('零网络证据：core/ 源码（剔除注释）不含设备/联网/云/广告字样', function () {
  var names = ['constants.js', 'shapes.js', 'rng.js', 'board.js', 'engine.js', 'state.js'];
  var forbidden = [
    /\bwx\s*\./i, /\brequest\b/i, /\bcloud\b/i, /\bad\b/i,
    /https?:\/\//i, /网络/, /云/, /广告/
  ];
  names.forEach(function (name) {
    var src = fs.readFileSync(path.join(__dirname, '..', 'core', name), 'utf8');
    var code = stripComments(src);
    forbidden.forEach(function (re) {
      assert.strictEqual(re.test(code), false, name + ' 不应匹配 ' + re);
    });
  });
});

test('全产品源码静态扫描：无任何联网 / 登录 / 广告 API', function () {
  var files = [
    'core/constants.js', 'core/shapes.js', 'core/rng.js', 'core/board.js',
    'core/engine.js', 'core/state.js',
    'services/storage.js', 'services/audio.js', 'controllers/game-controller.js',
    'pages/game/game.js'
  ];
  var banned = [
    /wx\s*\.\s*request/, /wx\s*\.\s*uploadFile/, /wx\s*\.\s*downloadFile/,
    /wx\s*\.\s*connectSocket/, /wx\s*\.\s*cloud/, /wx\s*\.\s*login/,
    /getUserInfo/, /XMLHttpRequest/, /\bfetch\s*\(/, /https?:\/\//,
    /createRewardedVideoAd/, /createInterstitialAd/, /requestSubscribeMessage/
  ];
  files.forEach(function (f) {
    var code = stripComments(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
    banned.forEach(function (re) {
      assert.strictEqual(re.test(code), false, f + ' 不应匹配 ' + re);
    });
  });
});

test('程序内无 DAU / 埋点 / 上报代码', function () {
  var files = [
    'app.js', 'core/constants.js', 'core/shapes.js', 'core/rng.js', 'core/board.js',
    'core/engine.js', 'core/state.js', 'services/storage.js', 'services/audio.js',
    'controllers/game-controller.js', 'pages/game/game.js'
  ];
  var banned = [/DAU/, /埋点/, /上报/, /analytics/i, /trackEvent/i];
  files.forEach(function (f) {
    var code = stripComments(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'));
    banned.forEach(function (re) {
      assert.strictEqual(re.test(code), false, f + ' 不应匹配 ' + re);
    });
  });
});

test('调试桥默认关闭：未写 bp.debugSeed 时不注入 wx.__BP__', function () {
  var def = loadPageDef();
  var page = newPage();
  def.onLoad.call(page);
  assert.strictEqual(wx.__BP__, undefined);
  def.onUnload.call(page);
});

test('调试桥门控开启：wx.__BP__ 方法齐全且 onUnload 清理', function () {
  var def = loadPageDef(4321);
  var page = newPage();
  def.onLoad.call(page);
  assert.ok(wx.__BP__, '显式种子应启用调试桥');
  assert.strictEqual(typeof wx.__BP__.getState, 'function');
  assert.strictEqual(typeof wx.__BP__.dispatch, 'function');
  assert.strictEqual(typeof wx.__BP__.restart, 'function');
  var st = wx.__BP__.getState();
  assert.strictEqual(st.seed, 4321);
  assert.strictEqual(st.cells.length, 100);
  assert.strictEqual(st.tray.length, 3);
  def.onUnload.call(page);
  assert.strictEqual(wx.__BP__, undefined, 'onUnload 必须清理调试桥');
});

test('触摸坐标映射：CSS <-> 逻辑坐标、棋盘格与待选槽命中', function () {
  freshStore(1);
  var ctrl = new GameController(newPage());
  ctrl.setViewport(750, 960);
  var center = ctrl.getCellCenter(3, 7);
  assert.deepStrictEqual(ctrl.pointToCell(center.x, center.y), { r: 3, c: 7 });
  var rect = ctrl.getSlotRect(1);
  assert.strictEqual(ctrl.pointToSlot(rect.x + rect.w / 2, rect.y + rect.h / 2), 1);
  assert.strictEqual(ctrl.pointToSlot(rect.x + rect.w / 2, 10), null);
  ctrl.setViewport(375, 480); // 缩放到 0.5 后仍能映射回同一格
  assert.deepStrictEqual(ctrl.pointToCell(center.x * 0.5, center.y * 0.5), { r: 3, c: 7 });
  ctrl.destroy();
});

test('拖拽流程：按下待选槽 -> 移动 -> 在棋盘落子', function () {
  freshStore(2026);
  var ctrl = new GameController(newPage());
  ctrl.setViewport(750, 960);
  var move = findMove(ctrl);
  var rect = ctrl.getSlotRect(move.slot);
  assert.strictEqual(ctrl.onTouchStart(rect.x + rect.w / 2, rect.y + rect.h / 2), true);
  assert.strictEqual(ctrl.drag.slot, move.slot);
  var center = ctrl.getCellCenter(move.r, move.c);
  assert.strictEqual(ctrl.onTouchMove(center.x, center.y), true);
  assert.strictEqual(ctrl.drag.x, center.x);
  assert.strictEqual(ctrl.onTouchEnd(center.x, center.y), true);
  assert.strictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  ctrl.destroy();
});

test('固定种子可复现：restart(seed) 与同种子新控制器开局一致', function () {
  freshStore(4321);
  var a = new GameController(newPage());
  var first = a.state.tray.slice();
  a.restart(4321);
  assert.deepStrictEqual(a.state.tray, first);
  freshStore(4321);
  var b = new GameController(newPage());
  assert.deepStrictEqual(b.state.tray, first);
  a.destroy();
  b.destroy();
});

test('getBest / getPref / getSession：异常存储值被清洗', function () {
  freshStore();
  store[K.BEST] = -5;
  store[K.PREF] = { v: 1, muted: 'yes', tutorialDone: false };
  store[K.SESSION] = { v: 1, cells: new Array(100).fill(0), score: NaN };
  assert.strictEqual(storage.getBest(), 0);
  assert.deepStrictEqual(storage.getPref(), stateCore.defaultPref());
  assert.strictEqual(storage.getSession(), null);
});

test('有效落子后落盘：session 分数与内存一致，best 同步写入', function () {
  freshStore(999);
  var ctrl = new GameController(newPage());
  var move = findMove(ctrl);
  assert.strictEqual(ctrl.dispatch(move.slot, move.r, move.c), true);
  assert.strictEqual(store[K.SESSION].score, ctrl.state.score);
  assert.strictEqual(store[K.BEST], ctrl.state.best);
  flush();
  assert.deepStrictEqual(store[K.SESSION].cells, ctrl.state.cells);
  ctrl.destroy();
});

console.log('  -> ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exitCode = 1;
