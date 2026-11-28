'use strict';
// 直接 node tests/board.test.js 运行，零外部依赖。
var assert = require('assert');
var C = require('../core/constants');
var board = require('../core/board');
var shapes = require('../core/shapes');
var rngLib = require('../core/rng');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}
function empty() { return board.createEmptyBoard(); }
function fillAll(cells, key) {
  for (var i = 0; i < C.CELL_COUNT; i++) cells[i] = key || 'square';
  return cells;
}

console.log('board.test.js');

test('空盘为 100 格且全为 0', function () {
  var cells = empty();
  assert.strictEqual(cells.length, 100);
  assert.ok(cells.every(function (v) { return v === 0; }));
});

test('isValidCells 接受合法形状 key 与空格', function () {
  var cells = empty();
  cells[0] = 'dot';
  cells[99] = 'z4';
  assert.strictEqual(board.isValidCells(cells), true);
});

test('isValidCells 拒绝长度错 / 未知 key / 负数 / 小数', function () {
  assert.strictEqual(board.isValidCells([]), false);
  assert.strictEqual(board.isValidCells(new Array(99).fill(0)), false);
  assert.strictEqual(board.isValidCells([3].concat(new Array(99).fill(0))), false);
  assert.strictEqual(board.isValidCells([-1].concat(new Array(99).fill(0))), false);
  assert.strictEqual(board.isValidCells([0.5].concat(new Array(99).fill(0))), false);
});

test('isValidTray / isTrayEmpty 校验三槽', function () {
  assert.strictEqual(board.isValidTray(['dot', null, 'h2']), true);
  assert.strictEqual(board.isValidTray(['dot', null]), false);
  assert.strictEqual(board.isValidTray(['dot', 0, null]), false);
  assert.strictEqual(board.isTrayEmpty([null, null, null]), true);
  assert.strictEqual(board.isTrayEmpty(['dot', null, null]), false);
});

test('canPlace 越界返回 ok=false 且不抛错', function () {
  var cells = empty();
  assert.strictEqual(board.canPlace(cells, 'h2', 0, 9).ok, false);
  assert.strictEqual(board.canPlace(cells, 'v2', 9, 0).ok, false);
  assert.strictEqual(board.canPlace(cells, 'dot', -1, 0).ok, false);
  assert.strictEqual(board.canPlace(cells, 'dot', 0, 0).ok, true);
});

test('canPlace 重叠返回 overlap', function () {
  var cells = empty();
  cells[0] = 'square';
  var res = board.canPlace(cells, 'h2', 0, 0);
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.reason, 'overlap');
});

test('canPlace 合法返回目标索引列表', function () {
  var res = board.canPlace(empty(), 'h2', 2, 3);
  assert.strictEqual(res.ok, true);
  assert.deepStrictEqual(res.indices, [23, 24]);
});

test('place 写入目标格且不修改传入数组', function () {
  var cells = empty();
  var res = board.place(cells, 'h2', 0, 0);
  assert.deepStrictEqual(res.placed, [0, 1]);
  assert.strictEqual(res.cells[0], 'h2');
  assert.strictEqual(res.cells[1], 'h2');
  assert.strictEqual(cells[0], 0, '原数组不变');
});

test('place 误调用非法落点时返回原盘 placed=[]', function () {
  var cells = fillAll(empty());
  var snapshot = cells.slice();
  var res = board.place(cells, 'dot', 0, 0);
  assert.deepStrictEqual(res.placed, []);
  assert.deepStrictEqual(res.cells, snapshot);
});

test('findFullLines 找到满行', function () {
  var cells = empty();
  for (var c = 0; c < C.SIZE; c++) cells[5 * C.SIZE + c] = 'square';
  assert.deepStrictEqual(board.findFullLines(cells), { rows: [5], cols: [] });
});

