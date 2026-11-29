'use strict';
// 共享绘制层：只读 viewModel + layout，不改状态、不接触设备能力。
// 所有尺寸都用逻辑单位（设计宽 750），由调用方预先 setTransform(dpr*scale)。

var C = require('../core/constants');
var shapes = require('../core/shapes');
var board = require('../core/board');
var layoutLib = require('../runtime/layout');

var FONT = '-apple-system, "PingFang SC", "Helvetica Neue", Arial, sans-serif';

var COLOR = {
  bg: '#f1f5f9',
  ink: '#1e293b',
  sub: '#64748b',
  chip: '#e2e8f0',
  chipText: '#334155',
  panel: 'rgba(203,213,225,0.35)',
  cell: '#e2e8f0',
  cellLine: 'rgba(255,255,255,0.35)',
  slot: 'rgba(203,213,225,0.45)',
  valid: 'rgba(34,197,94,0.42)',
  validLine: '#16a34a',
  invalid: 'rgba(239,68,68,0.42)',
  invalidLine: '#dc2626',
  mask: 'rgba(15,23,42,0.5)',
  white: '#ffffff',
  blue: '#2563eb'
};

var MODAL = {
  tutorial: {
    title: '怎么玩？',
    lines: [
      '1. 从下方三个方块中拖一个到棋盘上。',
      '2. 填满一整行或一整列，该行列立即消除并得分。',
      '3. 三个方块都用完会自动补一批新的。',
      '4. 剩余方块都放不下时游戏结束。分数与最高分保存在本机。'
    ],
    button: '开始游戏'
  },
  rules: {
    title: '游戏规则',
    lines: [
      '1. 棋盘 10×10，每次提供 3 个不规则方块。',
      '2. 拖放落子，放置后不可移动、不可旋转。',
      '3. 放置得「格数×1」分；同消 k 行列得 10×k(k+1)/2 分。',
      '4. 三块用完自动补充；无处可放即结束。',
      '5. 无计时、无下落、无网络请求，进度自动保存在本机。'
    ],
    button: '知道了'
  },
  over: {
    title: '游戏结束',
    lines: ['剩余方块都放不下了，再来一局吧。'],
    button: '再来一局'
  }
};

// 画布不支持自动换行：按固定字数硬折行（中文全角，19 字 ≈ 494 逻辑单位 < 弹层内宽）。
var WRAP_PER_LINE = 19;

function wrapLine(text, per) {
  var out = [];
  var buf = '';
  for (var i = 0; i < text.length; i++) {
    buf += text.charAt(i);
    if (buf.length >= per) {
      out.push(buf);
      buf = '';
    }
  }
  if (buf) out.push(buf);
  return out;
}

function overlayLines(kind) {
  var def = MODAL[kind];
  if (!def) return [];
  var out = [];
  for (var i = 0; i < def.lines.length; i++) {
    var parts = wrapLine(def.lines[i], WRAP_PER_LINE);
    for (var j = 0; j < parts.length; j++) out.push(parts[j]);
  }
  return out;
}

function overlayGeometry(layout, kind) {
  return layoutLib.overlay(layout, kind, overlayLines(kind).length);
}

function roundRect(ctx, x, y, w, h, r) {
  var rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
}

function fillRound(ctx, rect, color, radius) {
  ctx.fillStyle = color;
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.fill();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || '400') + ' ' + size + 'px ' + FONT;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function cellRect(layout, r, c) {
  var b = layout.board;
  return {
    x: b.left + b.pad + c * (b.cell + b.gap),
    y: b.top + b.pad + r * (b.cell + b.gap),
    w: b.cell,
    h: b.cell
  };
}

function fillCell(ctx, rect, color, alpha) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = COLOR.cellLine;
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  ctx.globalAlpha = 1;
}

function drawShape(ctx, key, cx, cy, cell, gap, alpha) {
  var cells = shapes.getCells(key);
  var size = shapes.getSize(key);
  var w = size.cols * cell + (size.cols - 1) * gap;
  var h = size.rows * cell + (size.rows - 1) * gap;
  var ox = cx - w / 2;
  var oy = cy - h / 2;
  var color = shapes.colorOf(key);
  for (var i = 0; i < cells.length; i++) {
    fillCell(ctx, {
      x: ox + cells[i][1] * (cell + gap),
      y: oy + cells[i][0] * (cell + gap),
      w: cell,
      h: cell
    }, color, alpha);
  }
}

