'use strict';
// 布局/命中自测：node tools/layout-check.js
// 校验 5 档屏幕（含刘海与 iPad 4:3）下棋盘、托盘、HUD、弹层不越界且命中可逆。

var assert = require('assert');
var C = require('../core/constants');
var L = C.LAYOUT;
var layoutLib = require('../runtime/layout');

var passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

var VIEWPORTS = [
  { name: '320x568 小屏', width: 320, height: 568, dpr: 2 },
  { name: '375x667 常规', width: 375, height: 667, dpr: 2, safeArea: { top: 20, bottom: 667, left: 0, right: 375 } },
  { name: '390x844 刘海屏', width: 390, height: 844, dpr: 3, safeArea: { top: 47, bottom: 810, left: 0, right: 390 }, menuBottom: 58 },
  { name: '430x932 大屏', width: 430, height: 932, dpr: 3, safeArea: { top: 59, bottom: 898, left: 0, right: 430 }, menuBottom: 60 },
  { name: '768x1024 iPad 4:3', width: 768, height: 1024, dpr: 2, safeArea: { top: 24, bottom: 1000, left: 0, right: 768 }, menuBottom: 78 },
  { name: '750x960 设计基准', width: 750, height: 960, dpr: 1 }
];

console.log('layout-check.js');

test('fromConstants 与 core/constants.LAYOUT 完全一致', function () {
  var l = layoutLib.fromConstants();
  assert.strictEqual(l.board.left, L.BOARD_LEFT);
  assert.strictEqual(l.board.top, L.BOARD_TOP);
  assert.strictEqual(l.board.cell, L.CELL);
  assert.strictEqual(l.board.pad, L.PAD);
  assert.strictEqual(l.board.gap, L.GAP);
  assert.strictEqual(l.tray.slots[0].y, L.TRAY_TOP);
  assert.strictEqual(l.tray.slots[0].w, L.TRAY_SLOT_W);
  assert.strictEqual(l.tray.slots[2].x + l.tray.slots[2].w,
    L.WIDTH - l.tray.slots[0].x);
});

VIEWPORTS.forEach(function (vp) {
  var l = layoutLib.compute(vp);
  var b = l.board;
  var trayTop = l.tray.slots[0].y;

  test(vp.name + '：棋盘不越界且不压托盘', function () {
    assert.ok(b.cell >= 16 && b.cell <= L.CELL, 'cell=' + b.cell);
    assert.ok(b.left >= 0 && b.left + b.w <= l.width, 'board x');
    assert.ok(b.top >= l.toolbar.y + l.toolbar.h, 'board 不压工具条');
    assert.ok(b.top + b.h <= trayTop, 'board 不压托盘: ' + (b.top + b.h) + ' > ' + trayTop);
  });

  test(vp.name + '：托盘与提示在屏内', function () {
    assert.strictEqual(l.tray.slots.length, 3);
    l.tray.slots.forEach(function (s) {
      assert.ok(s.x >= 0 && s.x + s.w <= l.width, 'slot x');
      assert.ok(s.y + s.h <= l.height, 'slot y');
    });
    assert.ok(l.hint.y < l.height && l.hint.sub < l.height);
  });

  test(vp.name + '：100 格中心与命中可逆', function () {
    for (var r = 0; r < C.SIZE; r++) {
      for (var c = 0; c < C.SIZE; c++) {
        var p = layoutLib.cellCenter(l, r, c);
        assert.deepStrictEqual(layoutLib.cellAt(l, p.x, p.y), { r: r, c: c });
      }
    }
    assert.strictEqual(layoutLib.cellAt(l, b.left - 1, b.top), null);
    assert.strictEqual(layoutLib.cellAt(l, l.width, l.height), null);
  });

  test(vp.name + '：槽位中心与命中可逆', function () {
    l.tray.slots.forEach(function (s, i) {
      assert.strictEqual(layoutLib.slotAt(l, s.x + s.w / 2, s.y + s.h / 2), i);
    });
    assert.strictEqual(layoutLib.slotAt(l, l.width / 2, 1), null);
  });

  test(vp.name + '：HUD 避开安全区与胶囊按钮', function () {
    assert.ok(l.hud.y >= l.safeTop, 'hud y');
    var menu = vp.menuBottom ? vp.menuBottom / l.scale : 0;
    assert.ok(l.hud.y >= menu, 'hud 应低于胶囊按钮');
    l.hud.scoreBoxes.forEach(function (box) {
      assert.ok(box.x >= 0 && box.x + box.w <= l.width, 'score box x');
    });
    l.toolbar.buttons.forEach(function (btn) {
      assert.ok(btn.x >= 0 && btn.x + btn.w <= l.width, 'toolbar btn x');
    });
  });

  test(vp.name + '：三种弹层按钮都在弹层内且在屏幕内', function () {
    ['tutorial', 'rules', 'over'].forEach(function (kind) {
      var scene = require('../render/scene');
      var geo = scene.overlayGeometry(l, kind);
      assert.ok(geo.x >= 0 && geo.x + geo.w <= l.width, kind + ' x');
      assert.ok(geo.y >= 0 && geo.y + geo.h <= l.height, kind + ' y');
      assert.ok(geo.button.y + geo.button.h <= geo.y + geo.h, kind + ' button 溢出');
      assert.ok(geo.button.y > geo.y + 100, kind + ' button 压正文');
    });
  });
});

// 弹层正文不能超过弹层高度（含换行）
test('弹层正文行数与正文区高度匹配', function () {
  var scene = require('../render/scene');
  var l = layoutLib.compute(VIEWPORTS[2]);
  ['tutorial', 'rules', 'over'].forEach(function (kind) {
    var geo = scene.overlayGeometry(l, kind);
    var lines = scene.overlayLines(kind);
    var textBottom = geo.y + 108 + lines.length * 40;
    assert.ok(textBottom < geo.button.y, kind + ' 正文与按钮重叠');
  });
});

console.log('  -> ' + passed + ' passed');
