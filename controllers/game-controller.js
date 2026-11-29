'use strict';
// 控制器：持有 state、触摸坐标映射、动画计时与落盘编排。
// 自身不接触 wx API；设备能力经 services/storage.js 与 services/audio.js。
var C = require('../core/constants');
var L = C.LAYOUT;
var stateCore = require('../core/state');
var engine = require('../core/engine');
var board = require('../core/board');
var shapes = require('../core/shapes');
var storage = require('../services/storage');
var audio = require('../services/audio');
var layoutLib = require('../runtime/layout');

var PHASE = C.PHASE;
var FLYBACK_MS = 150;

function GameController(page) {
  this.page = page || { setData: function () {}, render: function () {} };
  this.state = null;
  this.drag = null;
  this.commitTimer = null;
  this.shakeTimer = null;
  this.flyback = null;
  this.flybackTimer = null;
  this.animTickStart = null;
  this.layout = layoutLib.fromConstants();
  this.scale = 1;
  this.shake = false;
  this.shakeStartedAt = 0;
  this.showRules = false;
  this.init();
}

// 小游戏/页面在拿到真实视口后注入布局；未注入时沿用设计基准值。
GameController.prototype.setLayout = function (layout) {
  if (layout) this.layout = layout;
  this._render();
};

GameController.prototype._newSeed = function () {
  var s = storage.getDebugSeed();
  return (s === null ? (Date.now() >>> 0) : s) >>> 0;
};

GameController.prototype.init = function () {
  var best = storage.getBest();
  var pref = storage.getPref();
  var session = storage.getSession();
  this.state = stateCore.restoreGame(session, best, pref) ||
    stateCore.createNewGame(this._newSeed(), best, pref);
  audio.setMuted(this.state.pref.muted);
  this.persist();
  this._render();
};

// page 只做渲染：render(vm) 由页面实现（HUD setData + canvas 绘制）。
GameController.prototype._render = function () {
  var vm = this.getViewModel();
  if (typeof this.page.render === 'function') this.page.render(vm);
  else if (typeof this.page.setData === 'function') this.page.setData(vm);
};

GameController.prototype.getViewModel = function () {
  var s = this.state;
  var res = s.pending && s.pending.result;
  return {
    phase: s.phase,
    cells: s.cells.slice(),
    tray: s.tray.slice(),
    score: s.score,
    best: s.best,
    muted: s.pref.muted,
    showTutorial: !s.pref.tutorialDone,
    showRules: this.showRules,
    overlay: this.overlayKind(),
    shake: this.shake,
    shakeAt: this.shakeStartedAt,
    result: s.phase === PHASE.OVER ? 'over' : '',
    clearing: (s.phase === PHASE.ANIMATING && res) ? res.lines : null,
    flyback: this.flyback ? {
      shapeKey: this.flyback.shapeKey,
      x: this.flyback.x,
      y: this.flyback.y,
      toX: this.flyback.toX,
      toY: this.flyback.toY,
      startedAt: this.flyback.startedAt
    } : null,
    drag: this.drag ? {
      slot: this.drag.slot,
      shapeKey: this.drag.shapeKey,
      x: this.drag.x,
      y: this.drag.y
    } : null
  };
};

// 弹层优先级：结束 > 规则 > 一次性引导。弹层打开时输入层只放行弹层按钮。
GameController.prototype.overlayKind = function () {
  if (!this.state) return null;
  if (this.state.phase === PHASE.OVER) return 'over';
  if (this.showRules) return 'rules';
  if (!this.state.pref.tutorialDone) return 'tutorial';
  return null;
};

GameController.prototype.tapOverlay = function (kind) {
  if (kind === 'tutorial') this.dismissTutorial();
  else if (kind === 'rules') this.setRules(false);
  else if (kind === 'over') this.restart();
};

// CSS 尺寸 -> 逻辑坐标比例；页面在 canvas 就绪时回调。
GameController.prototype.setViewport = function (cssWidth, cssHeight) {
  this.scale = (cssWidth > 0) ? (cssWidth / L.WIDTH) : 1;
};

