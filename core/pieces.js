'use strict';

var C = require('./constants');

// 16 种基础块型。权重总和 100，小块更多，避免开局就被大块堵死。
var SHAPES = [
  { id: 'dot',     cells: [[0, 0]], weight: 6 },
  { id: 'i2',      cells: [[0, 0], [0, 1]], weight: 10 },
  { id: 'i3',      cells: [[0, 0], [0, 1], [0, 2]], weight: 9 },
  { id: 'i4',      cells: [[0, 0], [0, 1], [0, 2], [0, 3]], weight: 6 },
  { id: 'i5',      cells: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], weight: 3 },
  { id: 'o2',      cells: [[0, 0], [0, 1], [1, 0], [1, 1]], weight: 10 },
  { id: 'o23',     cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]], weight: 8 },
  { id: 'o3',      cells: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]], weight: 4 },
  { id: 'l4',      cells: [[0, 0], [1, 0], [2, 0], [2, 1]], weight: 7 },
  { id: 'j4',      cells: [[0, 1], [1, 1], [2, 1], [2, 0]], weight: 7 },
  { id: 't4',      cells: [[0, 0], [0, 1], [0, 2], [1, 1]], weight: 6 },
  { id: 's4',      cells: [[0, 1], [0, 2], [1, 0], [1, 1]], weight: 5 },
  { id: 'z4',      cells: [[0, 0], [0, 1], [1, 1], [1, 2]], weight: 5 },
  { id: 'corner3', cells: [[0, 0], [1, 0], [1, 1]], weight: 8 },
  { id: 'plus5',   cells: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]], weight: 3 },
  { id: 'diag3',   cells: [[0, 0], [1, 1], [2, 2]], weight: 3 }
];

// 归一化到左上角为 (0,0)，并按行、列排序，保证同一形状的 key 稳定。
function normalize(cells) {
  var minR = Infinity;
  var minC = Infinity;
  var i;
  for (i = 0; i < cells.length; i++) {
    if (cells[i][0] < minR) minR = cells[i][0];
    if (cells[i][1] < minC) minC = cells[i][1];
  }
  var out = [];
  for (i = 0; i < cells.length; i++) {
    out.push([cells[i][0] - minR, cells[i][1] - minC]);
  }
  out.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  return out;
}

function key(cells) {
  var parts = [];
  for (var i = 0; i < cells.length; i++) parts.push(cells[i][0] + ',' + cells[i][1]);
  return parts.join(';');
}

// 顺时针旋转 90°：(r,c) -> (c, maxR-r)，再归一化。
function rotate(cells) {
  var maxR = 0;
  var i;
  for (i = 0; i < cells.length; i++) if (cells[i][0] > maxR) maxR = cells[i][0];
  var out = [];
  for (i = 0; i < cells.length; i++) out.push([cells[i][1], maxR - cells[i][0]]);
  return normalize(out);
}

// 去重后的全部朝向。1×1 只有 1 向，1×2 有 2 向，L / T 有 4 向。
function rotationsOf(cells) {
  var out = [];
  var seen = {};
  var cur = normalize(cells);
  for (var i = 0; i < 4; i++) {
    var k = key(cur);
    if (!seen[k]) {
      seen[k] = true;
      out.push(cur);
    }
    cur = rotate(cur);
  }
  return out;
}

function bounds(cells) {
  var w = 0;
  var h = 0;
  for (var i = 0; i < cells.length; i++) {
    if (cells[i][0] + 1 > h) h = cells[i][0] + 1;
    if (cells[i][1] + 1 > w) w = cells[i][1] + 1;
  }
  return { w: w, h: h };
}

function pickShape(rng) {
  var total = 0;
  var i;
  for (i = 0; i < SHAPES.length; i++) total += SHAPES[i].weight;
  var r = rng.next() * total;
  for (i = 0; i < SHAPES.length; i++) {
    r -= SHAPES[i].weight;
    if (r < 0) return SHAPES[i];
  }
  return SHAPES[SHAPES.length - 1];
}

function createPiece(shape, rng) {
  var rots = rotationsOf(shape.cells);
  var color = 1 + Math.floor(rng.next() * C.COLOR_COUNT);
  if (color > C.COLOR_COUNT) color = C.COLOR_COUNT;
  var b = bounds(rots[0]);
  return {
    id: shape.id,
    rotations: rots,
    rot: 0,
    cells: rots[0],
    w: b.w,
    h: b.h,
    color: color
  };
}

function randomPiece(rng) {
  return createPiece(pickShape(rng), rng);
}

function rotatePiece(piece) {
  if (!piece || piece.rotations.length < 2) return false;
  piece.rot = (piece.rot + 1) % piece.rotations.length;
  piece.cells = piece.rotations[piece.rot];
  var b = bounds(piece.cells);
  piece.w = b.w;
  piece.h = b.h;
  return true;
}

module.exports = {
  SHAPES: SHAPES,
  normalize: normalize,
  key: key,
  rotate: rotate,
  rotationsOf: rotationsOf,
  bounds: bounds,
  pickShape: pickShape,
  createPiece: createPiece,
  randomPiece: randomPiece,
  rotatePiece: rotatePiece
};
