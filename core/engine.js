'use strict';
var C = require('./constants');
var board = require('./board');
var shapes = require('./shapes');
var createRng = require('./rng').createRng;

// 纯状态转移：不接触任何设备能力，不写存储。
// reason ∈ locked / invalid_slot / invalid_place。
function applyPlacement(state, slot, r, c) {
  if (!state || state.phase !== C.PHASE.READY) {
    return { accepted: false, reason: 'locked', state: state };
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= C.TRAY_SIZE) {
    return { accepted: false, reason: 'invalid_slot', state: state };
  }
  var key = state.tray && state.tray[slot];
  if (!shapes.isValidKey(key)) {
    return { accepted: false, reason: 'invalid_slot', state: state };
  }
  var check = board.canPlace(state.cells, key, r, c);
  if (!check.ok) {
    return { accepted: false, reason: 'invalid_place', state: state };
  }

  var placed = board.place(state.cells, key, r, c);
  var lines = board.findFullLines(placed.cells);
  var cleared = board.clearLines(placed.cells, lines);
  var lineCount = lines.rows.length + lines.cols.length;
  var gained = check.indices.length * C.SCORE_PER_CELL + C.clearScore(lineCount);

  var tray = state.tray.slice();
  tray[slot] = null;
  var rng = createRng(state.seed);
  rng.setState(state.rngState);
  var refilled = board.isTrayEmpty(tray);
  if (refilled) tray = shapes.drawShapes(rng, C.TRAY_SIZE);
  var rngState = rng.getState();

  var nextPhase = board.hasAnyPlacement(cleared.cells, tray) ? C.PHASE.READY : C.PHASE.OVER;
  var score = state.score + gained;
  var result = {
    slot: slot,
    shapeKey: key,
    anchor: { r: r, c: c },
    placedIndices: check.indices.slice(),
    placedCount: check.indices.length,
    lines: { rows: lines.rows.slice(), cols: lines.cols.slice() },
    clearedIndices: cleared.cleared,
    lineCount: lineCount,
    placeScore: check.indices.length * C.SCORE_PER_CELL,
    clearScore: C.clearScore(lineCount),
    gained: gained,
    refilled: refilled
  };
  var next = {
    phase: C.PHASE.ANIMATING,
    cells: cleared.cells,
    tray: tray,
    score: score,
    best: Math.max(state.best, score),
    rngState: rngState,
    seed: state.seed,
    pref: state.pref,
    pending: { nextPhase: nextPhase, result: result }
  };
  return { accepted: true, state: next, result: result, reason: null };
}

// 动画提交：ANIMATING -> pending.nextPhase，清空 pending。
function commitPlacement(state) {
  if (!state || state.phase !== C.PHASE.ANIMATING) return state;
  var pending = state.pending || { nextPhase: C.PHASE.READY };
  return {
    phase: pending.nextPhase,
    cells: state.cells,
    tray: state.tray,
    score: state.score,
    best: state.best,
    rngState: state.rngState,
    seed: state.seed,
    pref: state.pref,
    pending: null
  };
}

module.exports = {
  applyPlacement: applyPlacement,
  commitPlacement: commitPlacement
};
