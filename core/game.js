'use strict';

var C = require('./constants');
var boardLib = require('./board');
var pieces = require('./pieces');
var createRng = require('./rng').createRng;

function Game(seed, best) {
  this.reset(seed, best);
}

Game.prototype.reset = function (seed, best) {
  var s = (typeof seed === 'number' ? seed : Date.now()) >>> 0;
  if (s === 0) s = 1;
  this.seed = s;
  this.rng = createRng(s);
  this.board = boardLib.create();
  this.tray = [];
  this.score = 0;
  this.best = (typeof best === 'number' && best > 0) ? Math.floor(best) : 0;
  this.combo = 0;
  this.maxCombo = 0;
  this.lines = 0;
  this.phase = C.PHASE.READY;
  this.selected = -1;
  this.refill();
};

Game.prototype.start = function () {
  this.phase = C.PHASE.PLAYING;
  this.checkOver();
  return this.phase === C.PHASE.PLAYING;
};

Game.prototype.pause = function () {
  if (this.phase === C.PHASE.PLAYING) this.phase = C.PHASE.PAUSED;
};

Game.prototype.resume = function () {
  if (this.phase === C.PHASE.PAUSED) this.phase = C.PHASE.PLAYING;
};

Game.prototype.refill = function () {
  var i;
  this.tray = [];
  for (i = 0; i < C.TRAY_SIZE; i++) this.tray.push(pieces.randomPiece(this.rng));
  // 兜底：三块都放不下时，把第一块换成 1×1，避免补块直接死局。
  if (!this.hasMoves()) {
    this.tray[0] = pieces.createPiece(pieces.SHAPES[0], this.rng);
  }
};

Game.prototype.hasMoves = function () {
  for (var i = 0; i < this.tray.length; i++) {
    if (this.tray[i] && boardLib.hasAnyPlacement(this.board, this.tray[i])) return true;
  }
  return false;
};

Game.prototype.checkOver = function () {
  if (this.phase === C.PHASE.OVER) return true;
  if (!this.hasMoves()) {
    this.phase = C.PHASE.OVER;
    return true;
  }
  return false;
};

Game.prototype.rotate = function (index) {
  if (this.phase !== C.PHASE.PLAYING) return false;
  var piece = this.tray[index];
  if (!piece) return false;
  var ok = pieces.rotatePiece(piece);
  if (ok) this.selected = index;
  return ok;
};

Game.prototype.drop = function (index, left) {
  if (this.phase !== C.PHASE.PLAYING) return { ok: false, reason: 'phase' };
  var piece = this.tray[index];
  if (!piece) return { ok: false, reason: 'empty' };

  var maxLeft = C.SIZE - piece.w;
  var l = Math.max(0, Math.min(maxLeft, left | 0));
  var top = boardLib.landingRow(this.board, piece.cells, l);
  if (top === null) return { ok: false, reason: 'blocked' };

  var events = [{
    type: 'place',
    index: index,
    piece: piece,
    top: top,
    left: l,
    color: piece.color
  }];

  boardLib.place(this.board, piece.cells, top, l, piece.color);
  this.score += piece.cells.length * C.SCORE.PER_CELL;
  this.tray[index] = null;
  this.selected = -1;

  var combo = 0;
  while (combo < C.MAX_CHAIN) {
    var lines = boardLib.fullLines(this.board);
    var n = lines.rows.length + lines.cols.length;
    if (n === 0) break;

    combo++;
    var gain = (n * C.SCORE.PER_LINE + (n - 1) * C.SCORE.MULTI_LINE_BONUS) * combo;
    boardLib.clearLines(this.board, lines);
    boardLib.collapse(this.board);
    var perfect = boardLib.isPerfectClear(this.board);
    if (perfect) gain += C.SCORE.PERFECT_CLEAR;
    this.score += gain;
    this.lines += n;

    events.push({
      type: 'clear',
      rows: lines.rows,
      cols: lines.cols,
      combo: combo,
      gain: gain,
      perfect: perfect
    });
  }

  this.combo = combo;
  if (combo > this.maxCombo) this.maxCombo = combo;

  if (this.tray[0] === null && this.tray[1] === null && this.tray[2] === null) {
    this.refill();
    events.push({ type: 'refill', tray: this.tray });
  }

  if (!this.hasMoves()) {
    this.phase = C.PHASE.OVER;
    events.push({ type: 'over' });
  }

  if (this.score > this.best) {
    this.best = this.score;
    events.push({ type: 'best', best: this.best });
  }

  return { ok: true, events: events, top: top, left: l };
};

// 供调试与后续存档使用；不参与渲染。
Game.prototype.snapshot = function () {
  return {
    v: 1,
    seed: this.seed,
    rngState: this.rng.getState(),
    board: this.board.slice(),
    score: this.score,
    best: this.best,
    combo: this.combo,
    maxCombo: this.maxCombo,
    lines: this.lines,
    phase: this.phase
  };
};

module.exports = Game;
