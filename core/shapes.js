'use strict';

// 形状集单一配置点：每个形状是相对左上锚点的 [dr, dc] 偏移列表。
// 落子后不可移动、不可旋转，因此同一形状的每种朝向都作为独立 key 预置。
// color 为绘制用色，由 page 从本模块读取，core 内不含任何设备能力。

var SHAPES = {
  dot:    { cells: [[0, 0]], color: '#94a3b8' },
  h2:     { cells: [[0, 0], [0, 1]], color: '#3b82f6' },
  v2:     { cells: [[0, 0], [1, 0]], color: '#3b82f6' },
  h3:     { cells: [[0, 0], [0, 1], [0, 2]], color: '#10b981' },
  v3:     { cells: [[0, 0], [1, 0], [2, 0]], color: '#10b981' },
  square: { cells: [[0, 0], [0, 1], [1, 0], [1, 1]], color: '#f59e0b' },
  l3a:    { cells: [[0, 0], [1, 0], [1, 1]], color: '#ef4444' },
  l3b:    { cells: [[0, 0], [0, 1], [1, 0]], color: '#ef4444' },
  l3c:    { cells: [[0, 0], [0, 1], [1, 1]], color: '#ef4444' },
  l3d:    { cells: [[0, 1], [1, 0], [1, 1]], color: '#ef4444' },
  i4h:    { cells: [[0, 0], [0, 1], [0, 2], [0, 3]], color: '#8b5cf6' },
  i4v:    { cells: [[0, 0], [1, 0], [2, 0], [3, 0]], color: '#8b5cf6' },
  l4a:    { cells: [[0, 0], [1, 0], [2, 0], [2, 1]], color: '#06b6d4' },
  l4b:    { cells: [[0, 0], [0, 1], [0, 2], [1, 0]], color: '#06b6d4' },
  t4:     { cells: [[0, 0], [0, 1], [0, 2], [1, 1]], color: '#ec4899' },
  s4:     { cells: [[0, 1], [0, 2], [1, 0], [1, 1]], color: '#84cc16' },
  z4:     { cells: [[0, 0], [0, 1], [1, 1], [1, 2]], color: '#f97316' }
};

// 形状袋：每个 key 出现一次，补充时用 rngState 等概率抽取。
var BAG = [
  'dot', 'h2', 'v2', 'h3', 'v3', 'square',
  'l3a', 'l3b', 'l3c', 'l3d',
  'i4h', 'i4v', 'l4a', 'l4b', 't4', 's4', 'z4'
];

function isValidKey(key) {
  return typeof key === 'string' && Object.prototype.hasOwnProperty.call(SHAPES, key);
}

function getShape(key) {
  return isValidKey(key) ? SHAPES[key] : null;
}

function getCells(key) {
  if (!isValidKey(key)) return [];
  return SHAPES[key].cells.map(function (p) { return [p[0], p[1]]; });
}

function getSize(key) {
  var cells = getCells(key);
  var rows = 0;
  var cols = 0;
  for (var i = 0; i < cells.length; i++) {
    if (cells[i][0] + 1 > rows) rows = cells[i][0] + 1;
    if (cells[i][1] + 1 > cols) cols = cells[i][1] + 1;
  }
  return { rows: rows, cols: cols };
}

function colorOf(key) {
  return isValidKey(key) ? SHAPES[key].color : '#cbd5e1';
}

// 从形状袋抽 n 个：每个消耗一次 rng.next()，结果完全由 rngState 决定。
function drawShapes(rng, n) {
  var out = [];
  for (var i = 0; i < n; i++) {
    var pick = Math.floor(rng.next() * BAG.length);
    if (pick < 0) pick = 0;
    if (pick >= BAG.length) pick = BAG.length - 1;
    out.push(BAG[pick]);
  }
  return out;
}

module.exports = {
  SHAPES: SHAPES,
  BAG: BAG,
  isValidKey: isValidKey,
  getShape: getShape,
  getCells: getCells,
  getSize: getSize,
  colorOf: colorOf,
  drawShapes: drawShapes
};