function drawHud(ctx, vm, layout) {
  var hud = layout.hud;
  text(ctx, '方块拼图', hud.x, hud.y + 30, 52, COLOR.ink, 'left', '800');
  text(ctx, '离线单机 · 10×10 棋盘', hud.x, hud.y + 82, 22, COLOR.sub, 'left');

  var boxes = hud.scoreBoxes;
  var labels = ['分数', '最高'];
  var values = [vm.score, vm.best];
  for (var i = 0; i < boxes.length; i++) {
    fillRound(ctx, boxes[i], COLOR.ink, 12);
    var cx = boxes[i].x + boxes[i].w / 2;
    text(ctx, labels[i], cx, boxes[i].y + 22, 22, '#94a3b8', 'center');
    text(ctx, String(values[i]), cx, boxes[i].y + 52, 34, COLOR.white, 'center', '700');
  }
}

function drawToolbar(ctx, vm, layout) {
  var buttons = layout.toolbar.buttons;
  for (var i = 0; i < buttons.length; i++) {
    var btn = buttons[i];
    var primary = btn.id === 'restart';
    var label = btn.id === 'mute' ? (vm.muted ? '音效：关' : '音效：开')
      : (btn.id === 'rules' ? '规则' : '重开');
    fillRound(ctx, btn, primary ? COLOR.ink : COLOR.chip, 10);
    text(ctx, label, btn.x + btn.w / 2, btn.y + btn.h / 2, 24,
      primary ? COLOR.white : COLOR.chipText, 'center', primary ? '600' : '400');
  }
}

function shakeOffset(vm, now) {
  if (!vm.shake) return 0;
  var t = Math.min(1, Math.max(0, (now - (vm.shakeAt || now)) / C.INVALID_SHAKE_MS));
  return Math.sin(t * Math.PI * 6) * 6 * (1 - t);
}

function drawDropTarget(ctx, vm, layout) {
  if (!vm.drag) return;
  var target = layoutLib.cellAt(layout, vm.drag.x, vm.drag.y);
  if (!target) return;
  var check = board.canPlace(vm.cells, vm.drag.shapeKey, target.r, target.c);
  var offsets = shapes.getCells(vm.drag.shapeKey);
  for (var i = 0; i < offsets.length; i++) {
    var rr = target.r + offsets[i][0];
    var cc = target.c + offsets[i][1];
    if (rr < 0 || rr >= C.SIZE || cc < 0 || cc >= C.SIZE) continue;
    var rect = cellRect(layout, rr, cc);
    ctx.globalAlpha = 1;
    ctx.fillStyle = check.ok ? COLOR.valid : COLOR.invalid;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    ctx.strokeStyle = check.ok ? COLOR.validLine : COLOR.invalidLine;
    ctx.lineWidth = 2;
    ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
  }
  ctx.globalAlpha = 1;
}

function drawBoard(ctx, vm, layout, now) {
  var b = layout.board;
  ctx.save();
  ctx.translate(shakeOffset(vm, now), 0);

  fillRound(ctx, {
    x: b.left - 6, y: b.top - 6, w: b.w + 12, h: b.h + 12
  }, COLOR.panel, 18);

  var r, c, idx, rect;
  for (r = 0; r < C.SIZE; r++) {
    for (c = 0; c < C.SIZE; c++) {
      fillCell(ctx, cellRect(layout, r, c), COLOR.cell, 1);
    }
  }
  for (r = 0; r < C.SIZE; r++) {
    for (c = 0; c < C.SIZE; c++) {
      idx = r * C.SIZE + c;
      if (vm.cells[idx] === 0) continue;
      fillCell(ctx, cellRect(layout, r, c), shapes.colorOf(vm.cells[idx]), 1);
    }
  }

  var clearing = vm.clearing || { rows: [], cols: [] };
  if (vm.phase === C.PHASE.ANIMATING &&
      (clearing.rows.length > 0 || clearing.cols.length > 0)) {
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = COLOR.white;
    for (r = 0; r < C.SIZE; r++) {
      for (c = 0; c < C.SIZE; c++) {
        if (clearing.rows.indexOf(r) === -1 && clearing.cols.indexOf(c) === -1) continue;
        rect = cellRect(layout, r, c);
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
      }
    }
    ctx.globalAlpha = 1;
  }

  drawDropTarget(ctx, vm, layout);
  ctx.restore();
}

