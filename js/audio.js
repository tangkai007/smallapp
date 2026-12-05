'use strict';

// 唯一接触音频 API 的层。失败时静默降级，不影响游戏。
var hasWx = typeof wx !== 'undefined';

var FILES = {
  drop: 'assets/audio/drop.wav',
  clear: 'assets/audio/clear.wav',
  rotate: 'assets/audio/rotate.wav',
  chain: 'assets/audio/chain.wav',
  over: 'assets/audio/over.wav',
  bgm: 'assets/audio/bgm.wav'
};

var VOLUME = {
  drop: 0.45,
  clear: 0.5,
  rotate: 0.35,
  chain: 0.5,
  over: 0.55,
  bgm: 0.4
};

var LOOPS = { bgm: true };

var ctxs = {};
var muted = false;
var ready = false;
var bgmWanted = false;

function init() {
  if (!hasWx || !wx.createInnerAudioContext || ready) return;
  ready = true;
  for (var k in FILES) {
    try {
      var a = wx.createInnerAudioContext();
      a.src = FILES[k];
      a.volume = VOLUME[k];
      a.loop = !!LOOPS[k];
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
  if (!a || LOOPS[name]) return;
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

function startBgm() {
  bgmWanted = true;
  if (muted) return;
  var a = ctxs.bgm;
  if (!a) return;
  try {
    a.volume = VOLUME.bgm;
    a.play();
  } catch (e) {}
}

function pauseBgm() {
  var a = ctxs.bgm;
  if (!a) return;
  try { a.pause(); } catch (e) {}
}

function resumeBgm() {
  if (!bgmWanted || muted) return;
  var a = ctxs.bgm;
  if (!a) return;
  try { a.play(); } catch (e) {}
}

function stopBgm() {
  bgmWanted = false;
  var a = ctxs.bgm;
  if (!a) return;
  try { a.stop(); } catch (e) {}
}

function setMuted(v) {
  muted = !!v;
  if (muted) {
    for (var k in ctxs) {
      try { ctxs[k].stop(); } catch (e) {}
    }
  } else {
    resumeBgm();
  }
}

function isMuted() {
  return muted;
}

module.exports = {
  init: init,
  play: play,
  startBgm: startBgm,
  pauseBgm: pauseBgm,
  resumeBgm: resumeBgm,
  stopBgm: stopBgm,
  setMuted: setMuted,
  isMuted: isMuted
};
