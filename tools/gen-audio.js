'use strict';

// 生成四个极短音效，避免引入外部素材与版权问题。
// 运行：node tools/gen-audio.js
var fs = require('fs');
var path = require('path');

var RATE = 22050;
var OUT = path.join(__dirname, '..', 'assets', 'audio');

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function render(duration, fn) {
  var n = Math.floor(RATE * duration);
  var data = new Float32Array(n);
  for (var i = 0; i < n; i++) data[i] = fn(i / RATE);
  return data;
}

function sinePhase(t, freqFn) {
  // 简易相位积分，支持扫频
  var steps = Math.max(1, Math.floor(t * 200));
  var phase = 0;
  for (var i = 0; i < steps; i++) {
    var tt = (i / steps) * t;
    phase += 2 * Math.PI * freqFn(tt) * (t / steps);
  }
  return Math.sin(phase);
}

function writeWav(file, samples) {
  var n = samples.length;
  var buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (var i = 0; i < n; i++) {
    var v = clamp(samples[i], -1, 1);
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  fs.writeFileSync(file, buf);
  console.log(file, (buf.length / 1024).toFixed(1) + 'KB');
}

var drop = render(0.14, function (t) {
  var f = 150 * Math.exp(-9 * t) + 65;
  var body = sinePhase(t, function () { return f; }) * Math.exp(-16 * t) * 0.85;
  var click = (Math.random() * 2 - 1) * Math.exp(-70 * t) * 0.18;
  return body + click;
});

var clear = render(0.22, function (t) {
  var env = Math.exp(-11 * t);
  var a = Math.sin(2 * Math.PI * 740 * t);
  var b = Math.sin(2 * Math.PI * 1110 * t) * 0.6;
  var noise = (Math.random() * 2 - 1) * Math.exp(-60 * t) * 0.12;
  return (a + b) * env * 0.55 + noise;
});

var chain = render(0.32, function (t) {
  var notes = [660, 880, 1180];
  var out = 0;
  for (var i = 0; i < notes.length; i++) {
    var start = i * 0.075;
    if (t >= start) {
      var lt = t - start;
      out += Math.sin(2 * Math.PI * notes[i] * lt) * Math.exp(-9 * lt) * 0.42;
    }
  }
  return out;
});

var over = render(0.5, function (t) {
  var f = 300 * Math.exp(-2.2 * t) + 70;
  var body = sinePhase(t, function () { return f; }) * Math.exp(-4.5 * t) * 0.65;
  var sub = Math.sin(2 * Math.PI * 55 * t) * Math.exp(-5 * t) * 0.25;
  return body + sub;
});

writeWav(path.join(OUT, 'drop.wav'), drop);
writeWav(path.join(OUT, 'clear.wav'), clear);
writeWav(path.join(OUT, 'chain.wav'), chain);
writeWav(path.join(OUT, 'over.wav'), over);