GameController.prototype._toLogical = function (x, y) {
  return { x: x / this.scale, y: y / this.scale };
};

GameController.prototype.getCellCenter = function (r, c) {
  return layoutLib.cellCenter(this.layout, r, c);
};

GameController.prototype.getSlotRect = function (slot) {
  return this.layout.tray.slots[slot];
};

GameController.prototype.pointToCell = function (x, y) {
  var p = this._toLogical(x, y);
  return layoutLib.cellAt(this.layout, p.x, p.y);
};

GameController.prototype.pointToSlot = function (x, y) {
  var p = this._toLogical(x, y);
  return layoutLib.slotAt(this.layout, p.x, p.y);
};

GameController.prototype.onTouchStart = function (x, y) {
  if (this.state.phase !== PHASE.READY) return false;
  var slot = this.pointToSlot(x, y);
  if (slot === null || !this.state.tray[slot]) return false;
  var p = this._toLogical(x, y);
  this.drag = { slot: slot, shapeKey: this.state.tray[slot], x: p.x, y: p.y };
  this._render();
  return true;
};

GameController.prototype.onTouchMove = function (x, y) {
  if (!this.drag) return false;
  var p = this._toLogical(x, y);
  this.drag.x = p.x;
  this.drag.y = p.y;
  this._render();
  return true;
};

GameController.prototype.onTouchEnd = function (x, y) {
  if (!this.drag) return false;
  var drag = this.drag;
  this.drag = null;
  var target = this.pointToCell(x, y);
  if (!target) {
    // 越界：残影回弹到原槽位，不落子、不落盘。
    this._startFlyback(drag);
    this._render();
    return false;
  }
  return this.dispatch(drag.slot, target.r, target.c);
};

GameController.prototype.onTouchCancel = function () {
  if (!this.drag) return false;
  var drag = this.drag;
  this.drag = null;
  this._startFlyback(drag);
  this._render();
  return true;
};

GameController.prototype._startFlyback = function (drag) {
  var rect = this.getSlotRect(drag.slot);
  this.flyback = {
    shapeKey: drag.shapeKey,
    x: drag.x,
    y: drag.y,
    toX: rect.x + rect.w / 2,
    toY: rect.y + rect.h / 2,
    startedAt: Date.now()
  };
  var self = this;
  if (this.flybackTimer !== null) clearTimeout(this.flybackTimer);
  this.flybackTimer = setTimeout(function () {
    self.flybackTimer = null;
    self.flyback = null;
    self._render();
  }, FLYBACK_MS);
};

GameController.prototype._shake = function () {
  var self = this;
  this.shake = false;
  this._render();
  this.shake = true;
  this.shakeStartedAt = Date.now();
  this._render();
  if (this.shakeTimer !== null) clearTimeout(this.shakeTimer);
  this.shakeTimer = setTimeout(function () {
    self.shake = false;
    self.shakeTimer = null;
    self._render();
  }, C.INVALID_SHAKE_MS);
};

GameController.prototype._clearCommitTimer = function () {
  if (this.commitTimer !== null) {
    clearTimeout(this.commitTimer);
    this.commitTimer = null;
  }
};

GameController.prototype.persist = function () {
  storage.saveSession(stateCore.toSession(this.state), this.state.best);
};

GameController.prototype.dispatch = function (slot, r, c) {
  // 动画期输入锁：直接丢弃，不排队。
  if (this.state.phase !== PHASE.READY) return false;
  var outcome = engine.applyPlacement(this.state, slot, r, c);
  if (!outcome.accepted) {
    if (outcome.reason === 'invalid_place') this._shake();
    return false;
  }

  this.state = outcome.state;
  this.animTickStart = null;
  this._render();          // 立即更新盘面，触发消除动画
  this.persist();          // 每次有效放置/消除后落盘
  audio.play(outcome.result.lineCount > 0 ? 'clear' : 'place');

  var self = this;
  this._clearCommitTimer();
  // 180ms 兜底提交：渲染循环正常时由 tick() 提交；setTimeout 保证后台/掉帧也不卡输入。
  this.commitTimer = setTimeout(function () {
    self.commitTimer = null;
    self._commit();
  }, C.ANIM_MS);
  return true;
};

