'use strict';
// QA 补充测试（独立测试工程师编写，非开发自测）。
// 目的：验证自动化未覆盖的边界——连续 10 次滑动、写满降级、onHide 一致性、
// 无效滑动零副作用、胜负优先级、固定种子复现、以及全程无联网 API。
// 零外部依赖：node tests/qa-supplement.test.js

var assert = require('assert');

// ---------- 可控的 wx 模拟（仅本地存储 + 能力探测；不提供任何联网 API） ----------
var store = {};
var calls = [];
global.wx = {
  canIUse: function (name) {
    calls.push(['canIUse', name]);
    // 关闭音效初始化，避免引入 createInnerAudioContext；其余能力均可用。
    return name !== 'createInnerAudioContext';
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

var C = require('../core/constants');
var engine = require('../core/engine');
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
    console.log('  FAIL ' + name + '\n       ' + (e && e.stack || e));
  }
}
function newPage() {
  return { data: {}, setData: function (d) { Object.assign(this.data, d); } };
}
function networkCalls() {
  var forbidden = /request|cloud|login|getUserInfo|report|socket|http|upload|download|ad\b|rewarded|interstitial|subscribe|openSetting|authorize/i;
  return calls.filter(function (c) { return forbidden.test(c[0]); });
}
function freshStore(seed) {
  store = {};
  calls = [];
  if (seed !== undefined) store[K.DEBUG_SEED] = seed >>> 0;
}

console.log('qa-supplement.test.js');

test('连续 10 次有效滑动：零联网 API、盘面合法、可提交推进', function () {
  freshStore(20261128);
  var page = newPage();
  var ctrl = new GameController(page);
  var accepted = 0;
  var dirs = ['left', 'up', 'right', 'down'];
  for (var n = 0; n < 10; n++) {
    var done = false;
    for (var d = 0; d < dirs.length && !done; d++) {
      if (ctrl.dispatch(dirs[d])) { accepted++; done = true; }
    }
    assert.ok(done, '第 ' + (n + 1) + ' 次滑动应有至少一个有效方向');
    flush(); // 180ms 兜底提交，使下一次输入解锁
    assert.strictEqual(ctrl.state.phase, C.PHASE.READY);
  }
  assert.strictEqual(accepted, 10);
  assert.strictEqual(ctrl.state.cells.length, 16);
  assert.strictEqual(board.isValidCells(ctrl.state.cells), true);
  assert.ok(ctrl.state.score >= 0);
  assert.deepStrictEqual(networkCalls(), []);
  ctrl.destroy();
});

test('无效滑动：不改盘、不扣分、不落盘、轻反馈 <=200ms', function () {
  freshStore(777);
  var page = newPage();
  var ctrl = new GameController(page);
  // 构造一个满盘且无相邻相等的盘面：四向皆无效。
  var full = [
    2, 4, 2, 4,
    4, 2, 4, 2,
    2, 4, 2, 4,
    4, 2, 4, 2
  ];
  ctrl.state.cells = full.slice();
  ctrl.state.score = 64;
  var beforeCells = full.slice();
  var writesBefore = calls.filter(function (c) { return c[0] === 'setStorageSync'; }).length;
  var result = ctrl.dispatch('left');
  assert.strictEqual(result, false);
  assert.deepStrictEqual(ctrl.state.cells, beforeCells, '盘面不得改变');
  assert.strictEqual(ctrl.state.score, 64, '分数不得改变');
  assert.strictEqual(ctrl.shake, true, '应触发轻反馈');
  var writesAfter = calls.filter(function (c) { return c[0] === 'setStorageSync'; }).length;
  assert.strictEqual(writesAfter, writesBefore, '无效滑动不得落盘');
  var shakeTimers = pending().filter(function (t) { return t.ms <= 200 && t.ms > 0; });
  assert.ok(shakeTimers.length >= 1, '应存在 <=200ms 的反馈定时器');
  flush();
  assert.strictEqual(ctrl.shake, false, '反馈应在规定时长后结束');
  ctrl.destroy();
});

