'use strict';
var C = require('./constants');
var board = require('./board');

// 把四个方向拆成 4 条"从边缘向内"的线，元素是完整棋盘索引。
function buildLines(direction) {
  var lines = [];
  for (var a = 0; a < C.SIZE; a++) {
    var line = [];
    for (var b = 0; b < C.SIZE; b++) {
      if (direction === 'left') line.push(a * C.SIZE + b);
      else if (direction === 'right') line.push(a * C.SIZE + (C.SIZE - 1 - b));
      else if (direction === 'up') line.push(b * C.SIZE + a);
      else if (direction === 'down') line.push((C.SIZE - 1 - b) * C.SIZE + a);
    }
    lines.push(line);
  }
  return lines;
}

var LINES = {
  left: buildLines('left'),
  right: buildLines('right'),
  up: buildLines('up'),
  down: buildLines('down')
};

function checkStatus(cells) {
  if (cells.indexOf(C.TARGET) !== -1) return C.PHASE.WON;
  if (!board.hasMoves(cells)) return C.PHASE.LOST;
  return null;
}

// 压紧后 i+=2 合并：每块每步最多合并一次。
// [2,2,2,2] -> [4,4,0,0]；[4,4,8,0] -> [8,8,0,0]。
function move(cells, direction, rng) {
  var lines = LINES[direction];
  if (!lines) throw new Error('invalid direction: ' + direction);
  var next = board.cloneCells(cells);
  var trace = [];
  var merges = [];
  var gained = 0;

  for (var li = 0; li < lines.length; li++) {
    var line = lines[li];
    var tiles = [];
    for (var j = 0; j < line.length; j++) {
      var v = next[line[j]];
      if (v !== 0) tiles.push({ value: v, from: line[j], merged: false });
    }
    var result = [];
    var i = 0;
    while (i < tiles.length) {
      if (i + 1 < tiles.length && tiles[i].value === tiles[i + 1].value) {
        var mergedValue = tiles[i].value * 2;
        result.push({ value: mergedValue, from: tiles[i].from, merged: true });
        gained += mergedValue;
        i += 2;
      } else {
        result.push(tiles[i]);
        i += 1;
      }
    }
    while (result.length < C.SIZE) result.push(null);

    for (var k = 0; k < C.SIZE; k++) {
      var to = line[k];
      var tile = result[k];
      if (tile && tile.value > 0) {
        next[to] = tile.value;
        trace.push({ from: tile.from, to: to });
        if (tile.merged) merges.push({ index: to, value: tile.value });
      } else {
        next[to] = 0;
      }
    }
  }

  var moved = gained > 0 || trace.some(function (t) { return t.from !== t.to; });
  var spawned = null;
  if (moved && rng) spawned = board.spawnTile(next, rng);
  return {
    cells: next,
    gained: gained,
    moved: moved,
    spawned: spawned,
    trace: trace,
    merges: merges,
    status: moved ? checkStatus(next) : null
  };
}

module.exports = {
  move: move,
  checkStatus: checkStatus,
  buildLines: buildLines,
  LINES: LINES
};
