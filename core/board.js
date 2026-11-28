'use strict';
var C = require('./constants');
var shapes = require('./shapes');

var EMPTY = 0;

function createEmptyBoard() {
  return new Array(C.CELL_COUNT).fill(EMPTY);
}

function cloneCells(cells) {
  return cells.slice();
}

// 空格为 0，占用格存形状 key（便于绘制时直接取色）。
function isValidCells(cells) {
  if (!Array.isArray(cells) || cells.length !== C.CELL_COUNT) return false;
  for (var i = 0; i < cells.length; i++) {
    if (cells[i] === EMPTY) continue;
    if (!shapes.isValidKey(cells[i])) return false;
  }
  return true;
}

function isValidTray(tray) {
  return Array.isArray(tray) && tray.length === C.TRAY_SIZE &&
    tray.every(function (v) { return v === null || shapes.isValidKey(v); });
}

function isTrayEmpty(tray) {
  return isValidTray(tray) && tray.every(function (v) { return v === null; });
}

// 纯判定：越界/重叠返回 ok=false，不抛错、不改盘面。
function canPlace(cells, shapeKey, r, c) {
  if (!shapes.isValidKey(shapeKey)) return { ok: false, reason: 'invalid_shape', indices: [] };
  if (!Number.isInteger(r) || !Number.isInteger(c)) return { ok: false, reason: 'invalid_coord', indices: [] };
  var offsets = shapes.getCells(shapeKey);
  var indices = [];
  for (var i = 0; i < offsets.length; i++) {
    var rr = r + offsets[i][0];
    var cc = c + offsets[i][1];
    if (rr < 0 || rr >= C.SIZE || cc < 0 || cc >= C.SIZE) {
      return { ok: false, reason: 'out_of_bounds', indices: [] };
    }
    var idx = rr * C.SIZE + cc;
    if (cells[idx] !== EMPTY) return { ok: false, reason: 'overlap', indices: [] };
    indices.push(idx);
  }
  return { ok: true, indices: indices };
}

// 调用方先 canPlace；即便误调用也不改传入数组、返回 placed=[]。
function place(cells, shapeKey, r, c) {
  var check = canPlace(cells, shapeKey, r, c);
  if (!check.ok) return { cells: cloneCells(cells), placed: [] };
  var next = cloneCells(cells);
  for (var i = 0; i < check.indices.length; i++) next[check.indices[i]] = shapeKey;
  return { cells: next, placed: check.indices.slice() };
}

function findFullLines(cells) {
  var rows = [];
  var cols = [];
  var r, c, full;
  for (r = 0; r < C.SIZE; r++) {
    full = true;
    for (c = 0; c < C.SIZE; c++) {
      if (cells[r * C.SIZE + c] === EMPTY) { full = false; break; }
    }
    if (full) rows.push(r);
  }
  for (c = 0; c < C.SIZE; c++) {
    full = true;
    for (r = 0; r < C.SIZE; r++) {
      if (cells[r * C.SIZE + c] === EMPTY) { full = false; break; }
    }
    if (full) cols.push(c);
  }
  return { rows: rows, cols: cols };
}

function clearLines(cells, lines) {
  var next = cloneCells(cells);
  var rows = (lines && lines.rows) || [];
  var cols = (lines && lines.cols) || [];
  var cleared = [];
  var i, j, idx;
  for (i = 0; i < rows.length; i++) {
    for (j = 0; j < C.SIZE; j++) {
      idx = rows[i] * C.SIZE + j;
      if (next[idx] !== EMPTY && cleared.indexOf(idx) === -1) cleared.push(idx);
      next[idx] = EMPTY;
    }
  }
  for (i = 0; i < cols.length; i++) {
    for (j = 0; j < C.SIZE; j++) {
      idx = j * C.SIZE + cols[i];
      if (next[idx] !== EMPTY && cleared.indexOf(idx) === -1) cleared.push(idx);
      next[idx] = EMPTY;
    }
  }
  return { cells: next, cleared: cleared };
}

// 待选槽中任一形状在盘面存在合法落点即为 true；槽全空返回 false。
function hasAnyPlacement(cells, tray) {
  if (!isValidTray(tray)) return false;
  for (var s = 0; s < tray.length; s++) {
    if (tray[s] === null) continue;
    for (var r = 0; r < C.SIZE; r++) {
      for (var c = 0; c < C.SIZE; c++) {
        if (canPlace(cells, tray[s], r, c).ok) return true;
      }
    }
  }
  return false;
}

module.exports = {
  EMPTY: EMPTY,
  createEmptyBoard: createEmptyBoard,
  cloneCells: cloneCells,
  isValidCells: isValidCells,
  isValidTray: isValidTray,
  isTrayEmpty: isTrayEmpty,
  canPlace: canPlace,
  place: place,
  findFullLines: findFullLines,
  clearLines: clearLines,
  hasAnyPlacement: hasAnyPlacement
};
