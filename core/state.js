'use strict';
var C = require('./constants');
var board = require('./board');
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
  if (!board.isValidCells(s.cells)) return false;
  if (!Number.isFinite(s.score) || s.score < 0) return false;
  if (typeof s.won !== 'boolean' || typeof s.keepPlaying !== 'boolean') return false;
  if (!Number.isInteger(s.rngState) || s.rngState < 0 || s.rngState > 0xffffffff) return false;
  if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 0xffffffff) return false;
  // phase 是 v1 快照的兼容扩展字段：旧快照允许缺失；存在时必须是合法枚举。
  if (s.phase !== undefined &&
      [C.PHASE.READY, C.PHASE.MOVING, C.PHASE.WON, C.PHASE.LOST].indexOf(s.phase) === -1) {
    return false;
  }
  return true;
}

function sanitizeBest(v) {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function createNewGame(seed, best, pref) {
  var s = seed >>> 0;
  var rng = createRng(s);
  var cells = board.createEmptyBoard();
  board.spawnTile(cells, rng);
  board.spawnTile(cells, rng);
  return {
    phase: C.PHASE.READY,
    cells: cells,
    score: 0,
    best: sanitizeBest(best),
    won: false,
    keepPlaying: false,
    rngState: rng.getState(),
    seed: s,
    pref: isValidPref(pref) ? pref : defaultPref(),
    pending: null
  };
}

// 冷启动 phase 还原规则（QA-DEF-002）：
// 1) won && !keepPlaying => WON，确保胜利弹层与「继续挑战」入口重新出现；
//    won 只表示"曾达成 2048"，继续挑战后会永久保留，不能否决后续 LOST。
// 2) 明确落盘为 LOST，或棋盘已无路可走 => LOST。后者兜底覆盖动画中间态：
//    MOVING 期 toSession 将 phase 归一化为 READY，动画期进程死亡也能恢复失败弹层。
// 3) 其余情况（含旧版无 phase 字段且仍有路的快照）=> READY。
function restoredPhase(session) {
  if (session.won && !session.keepPlaying) return C.PHASE.WON;
  if (session.phase === C.PHASE.LOST || !board.hasMoves(session.cells)) return C.PHASE.LOST;
  return C.PHASE.READY;
}

function restoreGame(session, best, pref) {
  if (!isValidSession(session)) return null;
  var rng = createRng(session.seed);
  rng.setState(session.rngState);
  return {
    phase: restoredPhase(session),
    cells: board.cloneCells(session.cells),
    score: Math.floor(session.score),
    best: Math.max(sanitizeBest(best), Math.floor(session.score)),
    won: session.won,
    keepPlaying: session.keepPlaying,
    rngState: rng.getState(),
    seed: session.seed,
    pref: isValidPref(pref) ? pref : defaultPref(),
    pending: null
  };
}

function toSession(state) {
  // 持久化 phase，使冷启动能还原终局态。MOVING 是动画中间态，落盘归一化为 READY；
  // 终局态按实际保存，restoreGame 再结合 won/keepPlaying 做兼容推导。
  var phase = state.phase;
  if (phase !== C.PHASE.WON && phase !== C.PHASE.LOST) phase = C.PHASE.READY;
  return {
    v: 1,
    phase: phase,
    cells: board.cloneCells(state.cells),
    score: state.score,
    won: state.won,
    keepPlaying: state.keepPlaying,
    rngState: state.rngState >>> 0,
    seed: state.seed >>> 0,
    savedAt: Date.now()
  };
}

function applyMove(state, direction) {
  if (state.phase !== C.PHASE.READY) {
    return { state: state, accepted: false, reason: 'locked' };
  }
  var rng = createRng(state.seed);
  rng.setState(state.rngState);
  var res = engine.move(state.cells, direction, rng);
  if (!res.moved) return { state: state, accepted: false, reason: 'invalid' };

  var score = state.score + res.gained;
  var best = Math.max(state.best, score);
  var newRecord = score > state.best;
  var won = state.won;
  var nextPhase = C.PHASE.READY;
  if (res.cells.indexOf(C.TARGET) !== -1 && !state.won) {
    won = true;
    nextPhase = state.keepPlaying ? C.PHASE.READY : C.PHASE.WON;
  } else if (!board.hasMoves(res.cells)) {
    nextPhase = C.PHASE.LOST;
  }
  return {
    state: {
      phase: C.PHASE.MOVING,
      cells: res.cells,
      score: score,
      best: best,
      won: won,
      keepPlaying: state.keepPlaying,
      rngState: rng.getState(),
      seed: state.seed,
      pref: state.pref,
      pending: { nextPhase: nextPhase, won: won }
    },
    accepted: true,
    result: res,
    newRecord: newRecord,
    nextPhase: nextPhase
  };
}

function commitMove(state) {
  if (state.phase !== C.PHASE.MOVING) return state;
  var pending = state.pending || { nextPhase: C.PHASE.READY, won: state.won };
  return {
    phase: pending.nextPhase,
    cells: state.cells,
    score: state.score,
    best: state.best,
    won: pending.won,
    keepPlaying: state.keepPlaying,
    rngState: state.rngState,
    seed: state.seed,
    pref: state.pref,
    pending: null
  };
}

function continueGame(state) {
  if (state.phase !== C.PHASE.WON) return state;
  return {
    phase: C.PHASE.READY,
    cells: state.cells,
    score: state.score,
    best: state.best,
    won: state.won,
    keepPlaying: true,
    rngState: state.rngState,
    seed: state.seed,
    pref: state.pref,
    pending: null
  };
}

module.exports = {
  defaultPref: defaultPref,
  isValidPref: isValidPref,
  isValidSession: isValidSession,
  sanitizeBest: sanitizeBest,
  createNewGame: createNewGame,
  restoreGame: restoreGame,
  toSession: toSession,
  applyMove: applyMove,
  commitMove: commitMove,
  continueGame: continueGame
};
