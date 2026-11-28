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

var PHASE = C.PHASE;

function GameController(page) {
  this.page = page || { setData: function () {}, render: function () {} };
  this.state = null;
  this.drag = null;
  this.commitTimer = null;
  this.shakeTimer = null;
  this.scale = 1;
  this.shake = false;
  this.showRules = false;
  this.init();
}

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
    shake: this.shake,
    result: s.phase === PHASE.OVER ? 'over' : '',
    clearing: (s.phase === PHASE.ANIMATING && res) ? res.lines : null,
    drag: this.drag ? {
      slot: this.drag.slot,
      shapeKey: this.drag.shapeKey,
      x: this.drag.x,
      y: this.drag.y
    } : null
  };
};

// CSS 尺寸 -> 逻辑坐标比例；页面在 canvas 就绪时回调。
GameController.prototype.setViewport = function (cssWidth, cssHeight) {
  this.scale = (cssWidth > 0) ? (cssWidth / L.WIDTH) : 1;
};

GameController.prototype._toLogical = function (x, y) {
  return { x: x / this.scale, y: y / this.scale };
};

GameController.prototype.getCellCenter = function (r, c) {
  return {
    x: L.BOARD_LEFT + L.PAD + c * (L.CELL + L.GAP) + L.CELL / 2,
    y: L.BOARD_TOP + L.PAD + r * (L.CELL + L.GAP) + L.CELL / 2
  };
};

GameController.prototype.getSlotRect = function (slot) {
  var left = (L.WIDTH - C.TRAY_SIZE * L.TRAY_SLOT_W - (C.TRAY_SIZE - 1) * L.TRAY_GAP) / 2;
  return {
    x: left + slot * (L.TRAY_SLOT_W + L.TRAY_GAP),
    y: L.TRAY_TOP,
    w: L.TRAY_SLOT_W,
    h: L.TRAY_SLOT_H
  };
};

GameController.prototype.pointToCell = function (x, y) {
  var p = this._toLogical(x, y);
  var innerX = p.x - L.BOARD_LEFT - L.PAD;
  var innerY = p.y - L.BOARD_TOP - L.PAD;
  var c = Math.floor(innerX / (L.CELL + L.GAP));
  var r = Math.floor(innerY / (L.CELL + L.GAP));
  if (r < 0 || r >= C.SIZE || c < 0 || c >= C.SIZE) return null;
  return { r: r, c: c };
};

GameController.prototype.pointToSlot = function (x, y) {
  var p = this._toLogical(x, y);
  for (var i = 0; i < C.TRAY_SIZE; i++) {
    var rect = this.getSlotRect(i);
    if (p.x >= rect.x && p.x <= rect.x + rect.w &&
        p.y >= rect.y && p.y <= rect.y + rect.h) return i;
  }
  return null;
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
    this._render();
    return false;
  }
  return this.dispatch(drag.slot, target.r, target.c);
};

GameController.prototype.onTouchCancel = function () {
  if (!this.drag) return false;
  this.drag = null;
  this._render();
  return true;
};

GameController.prototype._shake = function () {
  var self = this;
  this.shake = false;
  this._render();
  this.shake = true;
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
  this._render();          // 立即更新盘面，触发消除动画
  this.persist();          // 每次有效放置/消除后落盘
  audio.play(outcome.result.lineCount > 0 ? 'clear' : 'place');

  var self = this;
  this._clearCommitTimer();
  // 180ms 兜底提交：绝不因动画未完成而卡住下一次输入（沿用 2048 思路）。
  this.commitTimer = setTimeout(function () {
    self.commitTimer = null;
    self.state = stateCore.commitPlacement(self.state);
    self._render();
    self.persist();
    if (self.state.phase === PHASE.OVER) audio.play('over');
  }, C.ANIM_MS);
  return true;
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

GameController.prototype.restart = function (seed) {
  this._clearCommitTimer();
  if (this.shakeTimer !== null) {
    clearTimeout(this.shakeTimer);
    this.shakeTimer = null;
  }
  var s = (seed === undefined || seed === null) ? this._newSeed() : (seed >>> 0);
  var best = this.state.best;
  var pref = this.state.pref;
  this.state = stateCore.createNewGame(s, best, pref);
  this.drag = null;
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
  audio.destroy();
};

module.exports = GameController;
