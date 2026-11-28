'use strict';
// 直接 node tests/state.test.js 运行，零外部依赖。
var assert = require('assert');
var fs = require('fs');
var path = require('path');
var stateCore = require('../core/state');
var engine = require('../core/engine');
var C = require('../core/constants');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}
function rows(r0, r1, r2, r3) {
  return [].concat(r0, r1, r2, r3);
}
function mk(cells, overrides) {
  var base = {
    phase: C.PHASE.READY,
    cells: cells.slice(),
    score: 0,
    best: 0,
    won: false,
    keepPlaying: false,
    rngState: 12345,
    seed: 12345,
    pref: { v: 1, muted: false, tutorialDone: false },
    pending: null
  };
  return Object.assign(base, overrides || {});
}

console.log('state.test.js');

test('新局：2 块、0 分、READY、默认 pref', function () {
  var s = stateCore.createNewGame(777, 300, null);
  assert.strictEqual(s.cells.filter(function (v) { return v > 0; }).length, 2);
  assert.strictEqual(s.score, 0);
  assert.strictEqual(s.phase, C.PHASE.READY);
  assert.strictEqual(s.best, 300);
  assert.deepStrictEqual(s.pref, { v: 1, muted: false, tutorialDone: false });
});

test('同 seed 生成完全相同的开局', function () {
  var a = stateCore.createNewGame(42, 0, null);
  var b = stateCore.createNewGame(42, 0, null);
  assert.deepStrictEqual(a.cells, b.cells);
  assert.strictEqual(a.rngState, b.rngState);
});

test('不同 seed 通常产生不同开局（可复玩性）', function () {
  var seen = {};
  var different = 0;
  for (var i = 0; i < 12; i++) {
    var s = stateCore.createNewGame(1000 + i, 0, null);
    seen[s.cells.join(',')] = true;
  }
  different = Object.keys(seen).length;
  assert.ok(different > 1, '12 个种子应产生多种盘面');
});

test('无效滑动：不accepted、不落盘、不改状态', function () {
  var s = mk(rows([2, 4, 8, 16], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 8]));
  var out = stateCore.applyMove(s, 'left');
  assert.strictEqual(out.accepted, false);
  assert.strictEqual(out.reason, 'invalid');
  assert.strictEqual(out.state, s);
  assert.strictEqual(s.rngState, 12345);
});

test('有效滑动：READY -> MOVING，分数与 best 更新', function () {
  var s = mk(rows([2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]), { best: 0 });
  var out = stateCore.applyMove(s, 'left');
  assert.strictEqual(out.accepted, true);
  assert.strictEqual(out.state.phase, C.PHASE.MOVING);
  assert.strictEqual(out.state.score, 4);
  assert.strictEqual(out.state.best, 4);
  assert.strictEqual(out.newRecord, true);
  assert.notStrictEqual(out.state.rngState, s.rngState);
  assert.strictEqual(out.state.pending.nextPhase, C.PHASE.READY);
  assert.strictEqual(s.phase, C.PHASE.READY, '原状态不被修改');
});

test('动画期输入锁：MOVING 时再次滑动被丢弃', function () {
  var s = mk(rows([2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]));
  var moving = stateCore.applyMove(s, 'left').state;
  var out = stateCore.applyMove(moving, 'right');
  assert.strictEqual(out.accepted, false);
  assert.strictEqual(out.reason, 'locked');
});

test('commitMove 从 MOVING 回到 READY 并清空 pending', function () {
  var s = mk(rows([2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]));
  var committed = stateCore.commitMove(stateCore.applyMove(s, 'left').state);
  assert.strictEqual(committed.phase, C.PHASE.READY);
  assert.strictEqual(committed.pending, null);
});

test('胜利判定：合成 2048 后 pending 为 WON', function () {
  var s = mk(rows([1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]));
  var out = stateCore.applyMove(s, 'left');
  assert.strictEqual(out.nextPhase, C.PHASE.WON);
  assert.strictEqual(out.state.won, true);
  var committed = stateCore.commitMove(out.state);
  assert.strictEqual(committed.phase, C.PHASE.WON);
});

