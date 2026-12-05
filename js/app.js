'use strict';

var C = require('../core/constants');
var Game = require('../core/game');
var boardLib = require('../core/board');
var platform = require('./platform');
var audio = require('./audio');
var createRenderer = require('./render').createRenderer;

function newSeed() {
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;
}

function loadPref() {
  var p = platform.getStorage(C.STORAGE.PREF, null);
  var out = { theme: 'wood', muted: false, tutorialDone: false };
  if (p) {
    if (p.theme === 'wood' || p.theme === 'cream') out.theme = p.theme;
    if (p.muted === true) out.muted = true;
    if (p.tutorialDone === true) out.tutorialDone = true;
  }
  return out;
}

function loadBest() {
  var v = platform.getStorage(C.STORAGE.BEST, 0);
  return typeof v === 'number' && v > 0 ? Math.floor(v) : 0;
}

function boot() {
  var info = platform.getWindowInfo();
  var canvas = platform.createCanvas();
  if (!canvas) return null;

  var dpr = info.pixelRatio || 1;
  canvas.width = Math.floor(info.windowWidth * dpr);
  canvas.height = Math.floor(info.windowHeight * dpr);

  var ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  var renderer = createRenderer(ctx, info, platform.getCapsule());
  var pref = loadPref();
  var best = loadBest();
  var game = new Game(newSeed(), best);

  var ui = {
    theme: pref.theme,
    muted: pref.muted,
    selected: -1,
    dragging: false,
    moved: false,
    startX: 0,
    startY: 0,
    left: -1,
    ghost: null,
    lastLeft: -1,
    invalid: false,
    message: '',
    messageUntil: 0,
    dropAnim: null,
    particles: [],
    flashRows: null,
    flashCols: null,
    flashUntil: 0,
    shakeUntil: 0,
    shakeMag: 0,
    hint: pref.tutorialDone ? '' : '拖到某一列松手 · 点按方块旋转'
  };

  audio.init();
  audio.setMuted(ui.muted);

  function savePref() {
    platform.setStorage(C.STORAGE.PREF, {
      theme: ui.theme,
      muted: ui.muted,
      tutorialDone: pref.tutorialDone
    });
  }

  function setTheme(id) {
    if (id !== 'wood' && id !== 'cream') return;
    ui.theme = id;
    pref.theme = id;
    savePref();
  }

  function toggleSound() {
    ui.muted = !ui.muted;
    pref.muted = ui.muted;
    audio.setMuted(ui.muted);
    if (!ui.muted && game.phase !== C.PHASE.PLAYING) audio.pauseBgm();
    savePref();
  }

  function finishRound() {
    game.reset(newSeed(), game.best);
    game.start();
    audio.startBgm();
    ui.selected = -1;
    ui.dragging = false;
    ui.ghost = null;
    ui.invalid = false;
    ui.message = '';
    ui.dropAnim = null;
    ui.particles = [];
    ui.flashRows = null;
    ui.flashCols = null;
    ui.hint = '';
  }

  function point(e) {
    var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (!t) return null;
    return { x: t.clientX, y: t.clientY };
  }

  function updateGhost(p) {
    var piece = game.tray[ui.selected];
    if (!piece) return;
    var left = Math.round((p.x - renderer.boardX) / renderer.cell - piece.w / 2);
    left = Math.max(0, Math.min(C.SIZE - piece.w, left));
    ui.left = left;
    ui.lastLeft = left;
    var top = boardLib.landingRow(game.board, piece.cells, left);
    ui.ghost = top === null ? null : { top: top, left: left };
    ui.invalid = top === null;
  }

  function spawnDust(piece, top, left) {
    var cell = renderer.cell;
    for (var i = 0; i < piece.cells.length; i++) {
      var r = piece.cells[i][0];
      var c = piece.cells[i][1];
      ui.particles.push({
        x: renderer.boardX + (left + c + 0.5) * cell,
        y: renderer.boardY + (top + r + 1) * cell,
        vx: (Math.random() - 0.5) * 0.1,
        vy: -0.04 - Math.random() * 0.06,
        life: 220 + Math.random() * 120,
        maxLife: 340,
        size: 1.5 + Math.random() * 2,
        color: piece.color
      });
    }
  }

  function updateParticles(dt) {
    for (var i = ui.particles.length - 1; i >= 0; i--) {
      var p = ui.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        ui.particles.splice(i, 1);
        continue;
      }
      p.vy += 0.0005 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function handleEvents(events) {
    var now = Date.now();
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type === 'place') {
        audio.play('drop');
        platform.vibrate('light');
      } else if (e.type === 'clear') {
        ui.message = e.combo > 1 ? '连锁 ×' + e.combo : '消除 +' + e.gain;
        ui.messageUntil = now + 900;
        ui.flashRows = e.rows;
        ui.flashCols = e.cols;
        ui.flashUntil = now + 180;
        ui.shakeUntil = now + 150;
        ui.shakeMag = e.combo > 1 ? 3.5 : 2.5;
        audio.play(e.combo > 1 ? 'chain' : 'clear', e.combo);
        platform.vibrate(e.combo > 1 ? 'medium' : 'light');
      } else if (e.type === 'over') {
        audio.stopBgm();
        audio.play('over');
        platform.vibrate('heavy');
      }
    }
    if (game.best > best) {
      best = game.best;
      platform.setStorage(C.STORAGE.BEST, best);
    }
  }

  function onStart(p) {
    audio.init();

    if (game.phase === C.PHASE.READY) {
      if (renderer.hitStart(p)) {
        if (game.start()) audio.startBgm();
      } else if (renderer.hitTheme(p)) setTheme(renderer.hitTheme(p));
      else if (renderer.hitSound(p)) toggleSound();
      return;
    }

    if (game.phase === C.PHASE.OVER) {
      if (renderer.hitRestart(p)) finishRound();
      else {
        var th2 = renderer.hitTheme(p);
        if (th2) setTheme(th2);
      }
      return;
    }

    if (game.phase === C.PHASE.PAUSED) {
      if (renderer.hitResume(p)) {
        game.resume();
        audio.resumeBgm();
      } else if (renderer.hitRestart(p)) finishRound();
      else if (renderer.hitThemeToggle(p)) setTheme(ui.theme === 'wood' ? 'cream' : 'wood');
      else if (renderer.hitSound(p)) toggleSound();
      return;
    }

    if (game.phase === C.PHASE.PLAYING) {
      if (ui.dropAnim) return;
      if (renderer.hitPause(p)) {
        game.pause();
        audio.pauseBgm();
        return;
      }
      var idx = renderer.hitTray(p);
      if (idx >= 0 && game.tray[idx]) {
        ui.selected = idx;
        ui.dragging = true;
        ui.moved = false;
        ui.startX = p.x;
        ui.startY = p.y;
        updateGhost(p);
      }
    }
  }

  function onMove(p) {
    if (!ui.dragging || game.phase !== C.PHASE.PLAYING) return;
    if (Math.abs(p.x - ui.startX) + Math.abs(p.y - ui.startY) > 8) ui.moved = true;
    updateGhost(p);
  }

  function onEnd(p) {
    if (!ui.dragging) return;
    if (p) updateGhost(p);

    var idx = ui.selected;
    var moved = ui.moved;
    var left = ui.lastLeft;
    var canDrop = !!ui.ghost;
    var piece = game.tray[idx];

    ui.dragging = false;
    ui.ghost = null;
    ui.invalid = false;

    if (idx < 0 || !piece) return;

    if (!moved) {
      if (game.rotate(idx)) audio.play('rotate');
      return;
    }

    if (canDrop) {
      var beforeBoard = game.board.slice();
      var res = game.drop(idx, left);
      if (res.ok) {
        ui.dropAnim = {
          beforeBoard: beforeBoard,
          piece: piece,
          top: res.top,
          left: res.left,
          start: Date.now(),
          duration: 110
        };
        spawnDust(piece, res.top, res.left);
        ui.shakeUntil = Date.now() + 90;
        ui.shakeMag = 1.8;
        if (!pref.tutorialDone) {
          pref.tutorialDone = true;
          ui.hint = '';
          savePref();
        }
        handleEvents(res.events);
      }
    }
    ui.selected = -1;
    ui.left = -1;
  }

  if (platform.hasWx) {
    wx.onTouchStart(function (e) { var p = point(e); if (p) onStart(p); });
    wx.onTouchMove(function (e) { var p = point(e); if (p) onMove(p); });
    wx.onTouchEnd(function (e) { var p = point(e); onEnd(p); });
    wx.onTouchCancel(function () {
      ui.dragging = false;
      ui.ghost = null;
      ui.invalid = false;
    });
  }

  platform.onHide(function () {
    if (game.phase === C.PHASE.PLAYING) {
      game.pause();
      audio.pauseBgm();
    }
  });

  var last = Date.now();
  function frame() {
    var now = Date.now();
    var dt = Math.min(40, now - last);
    last = now;
    if (ui.dropAnim && now - ui.dropAnim.start >= ui.dropAnim.duration) ui.dropAnim = null;
    updateParticles(dt);
    renderer.draw(game, ui);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(frame);
    else setTimeout(frame, 16);
  }
  frame();

  // 仅当本地显式写入 blockfall.debug 时才暴露调试入口，正式包默认没有。
  if (platform.hasWx && platform.getStorage('blockfall.debug', false)) {
    wx.__BLOCKFALL__ = {
      state: function () { return game.snapshot(); },
      start: function () { return game.start(); },
      drop: function (i, left) { return game.drop(i, left); },
      rotate: function (i) { return game.rotate(i); }
    };
  }

  return { game: game, renderer: renderer, ui: ui, audio: audio };
}

module.exports = { boot: boot };
