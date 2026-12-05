'use strict';

// mulberry32：32 位无符号状态，可序列化 / 恢复。
// 消耗顺序固定：先选块型，再选颜色；旋转由玩家操作，不消耗随机数。
function createRng(seed) {
  var state = (seed >>> 0) || 1;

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
    setState: function (s) { state = (s >>> 0) || 1; }
  };
}

module.exports = { createRng: createRng };
