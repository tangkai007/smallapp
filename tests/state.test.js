'use strict';
// 直接 node tests/state.test.js 运行，零外部依赖。
var assert = require('assert');
var C = require('../core/constants');
var board = require('../core/board');
var stateCore = require('../core/state');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}
function findFirstMove(state) {
  for (var s = 0; s < C.TRAY_SIZE; s++) {
    if (!state.tray[s]) continue;
    for (var r = 0; r < C.SIZE; r++) {
      for (var c = 0; c < C.SIZE; c++) {
        if (board.canPlace(state.cells, state.tray[s], r, c).ok) return { slot: s, r: r, c: c };
      }
    }
  }
  return null;
}

console.log('state.test.js');

test('defaultPref / isValidPref', function () {
  assert.deepStrictEqual(stateCore.defaultPref(), { v: 1, muted: false, tutorialDone: false });
  assert.strictEqual(stateCore.isValidPref({ v: 1, muted: true, tutorialDone: false }), true);
  assert.strictEqual(stateCore.isValidPref({ v: 1, muted: 'yes', tutorialDone: false }), false);
  assert.strictEqual(stateCore.isValidPref({ v: 2, muted: false, tutorialDone: false }), false);
  assert.strictEqual(stateCore.isValidPref(null), false);
});

test('sanitizeBest 清洗负数 / 小数 / NaN', function () {
  assert.strictEqual(stateCore.sanitizeBest(-5), 0);
  assert.strictEqual(stateCore.sanitizeBest(12.9), 12);
  assert.strictEqual(stateCore.sanitizeBest(NaN), 0);
  assert.strictEqual(stateCore.sanitizeBest(300), 300);
});

test('createNewGame：空盘 100 格、3 个形状、0 分、seed 归一', function () {
  var s = stateCore.createNewGame(777, 300, null);
  assert.strictEqual(s.phase, C.PHASE.READY);
  assert.strictEqual(s.cells.length, 100);
  assert.ok(s.cells.every(function (v) { return v === 0; }));
  assert.strictEqual(s.tray.length, 3);
  assert.ok(s.tray.every(function (v) { return v !== null; }));
  assert.strictEqual(s.score, 0);
  assert.strictEqual(s.best, 300);
  assert.strictEqual(s.seed, 777);
  assert.deepStrictEqual(s.pref, stateCore.defaultPref());
});

test('同 seed 完全复现（tray 与 rngState）', function () {
  var a = stateCore.createNewGame(42, 0, null);
  var b = stateCore.createNewGame(42, 0, null);
  assert.deepStrictEqual(a.tray, b.tray);
  assert.strictEqual(a.rngState, b.rngState);
  assert.deepStrictEqual(a.cells, b.cells);
});

test('不同 seed 产生多种开局', function () {
  var seen = {};
  for (var i = 0; i < 16; i++) {
    var s = stateCore.createNewGame(1000 + i, 0, null);
    seen[s.tray.join(',')] = true;
  }
  assert.ok(Object.keys(seen).length > 1);
});

test('isValidSession 接受合法 toSession 快照', function () {
  var s = stateCore.createNewGame(5, 10, null);
  var session = stateCore.toSession(s);
  assert.strictEqual(stateCore.isValidSession(session), true);
  assert.strictEqual(session.v, 1);
  assert.strictEqual(session.phase, C.PHASE.READY);
  assert.strictEqual(session.cells.length, 100);
  assert.strictEqual(session.tray.length, 3);
});

test('isValidSession 拒绝各类脏快照', function () {
  var valid = stateCore.toSession(stateCore.createNewGame(5, 10, null));
  var bad = [
    null,
    { v: 2, cells: new Array(100).fill(0) },
    Object.assign({}, valid, { phase: 'MOVING' }),
    Object.assign({}, valid, { cells: new Array(99).fill(0) }),
    Object.assign({}, valid, { cells: [3].concat(valid.cells.slice(1)) }),
    Object.assign({}, valid, { tray: [null, null] }),
    Object.assign({}, valid, { tray: [0, null, null] }),
    Object.assign({}, valid, { score: -1 }),
    Object.assign({}, valid, { best: NaN }),
    Object.assign({}, valid, { rngState: 0x100000000 }),
    Object.assign({}, valid, { seed: -1 })
  ];
  bad.forEach(function (s) {
    assert.strictEqual(stateCore.isValidSession(s), false);
    assert.strictEqual(stateCore.restoreGame(s, 0, null), null);
  });
});

