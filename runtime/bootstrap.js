'use strict';
// 小游戏启动：创建全局画布 -> 计算布局 -> 装配控制器/渲染/输入/循环。
// 只在这里接触 wx 的窗口、事件与生命周期能力，玩法逻辑仍在 core/。

var layoutLib = require('./layout');
var createLoop = require('./loop').createLoop;
var input = require('./input');
var scene = require('../render/scene');
var GameController = require('../controllers/game-controller');
var storage = require('../services/storage');

function num(v) {
  return (typeof v === 'number' && isFinite(v) && v > 0) ? v : 0;
}

function windowInfo(api) {
  var info = null;
  try {
    if (typeof api.getWindowInfo === 'function') info = api.getWindowInfo();
  } catch (e) {
    info = null;
  }
  if (!info) {
    try {
      info = api.getSystemInfoSync();
    } catch (e2) {
      info = null;
    }
  }
  info = info || {};

  var menuBottom = 0;
  try {
    if (typeof api.getMenuButtonBoundingClientRect === 'function') {
      var rect = api.getMenuButtonBoundingClientRect();
      if (rect && num(rect.bottom)) menuBottom = rect.bottom;
    }
  } catch (e3) {
    menuBottom = 0;
  }

  return {
    width: num(info.windowWidth) || num(info.screenWidth) || 375,
    height: num(info.windowHeight) || num(info.screenHeight) || 667,
    dpr: num(info.pixelRatio) || 1,
    safeArea: info.safeArea || null,
    menuBottom: menuBottom
  };
}

function createRenderer(ctx, layout) {
  var renderer = {
    vm: null,
    dirty: true,
    render: function (vm) {
      renderer.vm = vm;
      renderer.dirty = true;
    },
    draw: function (now) {
      if (!renderer.dirty) return;
      renderer.dirty = false;
      var t = layout.dpr * layout.scale;
      ctx.setTransform(t, 0, 0, t, 0, 0);
      scene.draw(ctx, renderer.vm, layout, now);
    }
  };
  return renderer;
}

function installDebugBridge(controller) {
  if (storage.getDebugSeed() === null) return;
  var g = (typeof GameGlobal !== 'undefined') ? GameGlobal : null;
  if (!g) return;
  g.__BP__ = {
    getState: function () { return controller.getState(); },
    dispatch: function (slot, r, c) { return controller.dispatch(slot, r, c); },
    restart: function (seed) { return controller.restart(seed); }
  };
}

function setupAudio(api) {
  try {
    if (typeof api.setInnerAudioOption === 'function') {
      api.setInnerAudioOption({ obeyMuteSwitch: false, mixWithOther: true });
    }
  } catch (e) {
    /* 能力不足时忽略：音效仍按默认策略静默降级 */
  }
}

function start() {
  if (typeof wx === 'undefined' || typeof wx.createCanvas !== 'function') return null;

  var canvas = wx.createCanvas();
  var ctx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return null;

  var info = windowInfo(wx);
  var layout = layoutLib.compute(info);

  canvas.width = Math.max(1, Math.round(info.width * info.dpr));
  canvas.height = Math.max(1, Math.round(info.height * info.dpr));

  var renderer = createRenderer(ctx, layout);
  var controller = new GameController(renderer);
  controller.setLayout(layout);
  controller.setViewport(info.width, info.height);

  input.bind(wx, controller, function () { return layout; }, function () {
    renderer.dirty = true;
  });

  var loop = createLoop(function (now) {
    controller.tick(now);
    if (controller.isAnimating() || controller.isDragging() ||
        controller.isShaking() || controller.hasFlyback()) {
      renderer.dirty = true;
    }
    renderer.draw(now);
  });

  if (typeof wx.onHide === 'function') {
    wx.onHide(function () {
      loop.stop();
      controller.onHide();
    });
  }
  if (typeof wx.onShow === 'function') {
    wx.onShow(function () {
      controller.onShow();
      renderer.dirty = true;
      loop.start();
    });
  }

  setupAudio(wx);
  installDebugBridge(controller);
  renderer.render(controller.getViewModel());
  loop.start();

  return { layout: layout, controller: controller, renderer: renderer, loop: loop };
}

module.exports = { start: start, windowInfo: windowInfo };
