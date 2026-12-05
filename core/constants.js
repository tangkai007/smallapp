'use strict';

// 纯常量层：core/ 下所有文件禁止出现 wx.*、网络、云、广告字样，
// 保证逻辑可被 Node 直接 require 做单测，也保证"零网络请求"可审计。

var SIZE = 10;
var CELLS = SIZE * SIZE;

var PHASE = {
  READY: 'ready',
  PLAYING: 'playing',
  PAUSED: 'paused',
  OVER: 'over'
};

var SCORE = {
  PER_CELL: 1,
  PER_LINE: 100,
  MULTI_LINE_BONUS: 50,
  PERFECT_CLEAR: 1000
};

var STORAGE = {
  BEST: 'blockfall.best',
  PREF: 'blockfall.pref'
};

module.exports = {
  SIZE: SIZE,
  CELLS: CELLS,
  TRAY_SIZE: 3,
  COLOR_COUNT: 6,
  PHASE: PHASE,
  SCORE: SCORE,
  STORAGE: STORAGE,
  MAX_CHAIN: 50
};
