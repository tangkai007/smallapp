'use strict';
// 单渲染循环：全局 requestAnimationFrame 驱动，时间统一用 Date.now()，
// 避免与 rAF 相对时间戳混用导致动画计时错乱。

function createLoop(step) {
  var running = false;

  function schedule(cb) {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(cb);
      return;
    }
    setTimeout(function () { cb(Date.now()); }, 16);
  }

  function frame() {
    if (!running) return;
    schedule(frame);
    step(Date.now());
  }

  return {
    start: function () {
      if (running) return;
      running = true;
      schedule(frame);
    },
    stop: function () {
      running = false;
    },
    isRunning: function () {
      return running;
    }
  };
}

module.exports = { createLoop: createLoop };
