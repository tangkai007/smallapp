'use strict';

var C = require('../core/constants');
var Game = require('../core/game');
var boardLib = require('../core/board');
var platform = require('./platform');
var createRenderer = require('./render').createRenderer;

function newSeed() {
  return ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0 || 1;
}

function loadPref() {
  var p = platform.getStorage(C.STORAGE.PREF, null);
  if (p && (p.theme === 'wood' || p.theme === 'cream')) return p;
  return { theme: 'wood' };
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
    messageUntil: 0
  };

  function savePref() {
    platform.setStorage(C.STORAGE.PREF, { theme: ui.theme });
  }

  function setTheme(id) {
    if (id !== 'wood' && id !== 'cream') return;
    ui.theme = id;
    pref.theme = id;
    savePref();
  }

  function finishRound() {
    game.reset(newSeed(), game.best);
    game.start();
    ui.selected = -1;
    ui.dragging = false;
    ui.ghost = null;
    ui.invalid = false;
    ui.message = '';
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

  function handleEvents(events) {
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.type === 'place') {
        platform.vibrate('light');
      } else if (e.type === 'clear') {
        ui.message = e.combo > 1 ? '连锁 ×' + e.combo : '消除 +' + e.gain;
        ui.messageUntil = Date.now() + 900;
        platform.vibrate(e.combo > 1 ? 'medium' : 'light');
      } else if (e.type === 'over') {
        platform.vibrate('heavy');
      }
    }
    if (game.best > best) {
      best = game.best;
      platform.setStorage(C.STORAGE.BEST, best);
    }
  }

  function onStart(p) {
    if (game.phase === C.PHASE.READY) {
      if (renderer.hitStart(p)) game.start();
      else {
        var th = renderer.hitTheme(p);
        if (th) setTheme(th);
      }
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
      if (renderer.hitResume(p)) game.resume();
      else if (renderer.hitRestart(p)) finishRound();
      else if (renderer.hitThemeToggle(p)) setTheme(ui.theme === 'wood' ? 'cream' : 'wood');
      return;
    }

    if (game.phase === C.PHASE.PLAYING) {
      if (renderer.hitPause(p)) {
        game.pause();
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

    ui.dragging = false;
    ui.ghost = null;
    ui.invalid = false;

    if (idx < 0) return;

    if (!moved) {
      game.rotate(idx);
      return;
    }

    if (canDrop) {
      var res = game.drop(idx, left);
      if (res.ok) handleEvents(res.events);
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
    if (game.phase === C.PHASE.PLAYING) game.pause();
  });

  function frame() {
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

  return { game: game, renderer: renderer, ui: ui };
}

module.exports = { boot: boot };
