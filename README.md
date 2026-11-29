# 方块拼图 · 离线微信小游戏

原生微信小程序（WXML/WXSS/JS）实现的 10×10 Block Puzzle。棋盘、待选区、拖拽预览与消除动画由 Canvas 2D 绘制，HUD/按钮/弹层由 WXML 承载。全程零网络请求、资源全本地、进度本地持久化，飞行模式可玩。

## 导入运行

1. 打开微信开发者工具 → 导入项目。
2. 目录选择本仓库根目录（含 `project.config.json`、`app.json`）。
3. AppID 可选择「测试号」（配置中为 `touristappid`）；开发者工具会自动填入。
4. 基础库建议 2.20.0 及以上；竖屏使用。
5. 编译后即可在模拟器或真机上用手指拖动方块。

无需安装依赖、无需 npm、无需后端、无需云开发、无需配置服务器域名。

## 玩法

- 10×10 棋盘，每批提供 3 个不规则方块，拖到棋盘落下。
- 放置后不可移动、不可旋转；越界或重叠会自动回弹。
- 填满一整行或一整列即消除；三个槽用完后自动补一批新方块。
- 剩余方块都没有合法落点时游戏结束。
- 计分：放置得「格数×1」；同消 k 行/列得 `10×k(k+1)/2`（k=1:10 / 2:30 / 3:60 / 4:100）。
- 无计时、无下落。最高分保存在本机。

## 目录结构

```
project.config.json / app.json / app.js / app.wxss / sitemap.json
pages/game/          页面：Canvas 2D 渲染与事件转发（只做渲染）
controllers/         game-controller.js：状态、触摸坐标映射、动画计时、落盘编排
core/                纯 JS 逻辑（Node 可直接 require，零设备/联网字样）
  constants.js       尺寸、计分、存储 key、状态枚举、Canvas 布局
  shapes.js          形状集与形状袋（单一配置点）
  rng.js             mulberry32，uint32 状态可序列化
  board.js           合法落点、放置、满行列、消除、无解判定
  engine.js          applyPlacement / commitPlacement 状态转移
  state.js           新局、快照校验与恢复、落盘序列化
services/            唯一接触 wx API 的地方
  storage.js         get/setStorageSync 封装 + 写满降级为只存 best
  audio.js           本地 WAV 播放，缺失/不支持时静默降级
assets/sounds/       place / clear / over 三个自制合成音效
tests/               Node 单测（board / engine / state / qa-supplement）与说明
```

分层纪律：`core/` 不出现 `wx.` / 联网 / 云 / 广告字样；只有 `services/` 接触 wx API；`controllers/` 不直接调用设备能力；`pages/game/` 只做渲染与事件转发。

## 本地存储

| Key | 类型 | 说明 |
| --- | --- | --- |
| `bp.best` | 整数 | 历史最高分 |
| `bp.pref` | `{v:1,muted,tutorialDone}` | 静音与新手引导标记 |
| `bp.session` | `{v:1,phase,cells[100],tray[3],score,best,rngState,seed,savedAt}` | 当前进度；`cells` 空格为 0、占用格存形状 key |
| `bp.debugSeed` | 整数（可选） | 调试用固定种子，显式写入才启用调试桥 |

策略：每次有效放置/消除后与 `onHide` 落盘；`ANIMATING` 落盘归一化为 `READY`；存储写满或失败时降级为只写 `bp.best`、内存继续、不弹错；冷启动校验快照非法则开新局。

前缀 `bp.` 与旧版 2048 的 `g2048.*` 完全隔离。

## 调试桥（默认关闭）

正式包不写入 `bp.debugSeed` 时，不会向 `wx` 注入任何调试入口。仅开发者工具中显式写入合法整数后启用：

```js
wx.setStorageSync('bp.debugSeed', 12345) // 显式开启；重启小程序后生效
```

启用后可在控制台使用（同时新局会使用该固定种子，便于复现）：

```js
wx.__BP__.getState()            // {phase,cells[100],tray[3],score,best,rngState,seed,pref,pending}
wx.__BP__.dispatch(slot, r, c)  // 在指定槽位/行列落子，返回是否接受
wx.__BP__.restart()             // 固定种子新局
wx.__BP__.restart(12345)        // 指定种子新局
```

移除该 key（`wx.removeStorageSync('bp.debugSeed')`）并重启即关闭。调试桥在页面 `onUnload` 时自动清理。

## 自测

```bash
node tests/board.test.js && node tests/engine.test.js && node tests/state.test.js && node tests/qa-supplement.test.js
```

最近一次结果：`board` 18 项、`engine` 18 项、`state` 13 项、`qa-supplement` 15 项，共 **64 项全部通过**。详见 `tests/README.md`。

## 本地预检

零依赖预检脚本，一条命令输出红绿灯（默认不联网）：

```bash
node tools/preflight.js            # 表格 + 汇总；有红项 exit 1
node tools/preflight.js --json     # 机器可读（stdout 仅 JSON，可直接 JSON.parse）
node tools/preflight.js --strict   # 黄项也视为失败
node tools/preflight.js --network  # 附加 git ls-remote origin（3 秒超时）
```

覆盖 10 个常规项 + 1 个按需项：Node >= 18、仓库根识别、`compileType` 与入口文件一致、AppID 格式、开发者工具 CLI、git 工作区/分支、四个单测、两个宿主自测、零网络静态扫描、包体预估；`--network` 时再加出网探测。

| 结果 | 含义 | 退出码 |
| --- | --- | --- |
| 通过 | 符合预期 | 不阻断 |
| 警告 | 不满足但不致命（`touristappid`、开发者工具缺失、包体 >2MB 等） | 默认不阻断；`--strict` 下 exit 1 |
| 失败 | 必须修复（单测失败、命中联网 API、包体 >4MB 等） | exit 1 |

CI 环境下（`CI` / `GITHUB_ACTIONS`）开发者工具、出网、分支三项自动降级为不阻断的警告，因此 `--strict` 在无开发者工具、无外网的 runner 上也能正常通过。

## CI 门禁

`.github/workflows/ci.yml`：push 任意分支与 pull_request 触发，`ubuntu-latest` + Node 20，不安装任何 npm 依赖。

执行顺序：checkout → Node 版本校验 → 四个单测 → `layout-check` / `runtime-smoke` → `node tools/preflight.js --strict` → 汇总。任一单测或自测失败、预检出现红项，job 立即失败；连续执行不用 `continue-on-error` 掩盖。

## 已知限制与风险

- 当前环境无法运行微信开发者工具 / MCP 真机调试，Canvas 渲染与冷启动 ≤5s 需在 iPhone 13/14 上实测。
- 任务附件中的架构冻结记录写的是 Cocos Creator 3.8.x；本次按客户「进入开发」指令中给定的原生 WXML/WXSS/JS + Canvas 2D 基线实现，请确认最终口径。
- 音效为极简合成 WAV；若设备不支持解码会自动静默，不影响玩法。素材来源为自制合成，版权与最终选型待 Q4 确认。
- 本地存储容量由微信决定；写满时仅保证最高分落盘，当局进度可能丢失。
- `touristappid` 仅用于开发导入；正式发布需在微信公众平台替换为自己小程序的 AppID。
- DAU 由客户在微信后台自验，程序内不埋点、不计数、不上报。
