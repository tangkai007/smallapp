'use strict';

// 渲染与集成冒烟测试：不依赖微信开发者工具，用假 canvas / wx 跑通一帧和一次完整落子。
var assert = require('assert');
var C = require('../core/constants');
var Game = require('../core/game');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

function noop() {}

function makeCtx() {
  return {
    save: noop,
    restore: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    closePath: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    fillText: noop,
    scale: noop,
    setLineDash: noop,
    createLinearGradient: function () { return { addColorStop: noop }; },
    measureText: function (t) { return { width: String(t).length * 8 }; },
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1
  };
}

var info = {
  windowWidth: 390,
  windowHeight: 844,
  pixelRatio: 3,
  safeArea: { top: 47, bottom: 810, left: 0, right: 390 }
};
var capsule = { top: 48, bottom: 88, left: 300, right: 390, width: 90, height: 40 };
var ctx = makeCtx();
var canvas = { width: 0, height: 0, getContext: function () { return ctx; } };
var handlers = {};
var played = 0;

global.wx = {
  createCanvas: function () { return canvas; },
  getWindowInfo: function () { return info; },
  getMenuButtonBoundingClientRect: function () { return capsule; },
  getStorageSync: function () { return ''; },
  setStorageSync: noop,
  vibrateShort: noop,
  createInnerAudioContext: function () {
    return {
      src: '',
      volume: 1,
      obeyMuteSwitch: true,
      playbackRate: 1,
      play: function () { played++; },
      stop: noop
    };
  },
  onTouchStart: function (fn) { handlers.start = fn; },
  onTouchMove: function (fn) { handlers.move = fn; },
  onTouchEnd: function (fn) { handlers.end = fn; },
  onTouchCancel: function (fn) { handlers.cancel = fn; },
  onHide: function (fn) { handlers.hide = fn; },
  onShow: function (fn) { handlers.show = fn; }
};
global.requestAnimationFrame = function () {}; // 不循环，避免测试挂起

var createRenderer = require('../js/render').createRenderer;

function baseUi(theme) {
  return {
    theme: theme || 'wood',
    muted: false,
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
    hint: ''
  };
}

console.log('smoke.test.js');

test('渲染器在四个阶段都能绘制并生成命中区域', function () {
  var r = createRenderer(ctx, info, capsule);
  var g = new Game(1, 0);
  var ui = baseUi();

  r.draw(g, ui);
  assert.ok(r.rects.start, '开始按钮');
  assert.strictEqual(r.hitStart({ x: r.rects.start.x + 2, y: r.rects.start.y + 2 }), true);
  assert.strictEqual(r.hitTheme({ x: r.rects.themeCream.x + 2, y: r.rects.themeCream.y + 2 }), 'cream');

  g.start();
  ui.selected = 0;
  ui.dragging = true;
  ui.left = 0;
  ui.ghost = { top: 0, left: 0 };
  r.draw(g, ui);
  assert.ok(r.rects.pause, '暂停按钮');
  assert.strictEqual(r.trayRects.length, 3);
  assert.strictEqual(r.hitTray({ x: r.trayRects[0].x + 2, y: r.trayRects[0].y + 2 }), 0);

  g.pause();
  r.draw(g, ui);
  assert.ok(r.rects.resume, '继续按钮');

  g.phase = C.PHASE.OVER;
  r.draw(g, ui);
  assert.ok(r.rects.restart, '重开按钮');

  ui.theme = 'cream';
  g.phase = C.PHASE.READY;
  r.draw(g, ui);
});

test('启动、换肤、选中、拖拽、落子整条链路', function () {
  var app = require('../js/app').boot();
  assert.ok(app && app.game && app.renderer);

  // 首帧已绘制，开始页命中区域可用。
  var sound = app.renderer.rects.soundStart;
  handlers.start({ touches: [{ clientX: sound.x + 2, clientY: sound.y + 2 }] });
  assert.strictEqual(app.ui.muted, true);
  handlers.start({ touches: [{ clientX: sound.x + 2, clientY: sound.y + 2 }] });
  assert.strictEqual(app.ui.muted, false);

  var cream = app.renderer.rects.themeCream;
  handlers.start({ touches: [{ clientX: cream.x + 2, clientY: cream.y + 2 }] });
  assert.strictEqual(app.ui.theme, 'cream');

  var start = app.renderer.rects.start;
  handlers.start({ touches: [{ clientX: start.x + 2, clientY: start.y + 2 }] });
  assert.strictEqual(app.game.phase, C.PHASE.PLAYING);

  app.renderer.draw(app.game, app.ui);
  var slot = app.renderer.trayRects[0];
  handlers.start({ touches: [{ clientX: slot.x + slot.w / 2, clientY: slot.y + slot.h / 2 }] });
  assert.strictEqual(app.ui.selected, 0);

  var tx = app.renderer.boardX + app.renderer.cell * 0.5;
  var ty = app.renderer.boardY + app.renderer.boardSize - 6;
  handlers.move({ touches: [{ clientX: tx, clientY: ty }] });
  assert.strictEqual(app.ui.moved, true);
  handlers.end({ changedTouches: [{ clientX: tx, clientY: ty }] });

  assert.strictEqual(app.game.tray[0], null, '第一块已放下');
  assert.ok(app.game.score > 0, '分数有增长');
  assert.strictEqual(app.ui.dragging, false);
  assert.ok(played > 0, '落子音效已触发');
  assert.ok(app.ui.dropAnim, '落块动画已启动');
});

test('三块用完自动补三块', function () {
  var app = require('../js/app').boot();
  app.game.start();
  var lefts = [0, 2, 4];
  for (var i = 0; i < 3; i++) {
    var piece = app.game.tray[i];
    var res = app.game.drop(i, lefts[i]);
    assert.strictEqual(res.ok, true);
  }
  assert.strictEqual(app.game.tray.length, 3);
  assert.strictEqual(app.game.tray[0] === null, false);
});

console.log('\n' + passed + ' passed');
