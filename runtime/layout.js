'use strict';
// 纯几何模块：设计基准宽 750，按真实屏幕换算出逻辑高度与各区块矩形。
// 绘制（render/scene.js）、命中检测（runtime/input.js）与控制器（controllers/）共用同一份结果，
// 避免「画在一处、点在另一处」。本文件不接触任何设备能力，Node 可直接 require 做用例。

var C = require('../core/constants');
var L = C.LAYOUT;

var GAP_TOP = 18;
var MARGIN = 36;
var HUD_H = 128;
var HUD_GAP = 10;
var TOOLBAR_H = 66;
var TOOLBAR_GAP = 22;
var BTN_H = 60;
var BTN_GAP = 12;
var SCORE_BOX_W = 150;
var SCORE_BOX_H = 76;
var SCORE_BOX_GAP = 12;
var TRAY_H = 190;
var TRAY_BOARD_GAP = 26;
var TRAY_GAP = 20;
var TRAY_PAD = 14;
var HINT_H = 78;
var MIN_CELL = 16;

var BUTTONS = [
  { id: 'mute', w: 140 },
  { id: 'rules', w: 116 },
  { id: 'restart', w: 116 }
];

function n(v) {
  return (typeof v === 'number' && isFinite(v)) ? v : 0;
}

function clamp(v, lo, hi) {
  if (v < lo) return lo;
  if (v > hi) return hi;
  return v;
}

function scoreBoxes(right, top) {
  return [
    { x: right - SCORE_BOX_W * 2 - SCORE_BOX_GAP, y: top, w: SCORE_BOX_W, h: SCORE_BOX_H },
    { x: right - SCORE_BOX_W, y: top, w: SCORE_BOX_W, h: SCORE_BOX_H }
  ];
}

function toolbarButtons(right, centerY) {
  var total = 0;
  var i;
  for (i = 0; i < BUTTONS.length; i++) total += BUTTONS[i].w;
  total += (BUTTONS.length - 1) * BTN_GAP;
  var x = right - total;
  var out = [];
  for (i = 0; i < BUTTONS.length; i++) {
    out.push({ id: BUTTONS[i].id, x: x, y: centerY - BTN_H / 2, w: BUTTONS[i].w, h: BTN_H });
    x += BUTTONS[i].w + BTN_GAP;
  }
  return out;
}

// 设计基准布局：供控制器默认值与 Node 用例使用，数值与 core/constants 的 LAYOUT 完全一致。
function fromConstants() {
  var width = L.WIDTH;
  var height = L.HEIGHT;
  var margin = L.BOARD_LEFT;
  var boardSize = 2 * L.PAD + C.SIZE * L.CELL + (C.SIZE - 1) * L.GAP;
  var total = C.TRAY_SIZE * L.TRAY_SLOT_W + (C.TRAY_SIZE - 1) * L.TRAY_GAP;
  var slotLeft = (width - total) / 2;
  var slots = [];
  for (var i = 0; i < C.TRAY_SIZE; i++) {
    slots.push({
      x: slotLeft + i * (L.TRAY_SLOT_W + L.TRAY_GAP),
      y: L.TRAY_TOP,
      w: L.TRAY_SLOT_W,
      h: L.TRAY_SLOT_H
    });
  }
  return {
    width: width,
    height: height,
    scale: 1,
    dpr: 1,
    safeTop: 0,
    safeBottom: 0,
    margin: margin,
    hud: {
      x: margin, y: 18, w: width - 2 * margin, h: HUD_H,
      scoreBoxes: scoreBoxes(width - margin, 18 + 26)
    },
    toolbar: {
      x: margin, y: 18 + HUD_H + HUD_GAP, w: width - 2 * margin, h: TOOLBAR_H,
      buttons: toolbarButtons(width - margin, 18 + HUD_H + HUD_GAP + TOOLBAR_H / 2)
    },
    board: {
      left: L.BOARD_LEFT,
      top: L.BOARD_TOP,
      pad: L.PAD,
      gap: L.GAP,
      cell: L.CELL,
      size: C.SIZE,
      w: boardSize,
      h: boardSize
    },
    tray: { slots: slots, cell: L.TRAY_CELL, cellGap: L.TRAY_CELL_GAP },
    hint: { x: width / 2, y: height - 62, sub: height - 28 }
  };
}

