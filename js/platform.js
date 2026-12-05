'use strict';

var hasWx = typeof wx !== 'undefined';

function getWindowInfo() {
  if (!hasWx) {
    return {
      windowWidth: 375,
      windowHeight: 667,
      pixelRatio: 2,
      safeArea: { top: 20, bottom: 667, left: 0, right: 375 }
    };
  }
  try {
    if (wx.getWindowInfo) return wx.getWindowInfo();
    return wx.getSystemInfoSync();
  } catch (e) {
    return { windowWidth: 375, windowHeight: 667, pixelRatio: 2 };
  }
}

function getCapsule() {
  if (!hasWx || !wx.getMenuButtonBoundingClientRect) return null;
  try {
    var r = wx.getMenuButtonBoundingClientRect();
    if (!r || !r.height) return null;
    return r;
  } catch (e) {
    return null;
  }
}

function getStorage(key, fallback) {
  if (!hasWx) return fallback;
  try {
    var v = wx.getStorageSync(key);
    if (v === '' || v === undefined || v === null) return fallback;
    return v;
  } catch (e) {
    return fallback;
  }
}

function setStorage(key, value) {
  if (!hasWx) return;
  try {
    wx.setStorageSync(key, value);
  } catch (e) {
    // 存储写满时静默降级，不打断游戏。
  }
}

function vibrate(type) {
  if (!hasWx || !wx.vibrateShort) return;
  try {
    wx.vibrateShort({ type: type || 'light' });
  } catch (e) {
    // 部分机型不支持震动，忽略。
  }
}

function onHide(fn) {
  if (hasWx && wx.onHide) wx.onHide(fn);
}

function onShow(fn) {
  if (hasWx && wx.onShow) wx.onShow(fn);
}

function createCanvas() {
  if (!hasWx || !wx.createCanvas) return null;
  return wx.createCanvas();
}

module.exports = {
  hasWx: hasWx,
  getWindowInfo: getWindowInfo,
  getCapsule: getCapsule,
  getStorage: getStorage,
  setStorage: setStorage,
  vibrate: vibrate,
  onHide: onHide,
  onShow: onShow,
  createCanvas: createCanvas
};
