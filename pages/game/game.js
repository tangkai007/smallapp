'use strict';
var GameController = require('../../controllers/game-controller');
var storage = require('../../services/storage');

// 发布安全：调试桥默认关闭。仅当本地显式写入合法的 g2048.debugSeed 时才启用，
// 供开发者工具联调 / 自动化验收；正式包不设置该 key 就不会暴露任何调试入口。
// 校验逻辑统一由 storage.getDebugSeed() 提供，避免两处重复读取/校验漂移。
function isDebugEnabled() {
  return storage.getDebugSeed() !== null;
}

var controller = null;
var startX = 0;
var startY = 0;
var touching = false;

function noop() {}

Page({
  data: {
    bgCells: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    tiles: [],
    score: 0,
    best: 0,
    phase: 'READY',
    won: false,
    keepPlaying: false,
    muted: false,
    showTutorial: false,
    showRules: false,
    shake: false,
    newRecord: false,
    result: ''
  },

  onLoad: function () {
    controller = new GameController(this);
    if (isDebugEnabled() && typeof wx !== 'undefined') {
      wx.__G2048__ = {
        getState: function () { return controller.getState(); },
        dispatch: function (dir) { return controller.dispatch(dir); },
        restart: function (seed) { return controller.restart(seed); }
      };
    }
  },

  onUnload: function () {
    if (controller) controller.destroy();
    controller = null;
    if (typeof wx !== 'undefined' && wx.__G2048__) delete wx.__G2048__;
  },

  onHide: function () {
    if (controller) controller.onHide();
  },

  onTouchStart: function (e) {
    var t = e.touches && e.touches[0];
    if (!t) return;
    startX = t.clientX;
    startY = t.clientY;
    touching = true;
  },

  onTouchEnd: function (e) {
    if (!touching || !controller) return;
    touching = false;
    var t = e.changedTouches && e.changedTouches[0];
    if (!t) return;
    var dx = t.clientX - startX;
    var dy = t.clientY - startY;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    var dir = Math.abs(dx) > Math.abs(dy)
      ? (dx > 0 ? 'right' : 'left')
      : (dy > 0 ? 'down' : 'up');
    controller.dispatch(dir);
  },

  onToggleMute: function () {
    if (controller) controller.toggleMute();
  },

  onShowRules: function () {
    if (controller) controller.setRules(true);
  },

  onHideRules: function () {
    if (controller) controller.setRules(false);
  },

  onRestart: function () {
    if (controller) controller.restart();
  },

  onContinue: function () {
    if (controller) controller.continueGame();
  },

  onDismissTutorial: function () {
    if (controller) controller.dismissTutorial();
  },

  noop: noop
});
