'use strict';
// 直接 node tests/engine.test.js 运行，零外部依赖。
var assert = require('assert');
var engine = require('../core/engine');
var board = require('../core/board');
var rngLib = require('../core/rng');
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
var E = [0, 0, 0, 0];
function row4(r) { return rows(r, E, E, E); }

console.log('engine.test.js');

test('方向线按边缘向内排列', function () {
  assert.deepStrictEqual(engine.LINES.left[0], [0, 1, 2, 3]);
  assert.deepStrictEqual(engine.LINES.right[0], [3, 2, 1, 0]);
  assert.deepStrictEqual(engine.LINES.up[0], [0, 4, 8, 12]);
  assert.deepStrictEqual(engine.LINES.down[0], [12, 8, 4, 0]);
});

test('合并 [2,2,2,2] -> [4,4,0,0]，gained=8', function () {
  var r = engine.move(row4([2, 2, 2, 2]), 'left');
  assert.deepStrictEqual(r.cells.slice(0, 4), [4, 4, 0, 0]);
  assert.strictEqual(r.gained, 8);
  assert.strictEqual(r.moved, true);
  assert.strictEqual(r.merges.length, 2);
});

test('合并 [4,4,8,0] -> [8,8,0,0]，gained=8', function () {
  var r = engine.move(row4([4, 4, 8, 0]), 'left');
  assert.deepStrictEqual(r.cells.slice(0, 4), [8, 8, 0, 0]);
  assert.strictEqual(r.gained, 8);
});

test('隔空合并 [2,0,2,0] -> [4,0,0,0]', function () {
  var r = engine.move(row4([2, 0, 2, 0]), 'left');
  assert.deepStrictEqual(r.cells.slice(0, 4), [4, 0, 0, 0]);
  assert.strictEqual(r.gained, 4);
});

test('每块每步最多合并一次：[2,2,4,0] -> [4,4,0,0]', function () {
  var r = engine.move(row4([2, 2, 4, 0]), 'left');
  assert.deepStrictEqual(r.cells.slice(0, 4), [4, 4, 0, 0]);
  assert.strictEqual(r.gained, 4); // 仅 2+2 合并一次；4 不再参与本步合并
});

test('向右滑动压紧到右侧', function () {
  var r = engine.move(row4([2, 0, 2, 0]), 'right');
  assert.deepStrictEqual(r.cells.slice(0, 4), [0, 0, 0, 4]);
});

test('向上滑动压紧到顶部（纵向）', function () {
  var cells = rows([2, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]);
  var r = engine.move(cells, 'up');
  assert.deepStrictEqual([cells[0], cells[4], cells[8], cells[12]], [2, 2, 4, 4]);
  assert.deepStrictEqual([r.cells[0], r.cells[4], r.cells[8], r.cells[12]], [4, 8, 0, 0]);
});

test('向下滑动压紧到底部（纵向）', function () {
  var cells = rows([2, 0, 0, 0], [2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  var r = engine.move(cells, 'down');
  assert.deepStrictEqual([r.cells[0], r.cells[4], r.cells[8], r.cells[12]], [0, 0, 0, 4]);
});

test('无效滑动：moved=false 且不消耗随机数', function () {
  var cells = row4([2, 4, 8, 16]);
  var calls = 0;
  var fake = { next: function () { calls++; return 0.5; } };
  var r = engine.move(cells, 'left', fake);
  assert.strictEqual(r.moved, false);
  assert.strictEqual(r.gained, 0);
  assert.strictEqual(r.spawned, null);
  assert.strictEqual(calls, 0, '无效滑动不应生成新块');
});

test('有效滑动恰好消耗两次 next()（选位 + 定值）', function () {
  var calls = 0;
  var fake = { next: function () { calls++; return 0.5; } };
  engine.move(row4([0, 2, 0, 0]), 'left', fake);
  assert.strictEqual(calls, 2);
});

test('mulberry32 同种子序列完全一致且状态可恢复', function () {
  var a = rngLib.createRng(12345);
  var b = rngLib.createRng(12345);
  var i;
  for (i = 0; i < 20; i++) assert.strictEqual(a.next(), b.next());
  a.next(); a.next();
  var saved = a.getState();
  b.setState(saved);
  assert.strictEqual(a.next(), b.next());
});

test('生成顺序固定：先空位索引再 2/4', function () {
  var cells = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var seq = [0.0, 0.99];
  var k = 0;
  var fake = { next: function () { return seq[k++]; } };
  var s = board.spawnTile(cells, fake);
  assert.strictEqual(s.index, 0);  // 第一次 next 决定索引
  assert.strictEqual(s.value, 2);  // 第二次 next=0.99 >= 0.1 -> 2
  assert.strictEqual(cells[0], 2);
});

test('hasMoves：有空位/相邻相等为真，紧凑棋盘为假', function () {
  assert.strictEqual(board.hasMoves(rows([2, 4, 8, 16], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0])), true);
  assert.strictEqual(board.hasMoves(rows([2, 2, 8, 16], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 8])), true);
  assert.strictEqual(board.hasMoves(rows([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2])), false);
});

test('checkStatus：优先胜利，其次失败', function () {
  var won = row4([2048, 0, 0, 0]);
  assert.strictEqual(engine.checkStatus(won), C.PHASE.WON);
  var lost = rows([2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]);
  assert.strictEqual(engine.checkStatus(lost), C.PHASE.LOST);
  assert.strictEqual(engine.checkStatus(board.createEmptyBoard()), null);
});

test('得分按合并后的值累加', function () {
  var r = engine.move(row4([8, 8, 16, 0]), 'left');
  assert.deepStrictEqual(r.cells.slice(0, 4), [16, 16, 0, 0]);
  assert.strictEqual(r.gained, 16);
});

test('trace 按结果块记录 from/to，merges 单独标注合并位置', function () {
  var r = engine.move(row4([2, 0, 2, 0]), 'left');
  assert.strictEqual(r.trace.length, 1); // 合并后的结果块只有一条轨迹
  assert.strictEqual(r.trace[0].from, 0);
  assert.strictEqual(r.trace[0].to, 0);
  assert.strictEqual(r.merges.length, 1);
  assert.strictEqual(r.merges[0].index, 0);
  assert.strictEqual(r.merges[0].value, 4);

  var shifted = engine.move(row4([0, 2, 0, 0]), 'left');
  assert.strictEqual(shifted.trace.length, 1);
  assert.strictEqual(shifted.trace[0].from, 1);
  assert.strictEqual(shifted.trace[0].to, 0);
  assert.strictEqual(shifted.merges.length, 0);
});

console.log('  -> ' + passed + ' passed');
