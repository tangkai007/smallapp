'use strict';
// 输入层：把 wx 全局触摸事件翻译成「按钮点击」或「拖拽落子」。
// 命中优先级固定为 弹层按钮 -> HUD 按钮 -> 托盘（起拖）-> 棋盘（由控制器判定落点）。
// 坐标一律原样交给控制器（其内部按 scale 换算），本文件只用逻辑坐标做矩形命中。

var scene = require('../render/scene');

function point(e) {
  var t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
  if (!t) return null;
  if (typeof t.clientX === 'number' && typeof t.clientY === 'number') {
    return { id: t.identifier, x: t.clientX, y: t.clientY };
  }
  if (typeof t.pageX === 'number' && typeof t.pageY === 'number') {
    return { id: t.identifier, x: t.pageX, y: t.pageY };
  }
  if (typeof t.x === 'number' && typeof t.y === 'number') {
    return { id: t.identifier, x: t.x, y: t.y };
  }
  return null;
}

function inside(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function hitButton(buttons, x, y) {
  for (var i = 0; i < buttons.length; i++) {
    if (inside(buttons[i], x, y)) return buttons[i];
  }
  return null;
}

function findButton(buttons, id) {
  for (var i = 0; i < buttons.length; i++) {
    if (buttons[i].id === id) return buttons[i];
  }
  return null;
}

function bind(api, controller, getLayout, invalidate) {
  var press = null;
  var dragging = false;
  var touchId = null;

  function cancelDrag() {
    if (dragging) {
      dragging = false;
      touchId = null;
      controller.onTouchCancel();
      invalidate();
    }
  }

  function onStart(e) {
    if (!e) return;
    if (e.touches && e.touches.length > 1) {
      press = null;
      cancelDrag();
      return;
    }
    var p = point(e);
    if (!p) return;

    var layout = getLayout();
    var x = p.x / layout.scale;
    var y = p.y / layout.scale;

    var kind = controller.overlayKind();
    if (kind) {
      // 弹层打开时只响应弹层按钮，棋盘与托盘不接收拖拽。
      var geo = scene.overlayGeometry(layout, kind);
      press = { type: 'overlay', kind: kind, hit: inside(geo.button, x, y) };
      invalidate();
      return;
    }

    var btn = hitButton(layout.toolbar.buttons, x, y);
    if (btn) {
      press = { type: 'hud', id: btn.id, hit: true };
      invalidate();
      return;
    }

    if (controller.onTouchStart(p.x, p.y)) {
      dragging = true;
      touchId = p.id;
      invalidate();
    }
  }

  function onMove(e) {
    if (!e) return;
    var p = point(e);
    if (!p) return;
    if (touchId !== null && p.id !== undefined && p.id !== touchId) return;
    if (dragging) {
      controller.onTouchMove(p.x, p.y);
      invalidate();
    }
  }

  function onEnd(e) {
    if (!e) return;
    var p = point(e);
    if (!p) {
      press = null;
      cancelDrag();
      return;
    }

    var layout = getLayout();
    var x = p.x / layout.scale;
    var y = p.y / layout.scale;

    if (press) {
      var pr = press;
      press = null;
      if (pr.type === 'overlay') {
        var geo = scene.overlayGeometry(layout, pr.kind);
        if (pr.hit && inside(geo.button, x, y)) controller.tapOverlay(pr.kind);
      } else if (pr.type === 'hud') {
        var btn = findButton(layout.toolbar.buttons, pr.id);
        if (btn && inside(btn, x, y)) {
          if (pr.id === 'mute') controller.toggleMute();
          else if (pr.id === 'rules') controller.setRules(true);
          else if (pr.id === 'restart') controller.restart();
        }
      }
      invalidate();
      return;
    }

    if (dragging) {
      dragging = false;
      touchId = null;
      controller.onTouchEnd(p.x, p.y);
      invalidate();
    }
  }

  function onCancel() {
    press = null;
    cancelDrag();
  }

  if (typeof api.onTouchStart === 'function') api.onTouchStart(onStart);
  if (typeof api.onTouchMove === 'function') api.onTouchMove(onMove);
  if (typeof api.onTouchEnd === 'function') api.onTouchEnd(onEnd);
  if (typeof api.onTouchCancel === 'function') api.onTouchCancel(onCancel);

  return {
    isDragging: function () { return dragging; }
  };
}

module.exports = { bind: bind };
