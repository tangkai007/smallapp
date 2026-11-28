'use strict';

// mulberry32：32 位无符号整数状态，可完整序列化 / 恢复。
// 生成顺序在 board.spawnTile 中固定：先 next() 选空位，再 next() 决定 2/4。
function createRng(seed) {
  var state = seed >>> 0;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    var t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next: next,
    getState: function () { return state >>> 0; },
    setState: function (s) { state = s >>> 0; }
  };
}

module.exports = { createRng: createRng };
