'use strict';
// 控制器：连接 core（纯逻辑）与页面。自身不接触 wx API，
// 所有设备能力都经 services/storage.js 与 services/audio.js。
var C = require('../core/constants');
var stateCore = require('../core/state');
var storage = require('../services/storage');
var audio = require('../services/audio');

var PHASE = C.PHASE;
var LAYOUT = C.LAYOUT;

function GameController(page) {
  this.page = page;
  this.state = null;
  this.tileIds = new Array(C.CELL_COUNT).fill(null);
  this.nextTileId = 1;
  this.animMap = {};
  this.commitTimer = null;
  this.shakeTimer = null;
  this.recordTimer = null;
  this.showRules = false;
  this.shake = false;
  this.newRecord = false;
  this.init();
}

GameController.prototype._newId = function () {
  return this.nextTileId++;
};

GameController.prototype._newSeed = function () {
  var s = storage.getDebugSeed();
  return (s === null ? (Date.now() >>> 0) : s) >>> 0;
};

GameController.prototype._x = function (index) {
  return LAYOUT.PAD + (index % C.SIZE) * (LAYOUT.CELL + LAYOUT.GAP);
};

GameController.prototype._y = function (index) {
  return LAYOUT.PAD + Math.floor(index / C.SIZE) * (LAYOUT.CELL + LAYOUT.GAP);
};

GameController.prototype.init = function () {
  var best = storage.getBest();
  var pref = storage.getPref();
  var session = storage.getSession();
  this.state = stateCore.restoreGame(session, best, pref) ||
    stateCore.createNewGame(this._newSeed(), best, pref);
  audio.setMuted(this.state.pref.muted);

  // 给开局的两块分配稳定 id，避免首次渲染时从原点飞入。
  this.tileIds = new Array(C.CELL_COUNT).fill(null);
  this.animMap = {};
  for (var i = 0; i < C.CELL_COUNT; i++) {
    if (this.state.cells[i] > 0) {
      this.tileIds[i] = this._newId();
      this.animMap[i] = 'spawn';
    }
  }
  this.persist();
  this.sync();
};

// 依据引擎返回的 trace 迁移 tile id；同一目标格发生碰撞即视为被合并掉。
GameController.prototype._applyTileIds = function (result) {
  var prev = this.tileIds;
  var next = new Array(C.CELL_COUNT).fill(null);
  var trace = result.trace || [];
  for (var i = 0; i < trace.length; i++) {
    var t = trace[i];
    var id = prev[t.from] || this._newId();
    if (next[t.to] != null) continue; // 被合并的那一块 id 退役
    next[t.to] = id;
  }
  if (result.spawned) next[result.spawned.index] = this._newId();
  this.tileIds = next;
};

GameController.prototype.sync = function () {
  var cells = this.state.cells;
  var tiles = [];
  for (var i = 0; i < C.CELL_COUNT; i++) {
    if (cells[i] > 0) {
      tiles.push({
        id: this.tileIds[i] || this._newId(),
        value: cells[i],
        level: cells[i] <= C.TARGET ? cells[i] : 'super',
        x: this._x(i),
        y: this._y(i),
        anim: this.animMap[i] || ''
      });
    }
  }
  var phase = this.state.phase;
  this.page.setData({
    tiles: tiles,
    score: this.state.score,
    best: this.state.best,
    phase: phase,
    won: this.state.won,
    keepPlaying: this.state.keepPlaying,
    muted: this.state.pref.muted,
    showTutorial: !this.state.pref.tutorialDone,
    showRules: this.showRules,
    shake: this.shake,
    newRecord: this.newRecord,
    result: phase === PHASE.WON ? 'won' : (phase === PHASE.LOST ? 'lost' : '')
  });
};

GameController.prototype.persist = function () {
  // 失败降级由 storage 内部处理（写满时只存 best），这里永不抛错。
  storage.saveSession(stateCore.toSession(this.state), this.state.best);
};

GameController.prototype._clearCommitTimer = function () {
  if (this.commitTimer !== null) {
    clearTimeout(this.commitTimer);
    this.commitTimer = null;
  }
};

GameController.prototype._shake = function () {
  var self = this;
  this.shake = false;
  this.sync();
  this.shake = true;
  this.sync();
  if (this.shakeTimer !== null) clearTimeout(this.shakeTimer);
  this.shakeTimer = setTimeout(function () {
    self.shake = false;
    self.shakeTimer = null;
    self.sync();
  }, C.INVALID_SHAKE_MS);
};

