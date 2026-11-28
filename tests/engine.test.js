'use strict';
// 直接 node tests/engine.test.js 运行，零外部依赖。
var assert = require('assert');
var C = require('../core/constants');
var board = require('../core/board');
var engine = require('../core/engine');
var shapes = require('../core/shapes');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}
function empty() { return board.createEmptyBoard(); }
function full() {
  var cells = empty();
  for (var i = 0; i < C.CELL_COUNT; i++) cells[i] = 'square';
  return cells;
}
function mkState(cells, tray, overrides) {
  var base = {
    phase: C.PHASE.READY,
    cells: cells.slice(),
    tray: tray.slice(),
    score: 0,
    best: 0,
    rngState: 12345,
    seed: 12345,
    pref: { v: 1, muted: false, tutorialDone: false },
    pending: null
  };
  return Object.assign(base, overrides || {});
}
function checkerboard() {
  var cells = full();
  for (var r = 0; r < C.SIZE; r++) {
    for (var c = 0; c < C.SIZE; c++) {
      if ((r + c) % 2 === 1) cells[r * C.SIZE + c] = 0;
    }
  }
  return cells;
}

console.log('engine.test.js');

test('放置得分 = 格数 × 1', function () {
  var s = mkState(empty(), ['dot', null, null]);
  var out = engine.applyPlacement(s, 0, 0, 0);
  assert.strictEqual(out.accepted, true);
  assert.strictEqual(out.result.placeScore, 1);
  assert.strictEqual(out.result.lineCount, 0);
  assert.strictEqual(out.result.gained, 1);
  assert.strictEqual(out.state.score, 1);
});

test('非法槽位（越界索引 / 空槽）reason=invalid_slot', function () {
  var s = mkState(empty(), ['dot', null, null]);
  assert.strictEqual(engine.applyPlacement(s, 3, 0, 0).reason, 'invalid_slot');
  assert.strictEqual(engine.applyPlacement(s, -1, 0, 0).reason, 'invalid_slot');
  assert.strictEqual(engine.applyPlacement(s, 1, 0, 0).reason, 'invalid_slot');
});

test('非法落点（越界 / 重叠）reason=invalid_place 且状态不变', function () {
  var s = mkState(empty(), ['h2', null, null]);
  var out = engine.applyPlacement(s, 0, 9, 9);
  assert.strictEqual(out.reason, 'invalid_place');
  assert.strictEqual(out.state, s);
  var cells = empty();
  cells[0] = 'square';
  var overlap = engine.applyPlacement(mkState(cells, ['dot', null, null]), 0, 0, 0);
  assert.strictEqual(overlap.reason, 'invalid_place');
});

test('动画期输入锁 reason=locked', function () {
  var s = mkState(empty(), ['dot', null, null], { phase: C.PHASE.ANIMATING });
  var out = engine.applyPlacement(s, 0, 0, 0);
  assert.strictEqual(out.accepted, false);
  assert.strictEqual(out.reason, 'locked');
  assert.strictEqual(out.state, s);
});

test('单行消除 k=1：10 分 + 放置 1 分', function () {
  var cells = empty();
  for (var c = 0; c < 9; c++) cells[9 * C.SIZE + c] = 'square';
  var out = engine.applyPlacement(mkState(cells, ['dot', null, null]), 0, 9, 9);
  assert.strictEqual(out.result.lineCount, 1);
  assert.deepStrictEqual(out.result.lines, { rows: [9], cols: [] });
  assert.strictEqual(out.result.clearScore, 10);
  assert.strictEqual(out.result.gained, 11);
  assert.strictEqual(out.state.cells[9 * C.SIZE + 8], 0, '整行已清除');
});

test('双行同消 k=2：30 分', function () {
  var cells = empty();
  var i;
  for (i = 0; i < 9; i++) cells[9 * C.SIZE + i] = 'square';
  for (i = 0; i < 9; i++) cells[i * C.SIZE + 9] = 'square';
  var out = engine.applyPlacement(mkState(cells, ['dot', null, null]), 0, 9, 9);
  assert.strictEqual(out.result.lineCount, 2);
  assert.strictEqual(out.result.clearScore, 30);
  assert.strictEqual(out.result.gained, 31);
});

test('三行同消 k=3：60 分', function () {
  var cells = empty();
  var i;
  for (i = 0; i < 9; i++) {
    cells[8 * C.SIZE + i] = 'square';
    cells[9 * C.SIZE + i] = 'square';
  }
  for (i = 0; i < 8; i++) cells[i * C.SIZE + 9] = 'square';
  var out = engine.applyPlacement(mkState(cells, ['v2', null, null]), 0, 8, 9);
  assert.strictEqual(out.result.lineCount, 3);
  assert.strictEqual(out.result.clearScore, 60);
  assert.strictEqual(out.result.gained, 62);
});

