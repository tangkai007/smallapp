'use strict';

var C = require('./constants');

function idx(r, c) {
  return r * C.SIZE + c;
}

function create() {
  var cells = new Array(C.CELLS);
  for (var i = 0; i < cells.length; i++) cells[i] = 0;
  return cells;
}

function clone(cells) {
  return cells.slice();
}

// allowAbove=true 时允许方块还没进入棋盘（r<0），用于模拟从顶部下落。
function canPlace(board, cells, top, left, allowAbove) {
  for (var i = 0; i < cells.length; i++) {
    var r = top + cells[i][0];
    var c = left + cells[i][1];
    if (c < 0 || c >= C.SIZE) return false;
    if (r >= C.SIZE) return false;
    if (r < 0) {
      if (!allowAbove) return false;
      continue;
    }
    if (board[idx(r, c)] !== 0) return false;
  }
  return true;
}

// 整块刚体下落：返回落点的顶行；放不进去返回 null。
function landingRow(board, cells, left) {
  var h = 0;
  for (var i = 0; i < cells.length; i++) if (cells[i][0] + 1 > h) h = cells[i][0] + 1;
  var top = -h;
  while (canPlace(board, cells, top + 1, left, true)) top++;
  if (top < 0) return null;
  if (!canPlace(board, cells, top, left, false)) return null;
  return top;
}

function place(board, cells, top, left, color) {
  for (var i = 0; i < cells.length; i++) {
    board[idx(top + cells[i][0], left + cells[i][1])] = color;
  }
}

function fullLines(board) {
  var rows = [];
  var cols = [];
  var r;
  var c;
  var full;

  for (r = 0; r < C.SIZE; r++) {
    full = true;
    for (c = 0; c < C.SIZE; c++) {
      if (board[idx(r, c)] === 0) { full = false; break; }
    }
    if (full) rows.push(r);
  }

  for (c = 0; c < C.SIZE; c++) {
    full = true;
    for (r = 0; r < C.SIZE; r++) {
      if (board[idx(r, c)] === 0) { full = false; break; }
    }
    if (full) cols.push(c);
  }

  return { rows: rows, cols: cols };
}

function clearLines(board, lines) {
  var i;
  var r;
  var c;
  for (i = 0; i < lines.rows.length; i++) {
    r = lines.rows[i];
    for (c = 0; c < C.SIZE; c++) board[idx(r, c)] = 0;
  }
  for (i = 0; i < lines.cols.length; i++) {
    c = lines.cols[i];
    for (r = 0; r < C.SIZE; r++) board[idx(r, c)] = 0;
  }
}

// 逐列向下压紧。消除后调用，形成"上方塌落"。
function collapse(board) {
  var c;
  var r;
  var i;
  var vals;
  var write;

  for (c = 0; c < C.SIZE; c++) {
    vals = [];
    for (r = C.SIZE - 1; r >= 0; r--) {
      if (board[idx(r, c)] !== 0) vals.push(board[idx(r, c)]);
    }
    write = C.SIZE - 1;
    for (i = 0; i < vals.length; i++) {
      board[idx(write, c)] = vals[i];
      write--;
    }
    for (; write >= 0; write--) board[idx(write, c)] = 0;
  }
}

function isPerfectClear(board) {
  for (var i = 0; i < board.length; i++) if (board[i] !== 0) return false;
  return true;
}

function hasAnyPlacement(board, piece) {
  if (!piece) return false;
  for (var left = 0; left <= C.SIZE - piece.w; left++) {
    if (landingRow(board, piece.cells, left) !== null) return true;
  }
  return false;
}

// 最高已占用行（0 为顶行）；空盘返回 SIZE。
function stackTop(board) {
  for (var r = 0; r < C.SIZE; r++) {
    for (var c = 0; c < C.SIZE; c++) {
      if (board[idx(r, c)] !== 0) return r;
    }
  }
  return C.SIZE;
}

module.exports = {
  idx: idx,
  create: create,
  clone: clone,
  canPlace: canPlace,
  landingRow: landingRow,
  place: place,
  fullLines: fullLines,
  clearLines: clearLines,
  collapse: collapse,
  isPerfectClear: isPerfectClear,
  hasAnyPlacement: hasAnyPlacement,
  stackTop: stackTop
};
