'use strict';

// 纯常量模块。core/ 全部代码禁止出现任何设备 API、网络、云、广告字样，
// 这是"零网络证据"的一部分：逻辑层可被 Node 直接 require 单测。

var STORAGE_KEYS = {
  BEST: 'g2048.best',
  PREF: 'g2048.pref',
  SESSION: 'g2048.session',
  DEBUG_SEED: 'g2048.debugSeed'
};

var PHASE = {
  READY: 'READY',
  MOVING: 'MOVING',
  WON: 'WON',
  LOST: 'LOST'
};

module.exports = {
  SIZE: 4,
  CELL_COUNT: 16,
  TARGET: 2048,
  SPAWN_FOUR_PROB: 0.1,
  MOVE_MS: 180,
  INVALID_SHAKE_MS: 160,
  // WXML/WXSS 布局（单位 rpx），controller 据此计算 tile 的 translate3d。
  LAYOUT: { CELL: 154, GAP: 14, PAD: 14 },
  STORAGE_KEYS: STORAGE_KEYS,
  PHASE: PHASE,
  DIRECTIONS: ['up', 'down', 'left', 'right']
};
