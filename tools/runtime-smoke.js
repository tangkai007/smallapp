'use strict';
// 宿主层冒烟：node tools/runtime-smoke.js
// 用假 wx/Canvas/rAF 走真实入口，验证「启动 -> 引导 -> 拖放 -> 提交 -> 回弹 -> 规则 -> 静音 -> 前后台」。

var assert = require('assert');
var fake = require('./fake-canvas');
var boardCore = require('../core/board');
var C = require('../core/constants');

var canvas = fake.createCanvas();
var storage = {};
var handlers = {};
var rafQueue = [];

global.requestAnimationFrame = function (cb) {
  rafQueue.push(cb);
  return rafQueue.length;
};

global.wx = {
  createCanvas: function () { return canvas; },
  getWindowInfo: function () {
    return {
      windowWidth: 375, windowHeight: 812, pixelRatio: 3,
      safeArea: { top: 44, bottom: 778, left: 0, right: 375 }
    };
  },
  getMenuButtonBoundingClientRect: function () {
    return { top: 48, bottom: 80, left: 278, right: 365, width: 87, height: 32 };
  },
  onTouchStart: function (fn) { handlers.start = fn; },
  onTouchMove: function (fn) { handlers.move = fn; },
  onTouchEnd: function (fn) { handlers.end = fn; },
  onTouchCancel: function (fn) { handlers.cancel = fn; },
  onHide: function (fn) { handlers.hide = fn; },
  onShow: function (fn) { handlers.show = fn; },
  getStorageSync: function (k) { return storage[k] === undefined ? '' : storage[k]; },
  setStorageSync: function (k, v) { storage[k] = v; }
};

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

function frame() {
  var batch = rafQueue;
  rafQueue = [];
  batch.forEach(function (cb) { cb(Date.now()); });
}

var bootstrap = require('../runtime/bootstrap');
var env = bootstrap.start();
var ctrl = env.controller;
var layout = env.layout;

function css(p) {
  return { identifier: 1, clientX: p.x * layout.scale, clientY: p.y * layout.scale };
}
function evStart(p) {
  var t = css(p);
  return { touches: [t], changedTouches: [t] };
}
function evMove(p) {
  var t = css(p);
  return { touches: [t], changedTouches: [t] };
}
function evEnd(p) {
  var t = css(p);
  return { touches: [], changedTouches: [t] };
}
function tap(p) {
  handlers.start(evStart(p));
  handlers.end(evEnd(p));
}
function firstMove() {
  for (var s = 0; s < C.TRAY_SIZE; s++) {
    if (!ctrl.state.tray[s]) continue;
    for (var r = 0; r < C.SIZE; r++) {
      for (var c = 0; c < C.SIZE; c++) {
        if (boardCore.canPlace(ctrl.state.cells, ctrl.state.tray[s], r, c).ok) {
          return { slot: s, r: r, c: c };
        }
      }
    }
  }
  return null;
}
function occupiedSlot() {
  for (var s = 0; s < C.TRAY_SIZE; s++) if (ctrl.state.tray[s]) return s;
  return null;
}

console.log('runtime-smoke.js');

test('入口装配：画布按 dpr 放大、循环已调度、首帧完成绘制', function () {
  assert.ok(env && ctrl && layout, 'start 返回值');
  assert.strictEqual(canvas.width, 375 * 3);
  assert.strictEqual(canvas.height, 812 * 3);
  assert.ok(rafQueue.length > 0, 'rAF 应已排程');
  frame();
  assert.ok(canvas._ctx.calls.fillRect > 50, '首帧应有绘制');
  assert.strictEqual(canvas._ctx.calls.setTransform, 1, '每帧只设一次变换');
});

test('首次进入弹出新手引导，点击按钮后关闭', function () {
  assert.strictEqual(ctrl.overlayKind(), 'tutorial');
  var scene = require('../render/scene');
  var geo = scene.overlayGeometry(layout, 'tutorial');
  tap({ x: geo.button.x + geo.button.w / 2, y: geo.button.y + geo.button.h / 2 });
  assert.strictEqual(ctrl.state.pref.tutorialDone, true);
  assert.strictEqual(ctrl.overlayKind(), null);
});

