'use strict';

// 直接 node tests/blockfall.test.js 运行，零外部依赖。
var assert = require('assert');
var C = require('../core/constants');
var boardLib = require('../core/board');
var pieces = require('../core/pieces');
var createRng = require('../core/rng').createRng;
var Game = require('../core/game');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}
function set(b, r, c, v) { b[boardLib.idx(r, c)] = v; }
function fillRow(b, r, from, to, v) {
  for (var c = from; c <= to; c++) set(b, r, c, v);
}
function fillCol(b, c, from, to, v) {
  for (var r = from; r <= to; r++) set(b, r, c, v);
}
function makeGame(b, tray) {
  var g = new Game(1, 0);
  g.board = b;
  g.tray = tray;
  g.phase = C.PHASE.PLAYING;
  return g;
}
function dot() {
  return pieces.createPiece(pieces.SHAPES[0], createRng(7));
}

console.log('blockfall.test.js');

test('空棋盘：1×1 落到底行，3×3 落到第 7 行', function () {
  var b = boardLib.create();
  assert.strictEqual(boardLib.landingRow(b, [[0, 0]], 0), 9);
  assert.strictEqual(boardLib.landingRow(b, [[0, 0]], 9), 9);
  var o3 = pieces.rotationsOf(pieces.SHAPES[7].cells)[0];
  assert.strictEqual(boardLib.landingRow(b, o3, 0), 7);
});

test('有障碍时整块停在障碍上方', function () {
  var b = boardLib.create();
  set(b, 9, 0, 1);
  assert.strictEqual(boardLib.landingRow(b, [[0, 0]], 0), 8);
  assert.strictEqual(boardLib.landingRow(b, [[0, 0]], 1), 9);
  var i2 = pieces.rotationsOf(pieces.SHAPES[1].cells)[0];
  assert.strictEqual(boardLib.landingRow(b, i2, 0), 8);
});

test('整行消除 + 全清奖励', function () {
  var b = boardLib.create();
  fillRow(b, 9, 0, 8, 1);
  var g = makeGame(b, [dot(), dot(), dot()]);
  var r = g.drop(0, 9);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.score, 1 + 100 + 1000);
  assert.strictEqual(g.maxCombo, 1);
  assert.strictEqual(boardLib.isPerfectClear(g.board), true);
});

test('整列消除 + 全清奖励', function () {
  var b = boardLib.create();
  fillCol(b, 0, 3, 9, 1);

  var p = pieces.createPiece(pieces.SHAPES[2], createRng(11)); // 1×3
  p.rot = 1;
  p.cells = p.rotations[1];
  p.w = 1;
  p.h = 3;

  var g = makeGame(b, [p, dot(), dot()]);
  var r = g.drop(0, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.score, 3 + 100 + 1000);
  assert.strictEqual(boardLib.isPerfectClear(g.board), true);
});

test('消除后上方方块塌落', function () {
  var b = boardLib.create();
  fillRow(b, 9, 1, 9, 1);
  set(b, 8, 1, 2);
  var g = makeGame(b, [dot(), dot(), dot()]);
  var r = g.drop(0, 0); // 第 0 列空到底，1×1 落到第 9 行补满整行
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.score, 1 + 100);
  assert.strictEqual(g.board[boardLib.idx(9, 1)], 2);
  var count = 0;
  for (var i = 0; i < g.board.length; i++) if (g.board[i] !== 0) count++;
  assert.strictEqual(count, 1);
});

test('塌落连锁：第二波消除 4 行，combo=2', function () {
  var b = boardLib.create();
  fillRow(b, 5, 0, 9, 1);
  fillCol(b, 0, 0, 4, 1);
  for (var r = 6; r <= 9; r++) fillRow(b, r, 1, 9, 2);

  var g = makeGame(b, [dot(), dot(), dot()]);
  // 落在第 4 行第 1 列：不补成任何整行，只用来触发第一次消除。
  var res = g.drop(0, 1);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(g.maxCombo, 2);

  var clears = 0;
  for (var i = 0; i < res.events.length; i++) if (res.events[i].type === 'clear') clears++;
  assert.strictEqual(clears, 2);

  // 第一波 1 行 100；第二波 4 行 (4×100+3×50)×2=1100；落块 1。
  assert.strictEqual(g.score, 1 + 100 + 1100);
});

test('同时消两行：基础分 + 多行奖励 + 全清', function () {
  var b = boardLib.create();
  fillRow(b, 8, 0, 8, 1);
  fillRow(b, 9, 0, 8, 1);

  var p = pieces.createPiece(pieces.SHAPES[1], createRng(3)); // 1×2
  p.rot = 1;
  p.cells = p.rotations[1];
  p.w = 1;
  p.h = 2;

  var g = makeGame(b, [p, dot(), dot()]);
  var r = g.drop(0, 9);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.score, 2 + 250 + 1000);
  assert.strictEqual(g.maxCombo, 1);
});

test('三块都放不下时判定结束', function () {
  var b = boardLib.create();
  for (var i = 0; i < b.length; i++) b[i] = 1;
  var g = makeGame(b, [dot(), dot(), dot()]);
  assert.strictEqual(g.hasMoves(), false);
  assert.strictEqual(g.checkOver(), true);
  assert.strictEqual(g.phase, C.PHASE.OVER);
});

test('被挡住的列不能落子', function () {
  var b = boardLib.create();
  fillCol(b, 0, 0, 9, 1);
  var g = makeGame(b, [dot(), dot(), dot()]);
  var r = g.drop(0, 0);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'blocked');
});

test('落块按格计分，不消除时只加格数', function () {
  var b = boardLib.create();
  var o3 = pieces.createPiece(pieces.SHAPES[7], createRng(9)); // 3×3
  var g = makeGame(b, [o3, dot(), dot()]);
  var r = g.drop(0, 0);
  assert.strictEqual(r.ok, true);
  assert.strictEqual(g.score, 9);
  assert.strictEqual(g.maxCombo, 0);
});

test('旋转：L 有 4 向，1×1 只有 1 向', function () {
  assert.strictEqual(pieces.rotationsOf(pieces.SHAPES[8].cells).length, 4); // L
  assert.strictEqual(pieces.rotationsOf(pieces.SHAPES[0].cells).length, 1); // 1×1
  var d = dot();
  assert.strictEqual(pieces.rotatePiece(d), false);
  var l = pieces.createPiece(pieces.SHAPES[8], createRng(5));
  assert.strictEqual(pieces.rotatePiece(l), true);
  assert.strictEqual(l.rot, 1);
});

test('相同种子生成相同托盘', function () {
  var a = new Game(12345, 0);
  var b = new Game(12345, 0);
  assert.strictEqual(a.tray.length, 3);
  for (var i = 0; i < 3; i++) {
    assert.strictEqual(a.tray[i].id, b.tray[i].id);
    assert.strictEqual(a.tray[i].color, b.tray[i].color);
  }
});

test('托盘用完后补三块', function () {
  var b = boardLib.create();
  var g = makeGame(b, [dot(), dot(), dot()]);
  g.drop(0, 0);
  g.drop(1, 2);
  g.drop(2, 4);
  assert.strictEqual(g.tray.length, 3);
  assert.strictEqual(g.tray[0] === null, false);
});

console.log('\n' + passed + ' passed');
