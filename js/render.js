'use strict';

var C = require('../core/constants');
var boardLib = require('../core/board');
var themes = require('./theme');

var FONT = '"PingFang SC","Helvetica Neue",Arial,sans-serif';

function rrPath(ctx, x, y, w, h, r) {
  var rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fillRR(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  rrPath(ctx, x, y, w, h, r);
  ctx.fill();
}

function strokeRR(ctx, x, y, w, h, r, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width || 1;
  rrPath(ctx, x, y, w, h, r);
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = (weight || '400') + ' ' + size + 'px ' + FONT;
  ctx.fillStyle = color;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function createRenderer(ctx, info, capsule) {
  var W = info.windowWidth;
  var H = info.windowHeight;
  var safeTop = info.safeArea ? info.safeArea.top : 0;
  var safeBottom = info.safeArea ? Math.max(0, H - info.safeArea.bottom) : 0;
  var headerTop = Math.max(safeTop + 10, capsule ? capsule.bottom + 8 : 0);
  var headerH = 64;
  var margin = 16;
  var trayH = 132;
  var boardSize = Math.min(W - margin * 2, H - headerTop - headerH - trayH - safeBottom - 16);
  boardSize = Math.max(220, Math.floor(boardSize));
  var cell = boardSize / C.SIZE;
  var boardX = Math.floor((W - boardSize) / 2);
  var boardY = headerTop + headerH;
  var trayY = boardY + boardSize + 18;
  var slotGap = 10;
  var slotW = (W - margin * 2 - slotGap * 2) / 3;
  var slotH = 96;
  var slotY = trayY + 16;

  var r = {
    W: W,
    H: H,
    boardX: boardX,
    boardY: boardY,
    boardSize: boardSize,
    cell: cell,
    trayY: trayY,
    rects: {}
  };

  function drawBlock(x, y, size, fill, edge, radius) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    fillRR(ctx, x + 1, y + 2.5, size - 2, size - 2, radius, 'rgba(0,0,0,0.08)');
    fillRR(ctx, x + 1, y + 1, size - 2, size - 2, radius, fill);
    fillRR(ctx, x + 3, y + 3, size - 6, (size - 6) * 0.36, Math.max(2, radius * 0.5), 'rgba(255,255,255,0.26)');
    ctx.globalAlpha = 0.32;
    fillRR(ctx, x + 2, y + size * 0.72, size - 4, size * 0.23, Math.max(2, radius * 0.5), edge);
    ctx.globalAlpha = 0.38;
    strokeRR(ctx, x + 1.5, y + 1.5, size - 3, size - 3, radius, edge, 1);
    ctx.restore();
  }

  function drawPiece(piece, x, y, size, t, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    for (var i = 0; i < piece.cells.length; i++) {
      var pr = piece.cells[i][0];
      var pc = piece.cells[i][1];
      drawBlock(
        x + pc * size,
        y + pr * size,
        size,
        t.blocks[piece.color - 1],
        t.edges[piece.color - 1],
        Math.max(4, size * 0.18)
      );
    }
    ctx.restore();
  }

  function drawBoard(game, ui, t) {
    var now = Date.now();
    var cells = ui.dropAnim ? ui.dropAnim.beforeBoard : game.board;

    ctx.save();
    if (ui.shakeUntil && now < ui.shakeUntil) {
      var mag = ui.shakeMag || 2;
      ctx.translate(Math.sin(now / 18) * mag, Math.cos(now / 23) * mag * 0.6);
    }

    fillRR(ctx, boardX + 1, boardY + 5, boardSize, boardSize, 18, t.shadow);
    fillRR(ctx, boardX, boardY, boardSize, boardSize, 18, t.board);
    strokeRR(ctx, boardX, boardY, boardSize, boardSize, 18, t.boardEdge, 2);

    ctx.save();
    ctx.strokeStyle = t.grid;
    ctx.lineWidth = 1;
    for (var i = 1; i < C.SIZE; i++) {
      var gx = boardX + i * cell;
      var gy = boardY + i * cell;
      ctx.beginPath();
      ctx.moveTo(gx, boardY + 2);
      ctx.lineTo(gx, boardY + boardSize - 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(boardX + 2, gy);
      ctx.lineTo(boardX + boardSize - 2, gy);
      ctx.stroke();
    }
    ctx.restore();

    // 拖拽时的列提示
    if (ui_dragging_piece(game, ui)) {
      var piece = game.tray[ui.selected];
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = ui.invalid ? t.danger : t.accent;
      ctx.fillRect(boardX + ui.left * cell, boardY, piece.w * cell, boardSize);
      ctx.restore();
    }

    for (var rr = 0; rr < C.SIZE; rr++) {
      for (var cc = 0; cc < C.SIZE; cc++) {
        var v = cells[boardLib.idx(rr, cc)];
        if (v !== 0) {
          drawBlock(
            boardX + cc * cell,
            boardY + rr * cell,
            cell,
            t.blocks[v - 1],
            t.edges[v - 1],
            Math.max(4, cell * 0.18)
          );
        }
      }
    }

    // 消除闪光：在已清空的整行/整列上压一层短暂白闪
    if (ui.flashUntil && now < ui.flashUntil) {
      var fa = (ui.flashUntil - now) / 180 * 0.5;
      ctx.save();
      ctx.globalAlpha = Math.max(0, fa);
      ctx.fillStyle = '#FFFFFF';
      var fi;
      if (ui.flashRows) {
        for (fi = 0; fi < ui.flashRows.length; fi++) {
          ctx.fillRect(boardX + 2, boardY + ui.flashRows[fi] * cell + 2, boardSize - 4, cell - 4);
        }
      }
      if (ui.flashCols) {
        for (fi = 0; fi < ui.flashCols.length; fi++) {
          ctx.fillRect(boardX + ui.flashCols[fi] * cell + 2, boardY + 2, cell - 4, boardSize - 4);
        }
      }
      ctx.restore();
    }

    if (ui_dragging_piece(game, ui) && ui.ghost) {
      var gp = game.tray[ui.selected];
      drawPiece(gp, boardX + ui.ghost.left * cell, boardY + ui.ghost.top * cell, cell, t, 0.3);
    }

    // 落块动画：从顶部落到落点，落点前先画旧盘面
    if (ui.dropAnim) {
      var da = ui.dropAnim;
      var p = Math.min(1, (now - da.start) / da.duration);
      var ease = 1 - Math.pow(1 - p, 3);
      var startY = boardY - da.piece.h * cell;
      var endY = boardY + da.top * cell;
      drawPiece(da.piece, boardX + da.left * cell, startY + (endY - startY) * ease, cell, t, 1);
    }

    // 落块尘粒
    if (ui.particles && ui.particles.length) {
      ctx.save();
      for (var pi = 0; pi < ui.particles.length; pi++) {
        var part = ui.particles[pi];
        var life = Math.max(0, part.life / part.maxLife);
        ctx.globalAlpha = life * 0.7;
        ctx.fillStyle = t.blocks[part.color - 1];
        ctx.beginPath();
        ctx.arc(part.x, part.y, part.size * (0.6 + life * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 堆到第 8 行起，顶部两行红色脉冲
    var top = boardLib.stackTop(cells);
    if (top < C.SIZE && top <= 2) {
      var pulse = 0.22 + 0.18 * Math.sin(now / 180);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = t.danger;
      ctx.fillRect(boardX + 2, boardY + cell * 2, boardSize - 4, 3);
      ctx.restore();
    }

    ctx.restore();
  }

  function ui_dragging_piece(game, ui) {
    return !!(ui.dragging && ui.left >= 0 && game.tray[ui.selected]);
  }

  function drawHeader(game, ui, t) {
    var pauseRect = { x: 16, y: headerTop + 8, w: 40, h: 40 };
    r.rects.pause = pauseRect;

    fillRR(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 12, t.slot);
    strokeRR(ctx, pauseRect.x, pauseRect.y, pauseRect.w, pauseRect.h, 12, t.slotEdge, 1);
    ctx.fillStyle = t.text;
    ctx.fillRect(pauseRect.x + 14, pauseRect.y + 13, 4, 14);
    ctx.fillRect(pauseRect.x + 22, pauseRect.y + 13, 4, 14);

    text(ctx, '分数', 68, headerTop + 16, 11, t.sub, 'left', '400');
    text(ctx, String(game.score), 68, headerTop + 39, 28, t.text, 'left', '700');

    text(ctx, '最高', W - 16, headerTop + 16, 11, t.sub, 'right', '400');
    text(ctx, String(game.best), W - 16, headerTop + 38, 20, t.text, 'right', '600');

    if (game.combo > 1) {
      text(ctx, '连锁 ×' + game.combo, W / 2, headerTop + 38, 18, t.accent, 'center', '700');
    } else {
      text(ctx, '方块坠落', W / 2, headerTop + 38, 15, t.sub, 'center', '500');
    }
  }

  function drawTray(game, ui, t) {
    text(ctx, '待放方块', margin, trayY + 2, 11, t.sub, 'left', '500');
    r.trayRects = [];

    for (var i = 0; i < C.TRAY_SIZE; i++) {
      var sx = margin + i * (slotW + slotGap);
      var rect = { x: sx, y: slotY, w: slotW, h: slotH };
      r.trayRects.push(rect);
      var selected = ui.selected === i && game.phase === C.PHASE.PLAYING;

      fillRR(ctx, sx, slotY, slotW, slotH, 16, selected ? t.panel : t.slot);
      strokeRR(ctx, sx, slotY, slotW, slotH, 16, selected ? t.accent : t.slotEdge, selected ? 2 : 1);

      var piece = game.tray[i];
      if (!piece) continue;

      var fit = Math.min(
        18,
        (slotW - 24) / piece.w,
        (slotH - 24) / piece.h
      );
      fit = Math.max(6, fit);
      var px = sx + (slotW - piece.w * fit) / 2;
      var py = slotY + (slotH - piece.h * fit) / 2 - (selected ? 4 : 0);
      var placeable = boardLib.hasAnyPlacement(game.board, piece);
      drawPiece(piece, px, py, fit, t, placeable ? 1 : 0.35);
    }

    if (ui.hint && game.phase === C.PHASE.PLAYING) {
      text(ctx, ui.hint, W / 2, slotY + slotH + 18, 12, t.sub, 'center', '400');
    }
  }

  function drawButton(rect, label, t, primary) {
    fillRR(ctx, rect.x, rect.y, rect.w, rect.h, 14, primary ? t.accent : t.slot);
    if (!primary) strokeRR(ctx, rect.x, rect.y, rect.w, rect.h, 14, t.slotEdge, 1.5);
    text(
      ctx, label,
      rect.x + rect.w / 2,
      rect.y + rect.h / 2 + 1,
      17,
      primary ? '#FFFFFF' : t.text,
      'center',
      '600'
    );
  }

  function drawThemeChips(t, y) {
    var chipW = 92;
    var chipH = 40;
    var gap = 14;
    var x0 = (W - chipW * 2 - gap) / 2;
    var wood = { x: x0, y: y, w: chipW, h: chipH };
    var cream = { x: x0 + chipW + gap, y: y, w: chipW, h: chipH };
    r.rects.themeWood = wood;
    r.rects.themeCream = cream;

    var items = [
      { rect: wood, id: 'wood', label: '暖木' },
      { rect: cream, id: 'cream', label: '奶油' }
    ];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var active = t.id === it.id;
      fillRR(ctx, it.rect.x, it.rect.y, it.rect.w, it.rect.h, 12, active ? t.accent : t.slot);
      strokeRR(ctx, it.rect.x, it.rect.y, it.rect.w, it.rect.h, 12, active ? t.accent : t.slotEdge, 1.5);
      text(ctx, it.label, it.rect.x + it.rect.w / 2, it.rect.y + it.rect.h / 2 + 1, 15,
        active ? '#FFFFFF' : t.text, 'center', '600');
    }
  }

  function drawStart(game, ui, t) {
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, t.bgTop);
    grad.addColorStop(1, t.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    text(ctx, '方块坠落', W / 2, H * 0.25, 40, t.accent, 'center', '800');
    text(ctx, '拖方块 · 填满整行或整列', W / 2, H * 0.25 + 44, 15, t.text, 'center', '500');
    text(ctx, '消除后上方塌落，可以连锁', W / 2, H * 0.25 + 68, 15, t.sub, 'center', '400');
    text(ctx, '最高分 ' + game.best, W / 2, H * 0.25 + 104, 13, t.sub, 'center', '500');

    var start = { x: W / 2 - 100, y: H * 0.52, w: 200, h: 54 };
    r.rects.start = start;
    drawButton(start, '开始游戏', t, true);

    drawThemeChips(t, H * 0.52 + 76);

    var sound = { x: W / 2 - 70, y: H * 0.52 + 128, w: 140, h: 36 };
    r.rects.soundStart = sound;
    fillRR(ctx, sound.x, sound.y, sound.w, sound.h, 12, t.slot);
    strokeRR(ctx, sound.x, sound.y, sound.w, sound.h, 12, t.slotEdge, 1);
    text(ctx, ui.muted ? '音效：关' : '音效：开', W / 2, sound.y + 18, 13,
      ui.muted ? t.sub : t.text, 'center', '500');
  }

  function drawPause(game, ui, t) {
    ctx.fillStyle = 'rgba(40,24,16,0.32)';
    ctx.fillRect(0, 0, W, H);

    var pw = Math.min(320, W - 48);
    var ph = 386;
    var px = (W - pw) / 2;
    var py = (H - ph) / 2;
    fillRR(ctx, px, py, pw, ph, 22, t.panel);
    strokeRR(ctx, px, py, pw, ph, 22, t.slotEdge, 1);

    text(ctx, '已暂停', W / 2, py + 50, 26, t.text, 'center', '700');
    text(ctx, '本局分数 ' + game.score, W / 2, py + 86, 13, t.sub, 'center', '400');

    var resume = { x: px + 28, y: py + 116, w: pw - 56, h: 48 };
    var restart = { x: px + 28, y: py + 174, w: pw - 56, h: 48 };
    var sound = { x: px + 28, y: py + 232, w: pw - 56, h: 44 };
    var theme = { x: px + 28, y: py + 288, w: pw - 56, h: 44 };
    r.rects.resume = resume;
    r.rects.restart = restart;
    r.rects.soundPause = sound;
    r.rects.themeToggle = theme;

    drawButton(resume, '继续', t, true);
    drawButton(restart, '重新开始', t, false);
    drawButton(sound, '音效：' + (ui.muted ? '关' : '开'), t, false);
    drawButton(theme, '皮肤：' + t.name, t, false);
  }

  function drawOver(game, t) {
    ctx.fillStyle = 'rgba(40,24,16,0.36)';
    ctx.fillRect(0, 0, W, H);

    var pw = Math.min(320, W - 48);
    var ph = 360;
    var px = (W - pw) / 2;
    var py = (H - ph) / 2;
    fillRR(ctx, px, py, pw, ph, 22, t.panel);
    strokeRR(ctx, px, py, pw, ph, 22, t.slotEdge, 1);

    text(ctx, '本局结束', W / 2, py + 44, 22, t.sub, 'center', '600');
    text(ctx, String(game.score), W / 2, py + 96, 46, t.accent, 'center', '800');
    text(ctx, '最高分 ' + game.best, W / 2, py + 140, 13, t.text, 'center', '500');
    text(ctx, '最大连锁 ×' + game.maxCombo + '    消除 ' + game.lines + ' 线',
      W / 2, py + 170, 13, t.sub, 'center', '400');

    var restart = { x: px + 28, y: py + 210, w: pw - 56, h: 50 };
    r.rects.restart = restart;
    drawButton(restart, '再来一局', t, true);

    drawThemeChips(t, py + 276);
  }

  function drawMessage(ui, t) {
    if (!ui.message || Date.now() > ui.messageUntil) return;
    ctx.save();
    ctx.globalAlpha = 0.92;
    text(ctx, ui.message, W / 2, boardY + boardSize * 0.42, 26, t.accent, 'center', '800');
    ctx.restore();
  }

  r.draw = function (game, ui) {
    var t = themes.get(ui.theme);
    r.rects = {};

    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, t.bgTop);
    grad.addColorStop(1, t.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    if (game.phase === C.PHASE.READY) {
      drawStart(game, ui, t);
      return;
    }

    drawHeader(game, ui, t);
    drawBoard(game, ui, t);
    drawTray(game, ui, t);

    if (game.phase === C.PHASE.PAUSED) drawPause(game, ui, t);
    else if (game.phase === C.PHASE.OVER) drawOver(game, t);

    drawMessage(ui, t);
  };

  function hit(rect, p) {
    return !!rect && p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h;
  }

  r.hitStart = function (p) { return hit(r.rects.start, p); };
  r.hitPause = function (p) { return hit(r.rects.pause, p); };
  r.hitResume = function (p) { return hit(r.rects.resume, p); };
  r.hitRestart = function (p) { return hit(r.rects.restart, p); };
  r.hitTheme = function (p) {
    if (hit(r.rects.themeWood, p)) return 'wood';
    if (hit(r.rects.themeCream, p)) return 'cream';
    return null;
  };
  r.hitThemeToggle = function (p) { return hit(r.rects.themeToggle, p); };
  r.hitSound = function (p) {
    return hit(r.rects.soundStart, p) || hit(r.rects.soundPause, p);
  };
  r.hitTray = function (p) {
    if (!r.trayRects) return -1;
    for (var i = 0; i < r.trayRects.length; i++) {
      if (hit(r.trayRects[i], p)) return i;
    }
    return -1;
  };

  return r;
}

module.exports = { createRenderer: createRenderer };