function drawTray(ctx, vm, layout) {
  var slots = layout.tray.slots;
  for (var i = 0; i < slots.length; i++) {
    fillRound(ctx, slots[i], COLOR.slot, 16);
    var key = vm.tray[i];
    if (key) {
      drawShape(ctx, key, slots[i].x + slots[i].w / 2, slots[i].y + slots[i].h / 2,
        layout.tray.cell, layout.tray.cellGap, 1);
    }
  }
}

function drawFlyback(ctx, vm, layout, now) {
  var f = vm.flyback;
  if (!f) return;
  var t = Math.min(1, Math.max(0, (now - f.startedAt) / 150));
  var e = 1 - (1 - t) * (1 - t);
  var x = f.x + (f.toX - f.x) * e;
  var y = f.y + (f.toY - f.y) * e;
  drawShape(ctx, f.shapeKey, x, y, layout.tray.cell, layout.tray.cellGap, 0.85 * (1 - t * 0.7));
}

function drawDrag(ctx, vm, layout) {
  if (!vm.drag) return;
  drawShape(ctx, vm.drag.shapeKey, vm.drag.x, vm.drag.y,
    layout.board.cell, layout.board.gap, 0.8);
}

function drawHint(ctx, layout) {
  text(ctx, '拖动下方方块到棋盘，填满整行或整列即消除', layout.hint.x, layout.hint.y,
    24, '#475569', 'center');
  text(ctx, '无计时 · 无下落 · 飞行模式也能玩', layout.hint.x, layout.hint.sub,
    20, '#94a3b8', 'center');
}

function drawOverlay(ctx, vm, layout, kind) {
  var def = MODAL[kind];
  if (!def) return;
  var geo = overlayGeometry(layout, kind);
  var lines = overlayLines(kind);

  ctx.fillStyle = COLOR.mask;
  ctx.fillRect(0, 0, layout.width, layout.height);

  fillRound(ctx, geo, COLOR.white, 20);

  text(ctx, def.title, geo.x + geo.w / 2, geo.y + 50, 40, COLOR.ink, 'center', '700');

  var lineY = geo.y + 108;
  for (var i = 0; i < lines.length; i++) {
    text(ctx, lines[i], geo.x + 34, lineY, 26, '#475569', 'left');
    lineY += 40;
  }

  if (kind === 'over') {
    var scoreY = geo.y + 108 + lines.length * 40 + 22;
    text(ctx, '本局得分 ' + vm.score, geo.x + geo.w / 2, scoreY, 36, COLOR.blue, 'center', '700');
    text(ctx, '最高分 ' + vm.best, geo.x + geo.w / 2, scoreY + 40, 26, COLOR.sub, 'center');
  }

  var btn = geo.button;
  fillRound(ctx, btn, COLOR.ink, 12);
  text(ctx, def.button, btn.x + btn.w / 2, btn.y + btn.h / 2, 30, COLOR.white, 'center', '600');
}

function draw(ctx, vm, layout, now) {
  if (!ctx || !vm || !layout) return;
  var t = now || Date.now();

  ctx.fillStyle = COLOR.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);

  drawBoard(ctx, vm, layout, t);
  drawTray(ctx, vm, layout);
  drawFlyback(ctx, vm, layout, t);
  drawDrag(ctx, vm, layout);
  drawHud(ctx, vm, layout);
  drawToolbar(ctx, vm, layout);
  drawHint(ctx, layout);

  if (vm.overlay) drawOverlay(ctx, vm, layout, vm.overlay);
}

module.exports = {
  draw: draw,
  overlayGeometry: overlayGeometry,
  overlayLines: overlayLines,
  MODAL: MODAL
};
