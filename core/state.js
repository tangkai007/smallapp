'use strict';
var C = require('./constants');
var board = require('./board');
var shapes = require('./shapes');
var engine = require('./engine');
var createRng = require('./rng').createRng;

function defaultPref() {
  return { v: 1, muted: false, tutorialDone: false };
}

function isValidPref(p) {
  return !!p && p.v === 1 && typeof p.muted === 'boolean' && typeof p.tutorialDone === 'boolean';
}

function isValidSession(s) {
  if (!s || typeof s !== 'object' || s.v !== 1) return false;
  if ([C.PHASE.READY, C.PHASE.ANIMATING, C.PHASE.OVER].indexOf(s.phase) === -1) return false;
  if (!board.isValidCells(s.cells)) return false;
  if (!board.isValidTray(s.tray)) return false;
  if (!Number.isInteger(s.score) || s.score < 0) return false;
  if (!Number.isInteger(s.best) || s.best < 0) return false;
  if (!Number.isInteger(s.rngState) || s.rngState < 0 || s.rngState > 0xffffffff) return false;
  if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff) return false;
  return true;
}

function sanitizeBest(v) {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function createNewGame(seed, best, pref) {
  var s = seed >>> 0;
  var rng = createRng(s);
  var tray = shapes.drawShapes(rng, C.TRAY_SIZE);
  return {
    phase: C.PHASE.READY,
    cells: board.createEmptyBoard(),
    tray: tray,
    score: 0,
    best: sanitizeBest(best),
    rngState: rng.getState(),
    seed: s,
    pref: isValidPref(pref) ? pref : defaultPref(),
    pending: null
  };
}

// 冷启动：合法快照按 savedAt 盘面还原；ANIMATING 落盘时已归一化为 READY，
// 这里再以 hasAnyPlacement 兜底，避免动画期进程死亡后停在死盘。
function restoredPhase(session) {
  if (session.phase === C.PHASE.OVER) return C.PHASE.OVER;
  if (!board.hasAnyPlacement(session.cells, session.tray)) return C.PHASE.OVER;
  return C.PHASE.READY;
}

function restoreGame(snapshot, best, pref) {
  if (!isValidSession(snapshot)) return null;
  return {
    phase: restoredPhase(snapshot),
    cells: board.cloneCells(snapshot.cells),
    tray: snapshot.tray.slice(),
    score: Math.floor(snapshot.score),
    best: Math.max(sanitizeBest(snapshot.best), sanitizeBest(best), Math.floor(snapshot.score)),
    rngState: snapshot.rngState >>> 0,
    seed: snapshot.seed >>> 0,
    pref: isValidPref(pref) ? pref : defaultPref(),
    pending: null
  };
}

function toSession(state) {
  // ANIMATING 是动画中间态，落盘归一化为 READY；OVER 保持以便冷启动还原结算层。
  var phase = state.phase === C.PHASE.OVER ? C.PHASE.OVER : C.PHASE.READY;
  return {
    v: 1,
    phase: phase,
    cells: board.cloneCells(state.cells),
    tray: state.tray.slice(),
    score: state.score,
    best: state.best,
    rngState: state.rngState >>> 0,
    seed: state.seed >>> 0,
    savedAt: Date.now()
  };
}

module.exports = {
  defaultPref: defaultPref,
  isValidPref: isValidPref,
  isValidSession: isValidSession,
  sanitizeBest: sanitizeBest,
  createNewGame: createNewGame,
  restoreGame: restoreGame,
  restoredPhase: restoredPhase,
  toSession: toSession,
  applyPlacement: engine.applyPlacement,
  commitPlacement: engine.commitPlacement
};
