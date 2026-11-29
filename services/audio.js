'use strict';
// 全工程唯一接触 wx API 的地方之一。音效为可选本地资源：
// 文件缺失、解码失败、基础库不支持时全部静默降级，不影响玩法。
var SOURCES = {
  place: 'assets/sounds/place.wav',
  clear: 'assets/sounds/clear.wav',
  over: 'assets/sounds/over.wav'
};

var cache = {};
var muted = false;
// 同 storage：不依赖 canIUse，避免小游戏端探错导致「永远没声音」。
var available = typeof wx !== 'undefined' && typeof wx.createInnerAudioContext === 'function';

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
  // stop() 后立刻 play() 在部分机型会吞音，改为 seek(0) 回到开头再播。
  // 三步各自兜底：任何一步不支持都不影响后续播放。
  try { ctx.stop(); } catch (e1) { /* 静默降级 */ }
  try { ctx.seek(0); } catch (e2) { /* 静默降级 */ }
  try { ctx.play(); } catch (e3) { /* 静默降级 */ }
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