test('四行同消 k=4：100 分', function () {
  var cells = empty();
  var i;
  for (i = 0; i < 9; i++) {
    cells[7 * C.SIZE + i] = 'square';
    cells[8 * C.SIZE + i] = 'square';
    cells[9 * C.SIZE + i] = 'square';
  }
  for (i = 0; i < 7; i++) cells[i * C.SIZE + 9] = 'square';
  var out = engine.applyPlacement(mkState(cells, ['v3', null, null]), 0, 7, 9);
  assert.strictEqual(out.result.lineCount, 4);
  assert.strictEqual(out.result.clearScore, 100);
  assert.strictEqual(out.result.gained, 103);
});

test('clearScore 公式：k=0/1/2/3/4', function () {
  assert.strictEqual(C.clearScore(0), 0);
  assert.strictEqual(C.clearScore(1), 10);
  assert.strictEqual(C.clearScore(2), 30);
  assert.strictEqual(C.clearScore(3), 60);
  assert.strictEqual(C.clearScore(4), 100);
});

test('三槽全空时补块：推进 rngState、补满 3 个合法形状', function () {
  var s = mkState(empty(), ['dot', null, null]);
  var out = engine.applyPlacement(s, 0, 0, 0);
  assert.strictEqual(out.result.refilled, true);
  assert.strictEqual(out.state.tray.length, 3);
  assert.ok(out.state.tray.every(shapes.isValidKey));
  assert.notStrictEqual(out.state.rngState, s.rngState);
  assert.strictEqual(out.state.seed, s.seed);
});

test('未用尽三槽时不补块、rngState 不变', function () {
  var s = mkState(empty(), ['dot', 'h2', null]);
  var out = engine.applyPlacement(s, 0, 0, 0);
  assert.strictEqual(out.result.refilled, false);
  assert.strictEqual(out.state.tray[0], null);
  assert.strictEqual(out.state.tray[1], 'h2');
  assert.strictEqual(out.state.rngState, s.rngState);
});

test('无解判定：孤立空格 + 横条 -> OVER', function () {
  var cells = checkerboard();
  var s = mkState(cells, ['dot', 'h2', 'h2']);
  var out = engine.applyPlacement(s, 0, 0, 1);
  assert.strictEqual(out.accepted, true);
  assert.strictEqual(out.result.lineCount, 0);
  assert.strictEqual(out.state.pending.nextPhase, C.PHASE.OVER);
  assert.strictEqual(engine.commitPlacement(out.state).phase, C.PHASE.OVER);
});

test('仍有合法落点 -> READY', function () {
  var cells = checkerboard();
  var s = mkState(cells, ['dot', 'dot', 'dot']);
  var out = engine.applyPlacement(s, 0, 0, 1);
  assert.strictEqual(out.state.pending.nextPhase, C.PHASE.READY);
});

test('放置后进入 ANIMATING，pending 记录下一相位与 best 更新', function () {
  var s = mkState(empty(), ['dot', null, null], { best: 0 });
  var out = engine.applyPlacement(s, 0, 0, 0);
  assert.strictEqual(out.state.phase, C.PHASE.ANIMATING);
  assert.strictEqual(out.state.pending.nextPhase, C.PHASE.READY);
  assert.strictEqual(out.state.best, 1);
  assert.ok(out.state.best >= out.state.score);
});

test('commitPlacement：ANIMATING -> READY 并清空 pending', function () {
  var s = mkState(empty(), ['dot', null, null]);
  var moving = engine.applyPlacement(s, 0, 0, 0).state;
  var done = engine.commitPlacement(moving);
  assert.strictEqual(done.phase, C.PHASE.READY);
  assert.strictEqual(done.pending, null);
  assert.deepStrictEqual(done.cells, moving.cells);
  assert.strictEqual(engine.commitPlacement(done), done, '非 ANIMATING 不变');
});

test('commitPlacement：ANIMATING -> OVER', function () {
  var s = mkState(checkerboard(), ['dot', 'h2', 'h2']);
  var moving = engine.applyPlacement(s, 0, 0, 1).state;
  assert.strictEqual(engine.commitPlacement(moving).phase, C.PHASE.OVER);
});

test('applyPlacement 为纯函数：原 state 与 cells 不被修改', function () {
  var s = mkState(empty(), ['h2', null, null]);
  var beforeCells = s.cells.slice();
  var beforeTray = s.tray.slice();
  var out = engine.applyPlacement(s, 0, 0, 0);
  assert.deepStrictEqual(s.cells, beforeCells);
  assert.deepStrictEqual(s.tray, beforeTray);
  assert.strictEqual(s.phase, C.PHASE.READY);
  assert.notStrictEqual(out.state.cells, s.cells);
});

test('result 携带消除动画所需的行列与索引数据', function () {
  var cells = empty();
  var i;
  for (i = 0; i < 9; i++) cells[9 * C.SIZE + i] = 'square';
  for (i = 0; i < 9; i++) cells[i * C.SIZE + 9] = 'square';
  var out = engine.applyPlacement(mkState(cells, ['dot', null, null]), 0, 9, 9);
  assert.deepStrictEqual(out.result.placedIndices, [99]);
  assert.strictEqual(out.result.placedCount, 1);
  assert.deepStrictEqual(out.result.lines, { rows: [9], cols: [9] });
  assert.strictEqual(out.result.clearedIndices.length, 19);
});

console.log('  -> ' + passed + ' passed');
