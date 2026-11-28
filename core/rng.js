'use strict';

// mulberry32：32 位无符号整数状态，可完整序列化 / 恢复。
// 形状补充由 shapes.drawShapes 每次消耗一次 next()，因此 rngState 可完整复现补充序列。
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