test('动画中切后台 onHide：先提交再落盘，前后台进度一致', function () {
  freshStore(888);
  var page = newPage();
  var ctrl = new GameController(page);
  ctrl.state.cells = [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  ctrl.state.score = 0;
  var accepted = ctrl.dispatch('left');
  assert.strictEqual(accepted, true);
  assert.strictEqual(ctrl.state.phase, C.PHASE.MOVING, '滑动后应处于 MOVING');
  ctrl.onHide(); // 动画未结束时切后台
  assert.notStrictEqual(ctrl.state.phase, C.PHASE.MOVING, 'onHide 必须完成提交');
  assert.strictEqual(ctrl.state.cells.length, 16);
  var saved = store[K.SESSION];
  assert.ok(saved, 'onHide 必须落盘');
  assert.deepStrictEqual(saved.cells, ctrl.state.cells, '落盘盘面须与内存一致');
  assert.strictEqual(saved.score, ctrl.state.score, '落盘分数须与内存一致');
  flush(); // 提交定时器已被 onHide 清除，flush 不应再改变状态
  assert.notStrictEqual(ctrl.state.phase, C.PHASE.MOVING);
  ctrl.destroy();
});

test('存储写满降级：session 写入失败时仍保住最高分、不抛错', function () {
  freshStore();
  var originalSet = global.wx.setStorageSync;
  global.wx.setStorageSync = function (k, v) {
    if (k === K.SESSION) throw new Error('QUOTA_EXCEEDED');
    return originalSet(k, v);
  };
  try {
    var session = stateCore.toSession(stateCore.createNewGame(1, 500, null));
    var ok = storage.saveSession(session, 321);
    assert.strictEqual(ok, false, 'session 写入失败应返回 false');
    assert.strictEqual(store[K.BEST], 321, '降级路径必须写入 best');
    assert.strictEqual(store[K.SESSION], undefined, 'session 确实未写入');
  } finally {
    global.wx.setStorageSync = originalSet;
  }
});

test('快照校验：脏数据被拒绝，best 不被低于当前分数覆盖', function () {
  var valid = stateCore.toSession(stateCore.createNewGame(5, 10, null));
  assert.strictEqual(stateCore.isValidSession(valid), true);
  var bad = [
    Object.assign({}, valid, { cells: [3].concat(valid.cells.slice(1)) }),
    Object.assign({}, valid, { cells: valid.cells.slice(1) }),
    Object.assign({}, valid, { rngState: 0x100000000 }),
    Object.assign({}, valid, { score: NaN }),
    Object.assign({}, valid, { v: 2 })
  ];
  bad.forEach(function (s) {
    assert.strictEqual(stateCore.isValidSession(s), false);
    assert.strictEqual(stateCore.restoreGame(s, 0, null), null);
  });
  var restored = stateCore.restoreGame(valid, 0, null);
  assert.ok(restored);
  assert.strictEqual(restored.score, 0);
  assert.strictEqual(restored.best, 0);
  var high = Object.assign({}, valid, { score: 999 });
  assert.strictEqual(stateCore.restoreGame(high, 100, null).best, 999, 'best 保底不低于当局分数');
});

test('胜负优先级：同时满足 2048 与满盘无路时判胜', function () {
  var cells = [
    2048, 4, 2, 4,
    4, 2, 4, 2,
    2, 4, 2, 4,
    4, 2, 4, 2
  ];
  assert.strictEqual(board.hasMoves(cells), false);
  assert.strictEqual(cells.indexOf(C.TARGET) !== -1, true);
  assert.strictEqual(engine.checkStatus(cells), C.PHASE.WON, '胜利优先于失败');
});

test('固定种子可复现：restart(seed) 与同种子新控制器开局一致', function () {
  freshStore(4321);
  var a = new GameController(newPage());
  var first = a.state.cells.slice();
  a.restart(4321);
  assert.deepStrictEqual(a.state.cells, first, '同种子 restart 盘面一致');
  freshStore(4321);
  var b = new GameController(newPage());
  assert.deepStrictEqual(b.state.cells, first, '同种子不同实例盘面一致');
  a.destroy();
  b.destroy();
});

test('getBest/getSession：异常存储值被清洗，非法快照回退', function () {
  freshStore();
  store[K.BEST] = -5;
  store[K.PREF] = { v: 1, muted: 'yes', tutorialDone: false };
  store[K.SESSION] = { v: 1, cells: new Array(16).fill(0), score: NaN };
  assert.strictEqual(storage.getBest(), 0);
  assert.deepStrictEqual(storage.getPref(), stateCore.defaultPref());
  assert.strictEqual(storage.getSession(), null);
});

// QA-DEF-001 回归（已修复）：胜利后冷启动必须恢复 WON 弹层与「继续挑战」入口。
test('QA-DEF-001 回归：胜利后冷启动恢复 WON，且可继续挑战', function () {
  var base = {
    phase: C.PHASE.READY,
    cells: [1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    score: 0, best: 0, won: false, keepPlaying: false,
    rngState: 12345, seed: 12345,
    pref: { v: 1, muted: false, tutorialDone: true }, pending: null
  };
  var out = stateCore.applyMove(base, 'left');
  assert.strictEqual(out.state.won, true);
  assert.strictEqual(out.nextPhase, C.PHASE.WON);
  var committed = stateCore.commitMove(out.state);
  assert.strictEqual(committed.phase, C.PHASE.WON);

  var session = stateCore.toSession(committed);
  assert.strictEqual(session.phase, C.PHASE.WON, '快照必须持久化 phase');
  var restored = stateCore.restoreGame(session, committed.best, committed.pref);
  assert.strictEqual(restored.won, true);
  assert.strictEqual(restored.phase, C.PHASE.WON, '冷启动后应重新展示胜利弹层');

  var continued = stateCore.continueGame(restored);
  assert.strictEqual(continued.phase, C.PHASE.READY);
  assert.strictEqual(continued.keepPlaying, true, '「继续挑战」入口应可用');
  var savedAfterContinue = stateCore.toSession(continued);
  assert.strictEqual(stateCore.restoreGame(savedAfterContinue, 0, null).phase, C.PHASE.READY,
    '继续挑战后再次冷启动不应再弹胜利层');

  // 兼容旧快照：v1 且无 phase 字段时仍由 won/keepPlaying 推导为 WON。
  var legacy = Object.assign({}, session);
  delete legacy.phase;
  assert.strictEqual(stateCore.restoreGame(legacy, 0, null).phase, C.PHASE.WON);

  // 区分用例：phase 存在但与 won 冲突时，未继续挑战的胜利仍须恢复 WON。
  var conflicting = Object.assign({}, session, { phase: C.PHASE.READY });
  assert.strictEqual(stateCore.restoreGame(conflicting, 0, null).phase, C.PHASE.WON,
    'phase=READY 但 won=true 且 keepPlaying=false，仍须恢复胜利弹层');
});

// QA-DEF-002 回归（已修复）：胜利→继续挑战→失败→冷启动，不得丢失失败终局态。
// 根因：restoredPhase 的 LOST 判定曾带 !session.won，而 continueGame 永久保留 won=true。
test('QA-DEF-002 回归：胜利→继续挑战→失败→冷启动仍显示 LOST', function () {
  var base = { phase: C.PHASE.READY,
    cells: [1024,1024,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    score: 0, best: 0, won: false, keepPlaying: false,
    rngState: 12345, seed: 12345,
    pref: { v: 1, muted: false, tutorialDone: true }, pending: null };
  var won = stateCore.commitMove(stateCore.applyMove(base, 'left').state);
  var continued = stateCore.continueGame(won);
  var lost = Object.assign({}, continued, {
    cells: [16,2,4,2,2,4,8,4,4,8,16,8,8,4,2,4],
    phase: C.PHASE.LOST, won: true });
  var session = stateCore.toSession(lost);
  assert.strictEqual(session.phase, C.PHASE.LOST, 'LOST 必须落盘');
  var restored = stateCore.restoreGame(session, lost.best, lost.pref);
  assert.strictEqual(restored.phase, C.PHASE.LOST, '继续挑战后失败，冷启动须恢复失败弹层');
});

// QA-DEF-002 回归：MOVING 期 toSession 把 phase 归一化为 READY，动画期进程死亡时
// 必须靠 hasMoves 兜底恢复 LOST，不能回到 READY 死盘。
test('QA-DEF-002 回归：动画期崩溃（phase 落盘 READY + 无路可走）仍恢复 LOST', function () {
  var dead = [16,2,4,2, 2,4,8,4, 4,8,16,8, 8,2,4,2];
  assert.strictEqual(board.hasMoves(dead), false, '盘面应无路可走');
  var moving = {
    phase: C.PHASE.MOVING,
    cells: dead.slice(),
    score: 100,
    best: 100,
    won: false,
    keepPlaying: false,
    rngState: 12345,
    seed: 12345,
    pref: { v: 1, muted: false, tutorialDone: true },
    pending: { nextPhase: C.PHASE.LOST, won: false }
  };
  var session = stateCore.toSession(moving);
  assert.strictEqual(session.phase, C.PHASE.READY, 'MOVING 落盘须归一化为 READY');
  var restored = stateCore.restoreGame(session, moving.best, moving.pref);
  assert.strictEqual(restored.phase, C.PHASE.LOST, '动画期进程死亡后冷启动须兜底恢复失败弹层');
});

console.log('  -> ' + passed + ' passed, ' + failed + ' failed');
if (failed > 0) process.exitCode = 1;
