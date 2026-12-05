'use strict';

// 唯一接触音频 API 的层。失败时静默降级，不影响游戏。
var hasWx = typeof wx !== 'undefined';

var FILES = {
  drop: 'assets/audio/drop.wav',
  clear: 'assets/audio/clear.wav',
  chain: 'assets/audio/chain.wav',
  over: 'assets/audio/over.wav'
};

var VOLUME = {
  drop: 0.4,
  clear: 0.5,
  chain: 0.5,
  over: 0.55
};

var ctxs = {};
var muted = false;
var ready = false;

function init() {
  if (!hasWx || !wx.createInnerAudioContext || ready) return;
  ready = true;
  for (var k in FILES) {
    try {
      var a = wx.createInnerAudioContext();
      a.src = FILES[k];
      a.volume = VOLUME[k];
      a.obeyMuteSwitch = true;
      ctxs[k] = a;
    } catch (e) {
      // 单个音效创建失败不影响其他音效。
    }
  }
}

function play(name, combo) {
  if (muted) return;
  var a = ctxs[name];
  if (!a) return;
  try {
    a.stop();
    a.volume = VOLUME[name] || 0.5;
    if (name === 'chain') {
      a.playbackRate = Math.min(1.8, 1 + Math.max(0, (combo || 2) - 2) * 0.12);
    } else {
      a.playbackRate = 1;
    }
    a.play();
  } catch (e) {
    // 音频播放失败不打断游戏。
  }
}

function setMuted(v) {
  muted = !!v;
  if (!muted) return;
  for (var k in ctxs) {
    try { ctxs[k].stop(); } catch (e) {}
  }
}

function isMuted() {
  return muted;
}

module.exports = {
  init: init,
  play: play,
  setMuted: setMuted,
  isMuted: isMuted
};
