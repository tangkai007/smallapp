# 方块坠落 · 离线微信小游戏

重力塌落式方块拼图。10×10 棋盘，三块托盘，方块拖进某一列后受重力下落堆叠；填满整行或整列消除，上方的方块会塌落，可能再次消除形成连锁。

全程零网络请求、无后端、无登录、无分享、无广告、无内购，飞行模式可玩。

## 玩法

- 从托盘选中一块，拖到棋盘的某一列，松手后整块从上方落到堆叠顶部。
- 点按托盘里的方块可以旋转 90°，最多四个朝向。
- 填满任意一整行或一整列即可消除，消除后逐列向下塌落。
- 塌落后如果又形成整行/整列，继续消除，形成连锁，分数翻倍。
- 堆到顶行、或三块都无处可放时结束。
- 最高分保存在本机。

## 计分

| 项 | 分数 |
| --- | --- |
| 放置 | 每格 +1 |
| 消除一线 | +100 |
| 同时消 n 线 | +50 × (n-1) |
| 连锁第 k 层 | 该波得分 × k |
| 全清 | +1000 |

## 运行

1. 打开微信开发者工具，导入本仓库根目录（含 `game.json`、`game.js`、`project.config.json`）。
2. `project.config.json` 中 `compileType` 为 `game`，AppID 沿用 `wxd11b7fb7bbe6d42c`。
3. 基础库 2.20.0 及以上。
4. 编译后即可在模拟器拖拽；真机预览用同一 AppID 生成预览码。

## 目录

```
game.js                 入口
game.json               小游戏配置（竖屏）
project.config.json     开发者工具配置（compileType=game）
core/                   纯 JS 逻辑，零 wx/网络，可被 Node 直接 require
  constants.js          棋盘、阶段、计分、存储 key
  rng.js                mulberry32，可序列化
  pieces.js             16 种块型、旋转、权重、随机
  board.js              落点、放置、整行/列、塌落、死局判断
  game.js               状态机、托盘、消除连锁、计分、结束
js/                     渲染与平台壳
  platform.js           唯一接触 wx 基础 API 的层
  audio.js              音效与 BGM 的创建、播放、暂停、静音
  theme.js              暖木 / 奶油两套调色板
  render.js             Canvas 2D 绘制、布局、动画、命中区域
  app.js                游戏循环、触摸输入、存档、场景
assets/audio/           drop/clear/rotate/chain/over 五个音效 + bgm 循环
tools/gen-audio-stable.mjs  调用本机 Stable Audio 生成音频，可重跑
tools/gen-audio.js     早期的程序化音效脚本，保留作兜底
tests/
  blockfall.test.js     核心逻辑单测，零依赖
  smoke.test.js         假 canvas / wx 的渲染与交互冒烟测试
```

## 音频生成

音频由本机 `Stable Audio 3 Small-SFX` 服务生成，输出 PCM16 / 44.1kHz / 单声道，脚本再交叉淡化并降采样到 22.05kHz，控制包体。

```bash
node tools/gen-audio-stable.mjs
```

服务源码与权重在同机 `D:\workspace\workbuddy\github\stable-audio-3-demo`，脚本会自行拉起 `127.0.0.1:7860`、串行生成、下载并在结束后关闭服务。BGM 为 28 秒无缝循环；短音效按 `one_shot` 裁剪。

## 图标

- `icons/blockfall-icon.png`：512×512，79 KB，用于微信小游戏后台头像。
- `icons/blockfall-icon-144.png`：144×144 预览版。
- `icons/blockfall-icon.svg`：矢量源文件；修改 `tools/gen-icon.js` 后运行 `node tools/gen-icon.js` 重新生成。

图标不参与游戏运行，`packOptions` 已忽略 `icons/`。

## 单测

```bash
node tests/blockfall.test.js
node tests/smoke.test.js
```

核心覆盖落点、整块下落、整行/整列消除、塌落、连锁、计分、全清、死局、旋转、固定种子、补块；冒烟覆盖四阶段渲染、开始/换肤/静音/拖拽/落子链路。

## 实现说明

- 仓库原有 2048 是原生小程序（WXML/WXSS）。本分支按小游戏形态重建为原生 Canvas 2D，入口为 `game.js` + `game.json`，不引入 Cocos，原因是当前机器未安装 Cocos Creator、且 4MB 主包限制下原生渲染更稳。
- `core/` 与渲染完全解耦，后续若要迁到引擎，可直接复用。
- 当前为 M2 可玩版：玩法闭环、两套皮肤、落块/消除/塌落反馈、五个音效、轻柔 BGM、静音开关、首次提示、暂停与结算均已完成。真机会话恢复与更多内容留到后续版本。

## V1 边界

不做：登录、云存档、排行榜、分享、广告、内购、每日同题、订单模式、关卡、建造 Meta、实时对战。

## 包体

目标主包 ≤ 3.2 MB，红线 4 MB。当前代码 + 六个音频约 1.4 MB，其中 BGM 约 1.2 MB。