test('restoreGame 还原快照全部字段', function () {
  var s = stateCore.createNewGame(2026, 50, null);
  var moving = stateCore.applyPlacement(s, 0, 0, 0).state;
  var session = stateCore.toSession(moving);
  var restored = stateCore.restoreGame(session, moving.best, moving.pref);
  assert.ok(restored);
  assert.deepStrictEqual(restored.cells, session.cells);
  assert.deepStrictEqual(restored.tray, session.tray);
  assert.strictEqual(restored.score, session.score);
  assert.strictEqual(restored.rngState, session.rngState);
  assert.strictEqual(restored.seed, session.seed);
  assert.strictEqual(restored.phase, C.PHASE.READY);
  assert.deepStrictEqual(restored.pref, session.pref ? session.pref : stateCore.defaultPref());
});

test('快照回滚：ANIMATING 落盘归一为 READY 且与 commit 后一致', function () {
  var s = stateCore.createNewGame(2026, 50, null);
  var moving = stateCore.applyPlacement(s, 0, 0, 0).state;
  var session = stateCore.toSession(moving);
  assert.strictEqual(session.phase, C.PHASE.READY, '动画中间态不落盘');
  var restored = stateCore.restoreGame(session, moving.best, moving.pref);
  var committed = stateCore.commitPlacement(moving);
  assert.deepStrictEqual(restored.cells, committed.cells);
  assert.deepStrictEqual(restored.tray, committed.tray);
  assert.strictEqual(restored.score, committed.score);
  assert.strictEqual(restored.rngState, committed.rngState);
  assert.strictEqual(restored.pending, null);
});

test('快照恢复后继续走同一序列（确定性）', function () {
  var s = stateCore.createNewGame(2026, 50, null);
  var committed = stateCore.commitPlacement(stateCore.applyPlacement(s, 0, 0, 0).state);
  var restored = stateCore.restoreGame(stateCore.toSession(committed), committed.best, committed.pref);
  var move = findFirstMove(committed);
  assert.ok(move, '应存在合法落点');
  var a = stateCore.applyPlacement(committed, move.slot, move.r, move.c);
  var b = stateCore.applyPlacement(restored, move.slot, move.r, move.c);
  assert.deepStrictEqual(a.state.cells, b.state.cells);
  assert.strictEqual(a.state.score, b.state.score);
  assert.strictEqual(a.state.rngState, b.state.rngState);
});

test('toSession：OVER 保留以便冷启动还原结算层', function () {
  var s = stateCore.createNewGame(1, 0, null);
  s.phase = C.PHASE.OVER;
  var session = stateCore.toSession(s);
  assert.strictEqual(session.phase, C.PHASE.OVER);
  assert.strictEqual(stateCore.restoreGame(session, 0, null).phase, C.PHASE.OVER);
});

test('restoreGame 以 hasAnyPlacement 兜底死盘 -> OVER', function () {
  var s = stateCore.createNewGame(1, 0, null);
  s.cells = new Array(100).fill('square');
  s.tray = ['h2', 'h3', 'v3'];
  var session = stateCore.toSession(s); // phase=READY
  assert.strictEqual(stateCore.restoredPhase(session), C.PHASE.OVER);
  assert.strictEqual(stateCore.restoreGame(session, 0, null).phase, C.PHASE.OVER);
});

test('restoreGame：best 不低于快照 best、传入 best 与当局分数', function () {
  var s = stateCore.createNewGame(5, 500, null);
  s.score = 300;
  var session = stateCore.toSession(s);
  assert.strictEqual(stateCore.restoreGame(session, 100, null).best, 500);
  var high = Object.assign({}, session, { score: 999 });
  assert.strictEqual(stateCore.restoreGame(high, 100, null).best, 999);
});

console.log('  -> ' + passed + ' passed');
