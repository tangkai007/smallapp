'use strict';
var C = require('./constants');

function createEmptyBoard() {
  return new Array(C.CELL_COUNT).fill(0);
}

function cloneCells(cells) {
  return cells.slice();
}

function isPowerOfTwo(n) {
  return n > 0 && (n & (n - 1)) === 0;
}

function isValidCells(cells) {
  if (!Array.isArray(cells) || cells.length !== C.CELL_COUNT) return false;
  for (var i = 0; i < cells.length; i++) {
    var n = cells[i];
    if (!Number.isInteger(n) || n < 0) return false;
    if (n !== 0 && !isPowerOfTwo(n)) return false;
  }
  return true;
}

function getEmptyIndices(cells) {
  var out = [];
  for (var i = 0; i < cells.length; i++) if (cells[i] === 0) out.push(i);
  return out;
}

// 消耗两次 next()：第一次选空位索引，第二次决定 4（10%）或 2（90%）。
function spawnTile(cells, rng) {
  var empties = getEmptyIndices(cells);
  if (empties.length === 0) return null;
  var pick = Math.floor(rng.next() * empties.length);
  if (pick < 0) pick = 0;
  if (pick >= empties.length) pick = empties.length - 1;
  var index = empties[pick];
  var value = rng.next() < C.SPAWN_FOUR_PROB ? 4 : 2;
  cells[index] = value;
  return { index: index, value: value };
}

function hasMoves(cells) {
  for (var i = 0; i < C.CELL_COUNT; i++) {
    if (cells[i] === 0) return true;
    var r = Math.floor(i / C.SIZE);
    var c = i % C.SIZE;
    if (c + 1 < C.SIZE && cells[i] === cells[i + 1]) return true;
    if (r + 1 < C.SIZE && cells[i] === cells[i + C.SIZE]) return true;
  }
  return false;
}

module.exports = {
  createEmptyBoard: createEmptyBoard,
  cloneCells: cloneCells,
  isPowerOfTwo: isPowerOfTwo,
  isValidCells: isValidCells,
  getEmptyIndices: getEmptyIndices,
  spawnTile: spawnTile,
  hasMoves: hasMoves
};