test('失败判定：填满后无相邻可合并 -> LOST', function () {
  var cells = rows(
    [16, 2, 4, 2],
    [2, 4, 8, 4],
    [4, 8, 16, 8],
    [8, 0, 32, 64]
  );
  var s = mk(cells);
  var out = stateCore.applyMove(s, 'left');
  assert.strictEqual(out.accepted, true);
  assert.strictEqual(out.nextPhase, C.PHASE.LOST);
});

test('继续挑战：WON -> READY 且 keepPlaying=true', function () {
  var s = mk(rows([1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]));
  var won = stateCore.commitMove(stateCore.applyMove(s, 'left').state);
  var continued = stateCore.continueGame(won);
  assert.strictEqual(continued.phase, C.PHASE.READY);
  assert.strictEqual(continued.keepPlaying, true);
  assert.strictEqual(stateCore.continueGame(continued), continued, '非 WON 不再变化');
});

test('keepPlaying 时合成 2048 不弹胜利层', function () {
  var s = mk(rows([1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]),
    { keepPlaying: true, won: true });
  var out = stateCore.applyMove(s, 'left');
  assert.strictEqual(out.nextPhase, C.PHASE.READY);
});

test('session 序列化/恢复后走同样的下一步', function () {
  var s = stateCore.createNewGame(2026, 50, null);
  var once = stateCore.commitMove(stateCore.applyMove(s, 'left').state);
  var session = stateCore.toSession(once);
  var restored = stateCore.restoreGame(session, once.best, once.pref);
  assert.ok(restored, '合法快照应恢复成功');
  assert.deepStrictEqual(restored.cells, once.cells);
  assert.strictEqual(restored.score, once.score);
  assert.strictEqual(restored.rngState, once.rngState);
  assert.strictEqual(restored.seed, once.seed);
  assert.strictEqual(restored.phase, C.PHASE.READY);

  var a = stateCore.applyMove(once, 'down');
  var b = stateCore.applyMove(restored, 'down');
  assert.ok(a.accepted, '原状态应可继续滑动');
  assert.ok(b.accepted, '恢复状态应可继续滑动');
  assert.deepStrictEqual(a.state.cells, b.state.cells);
  assert.strictEqual(a.state.score, b.state.score);
});

test('非法快照冷启动被拒绝 -> 新局', function () {
  var bad = [
    null,
    { v: 2, cells: new Array(16).fill(0) },
    { v: 1, cells: new Array(15).fill(0) },
    { v: 1, cells: [3].concat(new Array(15).fill(0)) },
    { v: 1, cells: new Array(16).fill(0), score: -1 },
    { v: 1, cells: new Array(16).fill(0), score: 0, won: false, keepPlaying: false, rngState: -1, seed: 1 }
  ];
  bad.forEach(function (s) {
    assert.strictEqual(stateCore.isValidSession(s), false);
    assert.strictEqual(stateCore.restoreGame(s, 0, null), null);
  });
});

test('pref 校验与 best 清洗', function () {
  assert.strictEqual(stateCore.isValidPref({ v: 1, muted: true, tutorialDone: false }), true);
  assert.strictEqual(stateCore.isValidPref({ v: 1, muted: 'yes', tutorialDone: false }), false);
  assert.strictEqual(stateCore.sanitizeBest(-5), 0);
  assert.strictEqual(stateCore.sanitizeBest(12.9), 12);
  assert.strictEqual(stateCore.sanitizeBest(NaN), 0);
});

test('零网络证据：core/ 源码不含设备 API / 网络 / 云 / 广告字样', function () {
  var names = ['constants.js', 'board.js', 'rng.js', 'engine.js', 'state.js'];
  var forbidden = [
    /\bwx\s*\./i, /\brequest\b/i, /\bcloud\b/i, /\bad\b/i,
    /https?:\/\//i, /网络/, /云开发/, /广告/
  ];
  names.forEach(function (name) {
    var src = fs.readFileSync(path.join(__dirname, '..', 'core', name), 'utf8');
    var code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    forbidden.forEach(function (re) {
      assert.strictEqual(re.test(code), false, name + ' 不应匹配 ' + re);
    });
  });
});

console.log('  -> ' + passed + ' passed');
