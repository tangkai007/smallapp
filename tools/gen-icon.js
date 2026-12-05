'use strict';

// 生成《方块坠落》小游戏图标（512×512 SVG），再用 Chrome 栅格化为 PNG。
// 运行：node tools/gen-icon.js
var fs = require('fs');
var path = require('path');

var OUT = path.join(__dirname, '..', 'icons');
fs.mkdirSync(OUT, { recursive: true });

var W = 512;
var H = 512;

function block(x, y, s, fill, edge, r) {
  r = r === undefined ? 14 : r;
  return '' +
    '<g>' +
    '<rect x="' + x + '" y="' + (y + 3) + '" width="' + s + '" height="' + s + '" rx="' + r + '" fill="' + edge + '" opacity="0.35"/>' +
    '<rect x="' + x + '" y="' + y + '" width="' + s + '" height="' + s + '" rx="' + r + '" fill="' + fill + '" stroke="' + edge + '" stroke-width="4"/>' +
    '<rect x="' + (x + 5) + '" y="' + (y + 5) + '" width="' + (s - 10) + '" height="' + Math.max(4, s * 0.3) + '" rx="' + Math.max(3, r - 4) + '" fill="#FFFFFF" opacity="0.24"/>' +
    '</g>';
}

var CELL = 66;
var GAP = 6;
var BOARD_X = 64;
var BOARD_Y = 128;
var BOARD_W = 384;
var BOARD_H = 336;
var INNER_X = BOARD_X + 10;
var INNER_Y = BOARD_Y + 10;

var svg = [];
svg.push('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">');
svg.push('<defs>');
svg.push('<linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F8E5C4"/><stop offset="1" stop-color="#E8C28C"/></linearGradient>');
svg.push('<linearGradient id="board" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EAD2A8"/><stop offset="1" stop-color="#DFC08C"/></linearGradient>');
svg.push('<linearGradient id="beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#FFF6D8" stop-opacity="0"/><stop offset="0.2" stop-color="#FFF6D8"/><stop offset="0.8" stop-color="#FFF6D8"/><stop offset="1" stop-color="#FFF6D8" stop-opacity="0"/></linearGradient>');
svg.push('<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#5B3A26" flood-opacity="0.18"/></filter>');
svg.push('<filter id="glow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="7"/></filter>');
svg.push('</defs>');

// 背景与内边框
svg.push('<rect width="512" height="512" rx="112" fill="url(#bg)"/>');
svg.push('<rect x="18" y="18" width="476" height="476" rx="98" fill="none" stroke="#D6AC72" stroke-width="3" opacity="0.85"/>');

// 棋盘
svg.push('<g filter="url(#soft)">');
svg.push('<rect x="' + BOARD_X + '" y="' + BOARD_Y + '" width="' + BOARD_W + '" height="' + BOARD_H + '" rx="44" fill="url(#board)" stroke="#6F4429" stroke-width="9"/>');
svg.push('</g>');

// 5×5 网格（装饰性，弱化到不抢主体）
svg.push('<g stroke="#6F4429" stroke-width="1.5" opacity="0.1">');
for (var i = 1; i < 5; i++) {
  var gx = BOARD_X + (BOARD_W / 5) * i;
  var gy = BOARD_Y + (BOARD_H / 5) * i;
  svg.push('<line x1="' + gx + '" y1="' + (BOARD_Y + 10) + '" x2="' + gx + '" y2="' + (BOARD_Y + BOARD_H - 10) + '"/>');
  svg.push('<line x1="' + (BOARD_X + 10) + '" y1="' + gy + '" x2="' + (BOARD_X + BOARD_W - 10) + '" y2="' + gy + '"/>');
}
svg.push('</g>');

