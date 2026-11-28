'use strict';

// 纯常量模块。core/ 只放纯函数与常量，不依赖任何设备或平台能力。
// 逻辑层可被 Node 直接 require 单测，便于静态扫描验证分层隔离。
// 形状集与计分规则的单一配置点，客户可覆盖而不改架构。

var STORAGE_KEYS = {
  BEST: 'bp.best',
  PREF: 'bp.pref',
  SESSION: 'bp.session',
  DEBUG_SEED: 'bp.debugSeed'
};

var PHASE = {
  READY: 'READY',
  ANIMATING: 'ANIMATING',
  OVER: 'OVER'
};

// 逻辑坐标系：canvas 的 CSS 宽度映射为 WIDTH 个逻辑单位；
// controller 负责 CSS px <-> 逻辑单位换算，page 只负责按逻辑单位绘制。
var LAYOUT = {
  WIDTH: 750,
  HEIGHT: 960,
  BOARD_LEFT: 46,
  BOARD_TOP: 30,
  PAD: 12,
  GAP: 6,
  CELL: 58,
  TRAY_TOP: 722,
  TRAY_SLOT_W: 220,
  TRAY_SLOT_H: 200,
  TRAY_GAP: 22,
  TRAY_CELL: 34,
  TRAY_CELL_GAP: 3
};

function clearScore(k) {
  // 同消 k 行/列：10 * k * (k+1) / 2  => 1:10 / 2:30 / 3:60 / 4:100
  return 10 * k * (k + 1) / 2;
}

module.exports = {
  SIZE: 10,
  CELL_COUNT: 100,
  TRAY_SIZE: 3,
  ANIM_MS: 180,
  INVALID_SHAKE_MS: 160,
  SCORE_PER_CELL: 1,
  CLEAR_BASE: 10,
  LAYOUT: LAYOUT,
  STORAGE_KEYS: STORAGE_KEYS,
  PHASE: PHASE,
  clearScore: clearScore
};
