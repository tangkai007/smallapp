'use strict';
var GameController = require('../../controllers/game-controller');
var storage = require('../../services/storage');
var shapes = require('../../core/shapes');
var C = require('../../core/constants');
var L = C.LAYOUT;

// 发布安全：调试桥默认关闭。仅当本地显式写入合法 bp.debugSeed 时启用，
// 校验逻辑统一由 storage.getDebugSeed() 提供，避免两处漂移。
function isDebugEnabled() {
  return storage.getDebugSeed() !== null;
}

var controller = null;

function noop() {}

function touchPoint(e) {
  var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (!t) return null;
  if (typeof t.x === 'number' && typeof t.y === 'number') return { x: t.x, y: t.y };
  return { x: t.clientX, y: t.clientY };
}

Page({
  data: {
    score: 0,
    best: 0,
    phase: C.PHASE.READY,
    muted: false,
    showTutorial: false,
    showRules: false,
    shake: false,
    result: ''
  },

  onLoad: function () {
    controller = new GameController(this);
    if (isDebugEnabled() && typeof wx !== 'undefined') {
      wx.__BP__ = {
        getState: function () { return controller.getState(); },
        dispatch: function (slot, r, c) { return controller.dispatch(slot, r, c); },
        restart: function (seed) { return controller.restart(seed); }
      };
    }
  },

  onReady: function () {
    var self = this;
    var query = typeof wx !== 'undefined' && wx.createSelectorQuery
      ? wx.createSelectorQuery() : null;
    if (!query) return;
    query.select('#gameCanvas').fields({ node: true, size: true }).boundingClientRect();
    query.exec(function (res) {
      var info = res && res[0];
      if (!info || !info.node) return;
      var rect = res[1] || null;
      var canvas = info.node;
      var ctx = canvas.getContext('2d');
      var dpr = 1;
      try {
        dpr = (wx.getSystemInfoSync && wx.getSystemInfoSync().pixelRatio) || 1;
      } catch (e) { /* 能力不足时保持 1 */ }
      canvas.width = Math.round(info.width * dpr);
      canvas.height = Math.round(info.height * dpr);
      self._ctx = ctx;
      self._rect = rect;
      self._transform = dpr * (info.width / L.WIDTH);
      if (controller) controller.setViewport(info.width, info.height);
      self._redraw();
    });
  },

  onUnload: function () {
    if (controller) controller.destroy();
    controller = null;
    if (typeof wx !== 'undefined' && wx.__BP__) delete wx.__BP__;
  },

  onHide: function () {
    if (controller) controller.onHide();
  },

  // 渲染：HUD 走 setData，棋盘/待选区/拖拽预览/消除动画走 Canvas 2D。
  render: function (vm) {
    this.setData({
      score: vm.score,
      best: vm.best,
      phase: vm.phase,
      muted: vm.muted,
      showTutorial: vm.showTutorial,
      showRules: vm.showRules,
      shake: vm.shake,
      result: vm.result
    });
    this._viewModel = vm;
    this._draw(vm);
  },

  _redraw: function () {
    if (this._viewModel) this._draw(this._viewModel);
  },

  _fillRect: function (ctx, x, y, size, color, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    ctx.globalAlpha = 1;
  },

  _drawShape: function (ctx, key, cx, cy, cellSize, gap, alpha) {
    var cells = shapes.getCells(key);
    var size = shapes.getSize(key);
    var w = size.cols * cellSize + (size.cols - 1) * gap;
    var h = size.rows * cellSize + (size.rows - 1) * gap;
    var ox = cx - w / 2;
    var oy = cy - h / 2;
    var color = shapes.colorOf(key);
    for (var i = 0; i < cells.length; i++) {
      this._fillRect(ctx,
        ox + cells[i][1] * (cellSize + gap),
        oy + cells[i][0] * (cellSize + gap),
        cellSize, color, alpha);
    }
  },

  _draw: function (vm) {
    var ctx = this._ctx;
    if (!ctx || !vm) return;
    var t = this._transform || 1;
    ctx.setTransform(t, 0, 0, t, 0, 0);
    ctx.clearRect(0, 0, L.WIDTH, L.HEIGHT);

    var r, c, idx, cx, cy;
    var clearing = vm.clearing || { rows: [], cols: [] };

    for (r = 0; r < C.SIZE; r++) {
      for (c = 0; c < C.SIZE; c++) {
        cx = L.BOARD_LEFT + L.PAD + c * (L.CELL + L.GAP);
        cy = L.BOARD_TOP + L.PAD + r * (L.CELL + L.GAP);
        this._fillRect(ctx, cx, cy, L.CELL, '#e2e8f0', 1);
      }
    }

    for (r = 0; r < C.SIZE; r++) {
      for (c = 0; c < C.SIZE; c++) {
        idx = r * C.SIZE + c;
        if (vm.cells[idx] === 0) continue;
        cx = L.BOARD_LEFT + L.PAD + c * (L.CELL + L.GAP);
        cy = L.BOARD_TOP + L.PAD + r * (L.CELL + L.GAP);
        this._fillRect(ctx, cx, cy, L.CELL, shapes.colorOf(vm.cells[idx]), 1);
      }
    }

    if (vm.phase === C.PHASE.ANIMATING && (clearing.rows.length || clearing.cols.length)) {
      ctx.globalAlpha = 0.6;
      ctx.fillStyle = '#ffffff';
      for (r = 0; r < C.SIZE; r++) {
        for (c = 0; c < C.SIZE; c++) {
          if (clearing.rows.indexOf(r) === -1 && clearing.cols.indexOf(c) === -1) continue;
          cx = L.BOARD_LEFT + L.PAD + c * (L.CELL + L.GAP);
          cy = L.BOARD_TOP + L.PAD + r * (L.CELL + L.GAP);
          ctx.fillRect(cx, cy, L.CELL, L.CELL);
        }
      }
      ctx.globalAlpha = 1;
    }

    for (var s = 0; s < C.TRAY_SIZE; s++) {
      var rect = controller ? controller.getSlotRect(s) : {
        x: (L.WIDTH - C.TRAY_SIZE * L.TRAY_SLOT_W - (C.TRAY_SIZE - 1) * L.TRAY_GAP) / 2 +
          s * (L.TRAY_SLOT_W + L.TRAY_GAP),
        y: L.TRAY_TOP, w: L.TRAY_SLOT_W, h: L.TRAY_SLOT_H
      };
      ctx.fillStyle = '#cbd5e1';
      ctx.globalAlpha = 0.45;
      ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      ctx.globalAlpha = 1;
      if (vm.tray[s] !== null) {
        this._drawShape(ctx, vm.tray[s], rect.x + rect.w / 2, rect.y + rect.h / 2,
          L.TRAY_CELL, L.TRAY_CELL_GAP, 1);
      }
    }

    if (vm.drag) {
      this._drawShape(ctx, vm.drag.shapeKey, vm.drag.x, vm.drag.y, L.CELL, L.GAP, 0.75);
    }
  },

  onTouchStart: function (e) {
    var p = touchPoint(e);
    if (p && controller) controller.onTouchStart(p.x, p.y);
  },

  onTouchMove: function (e) {
    var p = touchPoint(e);
    if (p && controller) controller.onTouchMove(p.x, p.y);
  },

  onTouchEnd: function (e) {
    var p = touchPoint(e);
    if (p && controller) controller.onTouchEnd(p.x, p.y);
  },

  onTouchCancel: function () {
    if (controller) controller.onTouchCancel();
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

  onDismissTutorial: function () {
    if (controller) controller.dismissTutorial();
  },

  noop: noop
});