test('引导层打开时棋盘与托盘不接收拖拽（命中优先级）', function () {
  ctrl.state.pref.tutorialDone = false;
  ctrl._render();
  var move = firstMove();
  var rect = layout.tray.slots[move.slot];
  handlers.start(evStart({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }));
  handlers.end(evEnd({ x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 }));
  assert.strictEqual(ctrl.state.score, 0, '弹层期间不得落子');
  assert.strictEqual(ctrl.isDragging(), false);
  ctrl.state.pref.tutorialDone = true;
  ctrl._render();
});

test('托盘拖到棋盘：命中格、落子、进动画、消除/补块后回 READY', function () {
  var move = firstMove();
  assert.ok(move, '应有合法落点');
  var slot = layout.tray.slots[move.slot];
  var center = require('../runtime/layout').cellCenter(layout, move.r, move.c);
  handlers.start(evStart({ x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 }));
  handlers.move(evMove(center));
  handlers.end(evEnd(center));
  assert.strictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  assert.ok(ctrl.state.score > 0, '应得分');
  assert.ok(storage['bp.session'], '落子后应落盘');
  var t = Date.now();
  ctrl.tick(t);
  ctrl.tick(t + C.ANIM_MS + 5);
  assert.notStrictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  frame();
  assert.strictEqual(canvas._ctx.calls.setTransform >= 2, true);
});

test('拖出棋盘外松手：回弹、不改分、不落盘新增', function () {
  var slotIndex = occupiedSlot();
  assert.notStrictEqual(slotIndex, null);
  var slot = layout.tray.slots[slotIndex];
  var before = ctrl.state.score;
  var writes = Object.keys(storage).length;
  handlers.start(evStart({ x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 }));
  handlers.move(evMove({ x: 4, y: 4 }));
  handlers.end(evEnd({ x: 4, y: 4 }));
  assert.ok(ctrl.hasFlyback(), '越界应触发回弹动画');
  assert.strictEqual(ctrl.state.score, before);
  assert.strictEqual(Object.keys(storage).length, writes);
  frame();
});

test('规则弹层：HUD 打开、弹层按钮关闭', function () {
  var btn = layout.toolbar.buttons.filter(function (b) { return b.id === 'rules'; })[0];
  tap({ x: btn.x + btn.w / 2, y: btn.y + btn.h / 2 });
  assert.strictEqual(ctrl.overlayKind(), 'rules');
  var scene = require('../render/scene');
  var geo = scene.overlayGeometry(layout, 'rules');
  tap({ x: geo.button.x + geo.button.w / 2, y: geo.button.y + geo.button.h / 2 });
  assert.strictEqual(ctrl.overlayKind(), null);
  frame();
});

test('静音按钮：偏好翻转并落盘', function () {
  var btn = layout.toolbar.buttons.filter(function (b) { return b.id === 'mute'; })[0];
  var before = ctrl.state.pref.muted;
  tap({ x: btn.x + btn.w / 2, y: btn.y + btn.h / 2 });
  assert.strictEqual(ctrl.state.pref.muted, !before);
  assert.strictEqual(storage['bp.pref'].muted, !before);
});

test('切后台：循环停止并提交落盘；回前台：重置动画时钟并恢复循环', function () {
  handlers.hide();
  assert.strictEqual(env.loop.isRunning(), false);
  assert.notStrictEqual(ctrl.state.phase, C.PHASE.ANIMATING);
  handlers.show();
  assert.strictEqual(env.loop.isRunning(), true);
  frame();
  assert.ok(rafQueue.length > 0);
});

test('调试桥默认不注入（未写 bp.debugSeed）', function () {
  assert.strictEqual(typeof GameGlobal, 'undefined');
});

test('全程零联网 API：假 wx 未暴露任何网络方法', function () {
  ['request', 'uploadFile', 'downloadFile', 'connectSocket', 'login'].forEach(function (k) {
    assert.strictEqual(typeof wx[k], 'undefined');
  });
});

console.log('  -> ' + passed + ' passed');