// 动画提交：由渲染循环按时间轴调用，以 setTimeout 兜底，重复调用安全。
GameController.prototype._commit = function () {
  if (!this.state || this.state.phase !== PHASE.ANIMATING) {
    this._clearCommitTimer();
    return;
  }
  this._clearCommitTimer();
  this.state = stateCore.commitPlacement(this.state);
  this.animTickStart = null;
  this._render();
  this.persist();
  if (this.state.phase === PHASE.OVER) audio.play('over');
};

// 每帧调用：ANIMATING 满 ANIM_MS 后提交，替代纯 setTimeout 的计时。
GameController.prototype.tick = function (now) {
  if (!this.state) return;
  if (this.state.phase !== PHASE.ANIMATING) {
    this.animTickStart = null;
    return;
  }
  if (this.animTickStart === null) {
    this.animTickStart = (typeof now === 'number') ? now : Date.now();
    return;
  }
  if (now - this.animTickStart >= C.ANIM_MS) this._commit();
};

GameController.prototype.isAnimating = function () {
  return !!this.state && this.state.phase === PHASE.ANIMATING;
};

GameController.prototype.isDragging = function () {
  return !!this.drag;
};

GameController.prototype.isShaking = function () {
  return this.shake === true;
};

GameController.prototype.hasFlyback = function () {
  return !!this.flyback;
};

GameController.prototype._finishPendingCommit = function () {
  this._clearCommitTimer();
  this.state = stateCore.commitPlacement(this.state);
};

GameController.prototype.onHide = function () {
  // 动画中切后台：先提交为稳定态再落盘。
  this._finishPendingCommit();
  this.persist();
};

GameController.prototype.onShow = function () {
  // 回前台：动画时钟归零（R4），抖动立即收敛，重绘一帧。
  this.animTickStart = null;
  if (this.shakeTimer !== null) {
    clearTimeout(this.shakeTimer);
    this.shakeTimer = null;
  }
  this.shake = false;
  this._render();
};

GameController.prototype.restart = function (seed) {
  this._clearCommitTimer();
  if (this.shakeTimer !== null) {
    clearTimeout(this.shakeTimer);
    this.shakeTimer = null;
  }
  if (this.flybackTimer !== null) {
    clearTimeout(this.flybackTimer);
    this.flybackTimer = null;
  }
  var s = (seed === undefined || seed === null) ? this._newSeed() : (seed >>> 0);
  var best = this.state.best;
  var pref = this.state.pref;
  this.state = stateCore.createNewGame(s, best, pref);
  this.drag = null;
  this.flyback = null;
  this.animTickStart = null;
  this.shake = false;
  this.showRules = false;
  this._render();
  this.persist();
};

GameController.prototype.toggleMute = function () {
  var pref = this.state.pref;
  pref.muted = !pref.muted;
  storage.setPref(pref);
  audio.setMuted(pref.muted);
  this._render();
};

GameController.prototype.dismissTutorial = function () {
  this.state.pref.tutorialDone = true;
  storage.setPref(this.state.pref);
  this._render();
};

GameController.prototype.setRules = function (visible) {
  this.showRules = !!visible;
  this._render();
};

GameController.prototype.getState = function () {
  var s = this.state;
  return {
    phase: s.phase,
    cells: s.cells.slice(),
    tray: s.tray.slice(),
    score: s.score,
    best: s.best,
    rngState: s.rngState,
    seed: s.seed,
    pref: {
      v: s.pref.v,
      muted: s.pref.muted,
      tutorialDone: s.pref.tutorialDone
    },
    pending: s.pending
  };
};

GameController.prototype.destroy = function () {
  this._clearCommitTimer();
  if (this.shakeTimer !== null) {
    clearTimeout(this.shakeTimer);
    this.shakeTimer = null;
  }
  if (this.flybackTimer !== null) {
    clearTimeout(this.flybackTimer);
    this.flybackTimer = null;
  }
  this.flyback = null;
  audio.destroy();
};

module.exports = GameController;
