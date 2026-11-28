'use strict';
// 全工程唯一接触 wx API 的地方之一。音效为可选本地资源：
// 文件缺失、解码失败、基础库不支持时全部静默降级，不影响玩法。
var SOURCES = {
  spawn: 'assets/sounds/spawn.wav',
  merge: 'assets/sounds/merge.wav',
  win: 'assets/sounds/win.wav',
  lose: 'assets/sounds/lose.wav'
};

var cache = {};
var muted = false;
var available = typeof wx !== 'undefined' &&
  typeof wx.canIUse === 'function' &&
  wx.canIUse('createInnerAudioContext');

function setMuted(v) {
  muted = !!v;
}

function getContext(name) {
  if (!available || !SOURCES[name]) return null;
  if (cache[name]) return cache[name];
  try {
    var ctx = wx.createInnerAudioContext();
    ctx.src = SOURCES[name];
    ctx.volume = 0.6;
    ctx.onError(function () { /* 本地资源缺失时静默降级 */ });
    cache[name] = ctx;
    return ctx;
  } catch (e) {
    return null;
  }
}

function play(name) {
  if (muted) return;
  var ctx = getContext(name);
  if (!ctx) return;
  try {
    ctx.stop();
    ctx.play();
  } catch (e) {
    /* 静默降级 */
  }
}

function destroy() {
  Object.keys(cache).forEach(function (k) {
    try { cache[k].destroy(); } catch (e) { /* 静默降级 */ }
  });
  cache = {};
}

module.exports = {
  play: play,
  setMuted: setMuted,
  destroy: destroy,
  isAvailable: function () { return available; }
};