GameController.prototype._markRecord = function () {
  var self = this;
  this.newRecord = true;
  if (this.recordTimer !== null) clearTimeout(this.recordTimer);
  this.recordTimer = setTimeout(function () {
    self.newRecord = false;
    self.recordTimer = null;
    self.sync();
  }, 2200);
};

GameController.prototype.dispatch = function (direction) {
  if (C.DIRECTIONS.indexOf(direction) === -1) return false;
  // 动画期输入锁：直接丢弃新滑动，不排队、不惩罚。
  if (this.state.phase !== PHASE.READY) return false;

  var outcome = stateCore.applyMove(this.state, direction);
  if (!outcome.accepted) {
    if (outcome.reason === 'invalid') this._shake();
    return false;
  }

  this.state = outcome.state;
  this._applyTileIds(outcome.result);
  this.animMap = {};
  var merges = outcome.result.merges || [];
  for (var i = 0; i < merges.length; i++) this.animMap[merges[i].index] = 'pop';
  if (outcome.result.spawned) this.animMap[outcome.result.spawned.index] = 'spawn';

  this.sync();          // 立即更新 x/y，触发 transform 过渡
  this.persist();       // 每次有效移动后落盘
  audio.play(merges.length > 0 ? 'merge' : 'spawn');
  if (outcome.newRecord) this._markRecord();

  var self = this;
  this._clearCommitTimer();
  // 180ms 兜底提交：绝不因动画未完成而卡住下一次输入。
  this.commitTimer = setTimeout(function () {
    self.commitTimer = null;
    self.state = stateCore.commitMove(self.state);
    self.sync();
    self.persist();
    if (self.state.phase === PHASE.WON) audio.play('win');
    if (self.state.phase === PHASE.LOST) audio.play('lose');
  }, C.MOVE_MS);
  return true;
};

GameController.prototype._finishPendingCommit = function () {
  if (this.commitTimer === null) return;
  this._clearCommitTimer();
  this.state = stateCore.commitMove(this.state);
  this.sync();
  this.persist();
};

GameController.prototype.onHide = function () {
  // 动画中切后台：先提交再落盘，保证前后台进度一致。
  this._finishPendingCommit();
  this.persist();
};

GameController.prototype.restart = function (seed) {
  this._clearCommitTimer();
  var s = (seed === undefined || seed === null) ? this._newSeed() : (seed >>> 0);
  var best = this.state.best;
  var pref = this.state.pref;
  this.state = stateCore.createNewGame(s, best, pref);
  this.tileIds = new Array(C.CELL_COUNT).fill(null);
  this.animMap = {};
  for (var i = 0; i < C.CELL_COUNT; i++) {
    if (this.state.cells[i] > 0) {
      this.tileIds[i] = this._newId();
      this.animMap[i] = 'spawn';
    }
  }
  this.showRules = false;
  this.shake = false;
  this.newRecord = false;
  this.sync();
  this.persist();
};

GameController.prototype.continueGame = function () {
  this.state = stateCore.continueGame(this.state);
  this.sync();
  this.persist();
};

GameController.prototype.toggleMute = function () {
  var pref = this.state.pref;
  pref.muted = !pref.muted;
  storage.setPref(pref);
  audio.setMuted(pref.muted);
  this.sync();
};

GameController.prototype.dismissTutorial = function () {
  this.state.pref.tutorialDone = true;
  storage.setPref(this.state.pref);
  this.sync();
};

GameController.prototype.setRules = function (visible) {
  this.showRules = !!visible;
  this.sync();
};

GameController.prototype.getState = function () {
  var s = this.state;
  return {
    phase: s.phase,
    cells: s.cells.slice(),
    score: s.score,
    best: s.best,
    won: s.won,
    keepPlaying: s.keepPlaying,
    seed: s.seed,
    rngState: s.rngState,
    muted: s.pref.muted,
    tutorialDone: s.pref.tutorialDone
  };
};

GameController.prototype.destroy = function () {
  this._clearCommitTimer();
  if (this.shakeTimer !== null) clearTimeout(this.shakeTimer);
  if (this.recordTimer !== null) clearTimeout(this.recordTimer);
  audio.destroy();
};

module.exports = GameController;