// 运行期布局：viewport = {width, height, dpr, safeArea}
function compute(viewport) {
  var vp = viewport || {};
  var winW = Math.max(1, n(vp.width));
  var winH = Math.max(1, n(vp.height));
  var dpr = n(vp.dpr) || 1;
  var scale = winW / L.WIDTH;
  var width = L.WIDTH;
  var height = winH / scale;
  var sa = vp.safeArea || null;

  var safeTop = 0;
  if (sa && n(sa.top) > 0) safeTop = Math.min(n(sa.top) / scale, height * 0.12);
  var safeBottom = 0;
  if (sa && n(sa.bottom) > 0) {
    safeBottom = clamp((winH - n(sa.bottom)) / scale, 0, height * 0.15);
  }

  var margin = MARGIN;
  if (sa && (n(sa.left) > 0 || n(sa.right) > 0)) {
    margin = Math.max(margin, n(sa.left) / scale, (winW - n(sa.right)) / scale);
  }
  margin = Math.min(margin, width * 0.12);

  // 右上角胶囊按钮（···）在 showStatusBar:false 时仍存在，HUD 整块下移避让。
  var menuBottom = n(vp.menuBottom);
  var topY = Math.max(safeTop, menuBottom > 0 ? menuBottom / scale : 0) + GAP_TOP;
  var hudW = width - 2 * margin;
  var hud = {
    x: margin, y: topY, w: hudW, h: HUD_H,
    scoreBoxes: scoreBoxes(margin + hudW, topY + 26)
  };

  var toolbarY = topY + HUD_H + HUD_GAP;
  var toolbar = {
    x: margin, y: toolbarY, w: hudW, h: TOOLBAR_H,
    buttons: toolbarButtons(margin + hudW, toolbarY + TOOLBAR_H / 2)
  };

  // 上：HUD + 工具条；下：托盘 + 提示。棋盘在中间带垂直居中，空间不足只缩格不裁切。
  var bandTop = toolbarY + TOOLBAR_H + TOOLBAR_GAP;
  var hintTop = height - safeBottom - GAP_TOP - HINT_H;
  var trayTop = hintTop - 14 - TRAY_H;
  var bandBottom = trayTop - TRAY_BOARD_GAP;

  var pad = L.PAD;
  var gap = L.GAP;
  var availH = Math.max(MIN_CELL * C.SIZE, bandBottom - bandTop);
  var cellByW = Math.floor((hudW - 2 * pad - (C.SIZE - 1) * gap) / C.SIZE);
  var cellByH = Math.floor((availH - 2 * pad - (C.SIZE - 1) * gap) / C.SIZE);
  var cell = clamp(Math.min(L.CELL, cellByW, cellByH), MIN_CELL, L.CELL);
  var boardSize = 2 * pad + C.SIZE * cell + (C.SIZE - 1) * gap;
  var board = {
    left: Math.round((width - boardSize) / 2),
    top: Math.round(bandTop + Math.max(0, (bandBottom - bandTop - boardSize) / 2)),
    pad: pad,
    gap: gap,
    cell: cell,
    size: C.SIZE,
    w: boardSize,
    h: boardSize
  };

  var slotW = Math.min(L.TRAY_SLOT_W, Math.floor((hudW - (C.TRAY_SIZE - 1) * TRAY_GAP) / C.TRAY_SIZE));
  var slotTotal = C.TRAY_SIZE * slotW + (C.TRAY_SIZE - 1) * TRAY_GAP;
  var slotLeft = (width - slotTotal) / 2;
  var slots = [];
  for (var i = 0; i < C.TRAY_SIZE; i++) {
    slots.push({ x: slotLeft + i * (slotW + TRAY_GAP), y: trayTop, w: slotW, h: TRAY_H });
  }
  var trayCell = Math.min(L.TRAY_CELL, Math.floor((slotW - 2 * TRAY_PAD - 3 * L.TRAY_CELL_GAP) / 4));
  trayCell = Math.min(trayCell, cell);

  return {
    width: width,
    height: height,
    scale: scale,
    dpr: dpr,
    safeTop: safeTop,
    safeBottom: safeBottom,
    margin: margin,
    hud: hud,
    toolbar: toolbar,
    board: board,
    tray: { slots: slots, cell: trayCell, cellGap: L.TRAY_CELL_GAP },
    hint: { x: width / 2, y: hintTop + 26, sub: hintTop + 60 }
  };
}

function cellCenter(layout, r, c) {
  var b = layout.board;
  return {
    x: b.left + b.pad + c * (b.cell + b.gap) + b.cell / 2,
    y: b.top + b.pad + r * (b.cell + b.gap) + b.cell / 2
  };
}

// 逻辑坐标 -> 棋盘格；越界返回 null。与旧实现同语义（gap 内仍归属左侧/上方格）。
function cellAt(layout, x, y) {
  var b = layout.board;
  var innerX = x - b.left - b.pad;
  var innerY = y - b.top - b.pad;
  var step = b.cell + b.gap;
  var c = Math.floor(innerX / step);
  var r = Math.floor(innerY / step);
  if (r < 0 || r >= C.SIZE || c < 0 || c >= C.SIZE) return null;
  return { r: r, c: c };
}

function slotAt(layout, x, y) {
  var slots = layout.tray.slots;
  for (var i = 0; i < slots.length; i++) {
    var s = slots[i];
    if (x >= s.x && x <= s.x + s.w && y >= s.y && y <= s.y + s.h) return i;
  }
  return null;
}

// 弹层几何：高度由换行后的正文行数决定，保证文案不溢出、按钮始终可点。
function overlay(layout, kind, lineCount) {
  var lines = Math.max(1, lineCount || 1);
  var extra = kind === 'over' ? 96 : 0;
  var w = Math.min(610, layout.width - 72);
  var h = 150 + lines * 40 + extra + 108;
  var x = Math.round((layout.width - w) / 2);
  var y = Math.round((layout.height - h) / 2);
  return {
    x: x,
    y: y,
    w: w,
    h: h,
    button: { x: x + 34, y: y + h - 34 - 80, w: w - 68, h: 80 }
  };
}

module.exports = {
  fromConstants: fromConstants,
  compute: compute,
  cellCenter: cellCenter,
  cellAt: cellAt,
  slotAt: slotAt,
  overlay: overlay
};
