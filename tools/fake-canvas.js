'use strict';
// 最小 Canvas 2D 假实现：只记录调用，用于渲染层冒烟（不涉及任何 wx API）。

function createCtx() {
  var calls = { fillRect: 0, strokeRect: 0, fillText: 0, setTransform: 0, save: 0, restore: 0 };
  var ctx = {
    calls: calls,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '10px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    beginPath: function () {},
    closePath: function () {},
    moveTo: function () {},
    lineTo: function () {},
    arcTo: function () {},
    fill: function () {},
    stroke: function () {},
    save: function () { calls.save++; },
    restore: function () { calls.restore++; },
    translate: function () {},
    setTransform: function () { calls.setTransform++; },
    fillRect: function () { calls.fillRect++; },
    strokeRect: function () { calls.strokeRect++; },
    fillText: function (str) {
      calls.fillText++;
      if (typeof str !== 'string' || str.length === 0) throw new Error('fillText 收到空文本');
    },
    measureText: function (str) { return { width: String(str).length * 10 }; }
  };
  return ctx;
}

function createCanvas() {
  var ctx = createCtx();
  return {
    width: 0,
    height: 0,
    _ctx: ctx,
    getContext: function () { return ctx; }
  };
}

module.exports = { createCtx: createCtx, createCanvas: createCanvas };