// 底部两层堆叠
var colors = [
  ['#D98E5F', '#A85E32'],
  ['#A9C08A', '#7C945F'],
  ['#85B8BC', '#5F8F93'],
  ['#E6C96F', '#B99C43'],
  ['#C79BB6', '#9A7088']
];
var bottomY = BOARD_Y + BOARD_H - INNER_Y + BOARD_Y - 22; // 464 - 22
bottomY = 374;
var row1 = 5;
var row1W = row1 * CELL + (row1 - 1) * GAP;
var row1X = BOARD_X + (BOARD_W - row1W) / 2;
for (var c = 0; c < row1; c++) {
  var col = colors[c % colors.length];
  svg.push(block(row1X + c * (CELL + GAP), bottomY, CELL, col[0], col[1], 14));
}
var row2 = 4;
var row2W = row2 * CELL + (row2 - 1) * GAP;
var row2X = BOARD_X + (BOARD_W - row2W) / 2;
var row2Y = bottomY - CELL - GAP;
for (var c2 = 0; c2 < row2; c2++) {
  var col2 = colors[(c2 + 2) % colors.length];
  svg.push(block(row2X + c2 * (CELL + GAP), row2Y, CELL, col2[0], col2[1], 14));
}

// 消除光束
var beamY = row2Y - 26;
svg.push('<rect x="' + (BOARD_X + 16) + '" y="' + (beamY - 12) + '" width="' + (BOARD_W - 32) + '" height="26" rx="13" fill="#FFE7A3" opacity="0.8" filter="url(#glow)"/>');
svg.push('<rect x="' + (BOARD_X + 20) + '" y="' + (beamY - 6) + '" width="' + (BOARD_W - 40) + '" height="12" rx="6" fill="url(#beam)"/>');
svg.push('<path d="M ' + (BOARD_X + 40) + ' ' + beamY + ' H ' + (BOARD_X + BOARD_W - 40) + '" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" opacity="0.9"/>');

// 光束上的星芒
function star(cx, cy, r, color, opacity) {
  return '<path d="M ' + cx + ' ' + (cy - r) + ' L ' + (cx + r * 0.28) + ' ' + (cy - r * 0.28) + ' L ' + (cx + r) + ' ' + cy + ' L ' + (cx + r * 0.28) + ' ' + (cy + r * 0.28) + ' L ' + cx + ' ' + (cy + r) + ' L ' + (cx - r * 0.28) + ' ' + (cy + r * 0.28) + ' L ' + (cx - r) + ' ' + cy + ' L ' + (cx - r * 0.28) + ' ' + (cy - r * 0.28) + ' Z" fill="' + color + '" opacity="' + opacity + '"/>';
}
svg.push(star(BOARD_X + 52, beamY - 2, 13, '#FFFFFF', 0.95));
svg.push(star(BOARD_X + BOARD_W - 58, beamY + 4, 9, '#FFFFFF', 0.8));
svg.push(star(BOARD_X + BOARD_W - 96, beamY - 16, 6, '#FFF6D8', 0.9));

// 下落中的 L 形方块（3 格）
var L = [
  [0, 0],
  [0, 1],
  [1, 1]
];
var PC = 74;
var px = 188;
var py = 28;
svg.push('<g transform="rotate(-12 256 104)" filter="url(#soft)">');
for (var k = 0; k < L.length; k++) {
  svg.push(block(px + L[k][1] * PC, py + L[k][0] * PC, PC, '#E08A55', '#8F4A25', 16));
}
svg.push('</g>');

// 运动线
svg.push('<g stroke="#C97B4A" stroke-width="7" stroke-linecap="round" opacity="0.5">');
svg.push('<line x1="168" y1="26" x2="168" y2="74"/>');
svg.push('<line x1="256" y1="14" x2="256" y2="58"/>');
svg.push('<line x1="344" y1="26" x2="344" y2="70"/>');
svg.push('</g>');

// 落地尘粒
svg.push('<g fill="#FFF8EC" opacity="0.9">');
svg.push('<circle cx="188" cy="206" r="9"/>');
svg.push('<circle cx="214" cy="196" r="6"/>');
svg.push('<circle cx="318" cy="202" r="8"/>');
svg.push('<circle cx="344" cy="194" r="5"/>');
svg.push('</g>');

svg.push('</svg>');

var file = path.join(OUT, 'blockfall-icon.svg');
fs.writeFileSync(file, svg.join('\n'));
console.log(file);
