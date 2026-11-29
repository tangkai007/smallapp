'use strict';
// 本文件与 services/audio.js 是全工程唯一接触 wx API 的地方。
// 所有读写都包 try/catch，并用 canIUse 做能力探测；失败静默降级，绝不弹错。
var K = require('../core/constants').STORAGE_KEYS;
var stateCore = require('../core/state');

// 能力探测不依赖 wx.canIUse：小游戏端该方法随基础库/工具版本时有时无，
// 断言失败会静默降级为「不存档」，改为按方法是否存在判断，两端语义一致。
function canUse(method) {
  return typeof wx !== 'undefined' && typeof wx[method] === 'function';
}

function read(key, fallback) {
  try {
    if (!canUse('getStorageSync')) return fallback;
    var v = wx.getStorageSync(key);
    return (v === '' || v === undefined || v === null) ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function write(key, value) {
  try {
    if (!canUse('setStorageSync')) return false;
    wx.setStorageSync(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

function getBest() {
  return stateCore.sanitizeBest(read(K.BEST, 0));
}

function setBest(v) {
  return write(K.BEST, stateCore.sanitizeBest(v));
}

function getPref() {
  var p = read(K.PREF, null);
  return stateCore.isValidPref(p) ? p : stateCore.defaultPref();
}

function setPref(p) {
  return write(K.PREF, stateCore.isValidPref(p) ? p : stateCore.defaultPref());
}

function getSession() {
  var s = read(K.SESSION, null);
  return stateCore.isValidSession(s) ? s : null;
}

// 写满/失败降级为只写 best，内存状态继续运行；不抛错、不弹窗。
function saveSession(session, best) {
  var ok = write(K.SESSION, session);
  if (!ok) {
    write(K.BEST, stateCore.sanitizeBest(best));
    return false;
  }
  if (best !== undefined && best !== null) write(K.BEST, stateCore.sanitizeBest(best));
  return true;
}

function getDebugSeed() {
  var v = read(K.DEBUG_SEED, null);
  return (Number.isInteger(v) && v >= 0 && v <= 0xffffffff) ? (v >>> 0) : null;
}

module.exports = {
  canUse: canUse,
  read: read,
  write: write,
  getBest: getBest,
  setBest: setBest,
  getPref: getPref,
  setPref: setPref,
  getSession: getSession,
  saveSession: saveSession,
  getDebugSeed: getDebugSeed,
  KEYS: K
};