test('findFullLines 找到满列', function () {
  var cells = empty();
  for (var r = 0; r < C.SIZE; r++) cells[r * C.SIZE + 7] = 'square';
  assert.deepStrictEqual(board.findFullLines(cells), { rows: [], cols: [7] });
});

test('findFullLines 同时找到多行多列', function () {
  var cells = empty();
  var r, c;
  for (r = 0; r < C.SIZE; r++) {
    for (c = 0; c < C.SIZE; c++) {
      if (r === 0 || r === 1 || c === 2 || c === 3) cells[r * C.SIZE + c] = 'square';
    }
  }
  assert.deepStrictEqual(board.findFullLines(cells), { rows: [0, 1], cols: [2, 3] });
});

test('clearLines 清除行列且交叉点只统计一次', function () {
  var cells = empty();
  var r, c;
  for (r = 0; r < C.SIZE; r++) {
    for (c = 0; c < C.SIZE; c++) {
      if (r === 0 || c === 0) cells[r * C.SIZE + c] = 'square';
    }
  }
  var res = board.clearLines(cells, { rows: [0], cols: [0] });
  assert.strictEqual(res.cleared.length, 19);
  assert.strictEqual(res.cells.filter(function (v) { return v !== 0; }).length, 0);
  assert.strictEqual(cells[0], 'square', '传入数组不变');
});

test('clearLines 无满行列时原盘不变', function () {
  var cells = empty();
  cells[0] = 'dot';
  var res = board.clearLines(cells, { rows: [], cols: [] });
  assert.deepStrictEqual(res.cells, cells);
  assert.deepStrictEqual(res.cleared, []);
});

test('hasAnyPlacement：空盘 true / 槽全空 false / 满盘 false', function () {
  assert.strictEqual(board.hasAnyPlacement(empty(), ['dot', null, null]), true);
  assert.strictEqual(board.hasAnyPlacement(empty(), [null, null, null]), false);
  assert.strictEqual(board.hasAnyPlacement(fillAll(empty()), ['dot', 'h2', 'h3']), false);
});

test('hasAnyPlacement：棋盘空位不相邻时横条无处可放', function () {
  var cells = fillAll(empty());
  // 仅留下棋盘格奇偶为奇数的孤立空格
  for (var r = 0; r < C.SIZE; r++) {
    for (var c = 0; c < C.SIZE; c++) {
      if ((r + c) % 2 === 1) cells[r * C.SIZE + c] = 0;
    }
  }
  assert.strictEqual(board.hasAnyPlacement(cells, ['h2', 'h3', null]), false);
  assert.strictEqual(board.hasAnyPlacement(cells, ['dot', null, null]), true);
});

test('形状集：所有 key 的偏移在边界内且颜色存在', function () {
  Object.keys(shapes.SHAPES).forEach(function (key) {
    var offsets = shapes.getCells(key);
    assert.ok(offsets.length > 0, key + ' 应有格子');
    assert.ok(typeof shapes.colorOf(key) === 'string' && shapes.colorOf(key).length > 0);
    var size = shapes.getSize(key);
    assert.ok(size.rows <= C.SIZE && size.cols <= C.SIZE, key + ' 不应超过棋盘');
    offsets.forEach(function (p) {
      assert.ok(p[0] >= 0 && p[0] < size.rows);
      assert.ok(p[1] >= 0 && p[1] < size.cols);
    });
  });
});

test('drawShapes 消耗 n 次随机数且同种子复现', function () {
  var a = rngLib.createRng(999);
  var b = rngLib.createRng(999);
  var sa = shapes.drawShapes(a, 3);
  var sb = shapes.drawShapes(b, 3);
  assert.deepStrictEqual(sa, sb);
  assert.strictEqual(sa.length, 3);
  sa.forEach(function (key) { assert.strictEqual(shapes.isValidKey(key), true); });
  assert.notStrictEqual(a.getState(), 999, '应推进 rngState');
});

console.log('  -> ' + passed + ' passed');
