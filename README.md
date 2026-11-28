# 2048 · 离线微信小游戏

原生微信小程序（WXML/WXSS/JS）实现的经典 4×4 2048。全程零网络请求、资源全本地、进度本地持久化，飞行模式可玩。

## 导入运行

1. 打开微信开发者工具 → 导入项目。
2. 目录选择本仓库根目录（含 `project.config.json`、`app.json`）。
3. AppID 可选择「测试号」（配置中为 `touristappid`）；开发者工具会自动填入。
4. 基础库建议 2.20.0 及以上；较低版本通过 `wx.canIUse` 静默降级。
5. 编译后即可在模拟器用鼠标拖拽棋盘滑动，真机用手指滑动。

无需安装依赖、无需后端、无需云开发、无需配置服务器域名。

## 玩法

- 手指在棋盘上四向滑动，所有方块同步移动。
- 相同数字相遇合并一次，每块每步最多合并一次。
- 每次有效移动后随机新增一块（90% 为 2，10% 为 4）。
- 合成 2048 获胜，可选择「继续挑战」；无可合并且填满时失败。
- 「重开」一键开始新局；最高分永久保存在本机。

## 目录结构

```
project.config.json / app.json / app.js / app.wxss / sitemap.json
pages/game/        页面与样式、触摸手势、调试桥安装
controllers/       game-controller.js：状态机、动画 tiles、输入锁、落盘
core/              纯 JS 逻辑（Node 可直接 require，零 wx/网络字样）
  constants.js     尺寸、目标值、存储 key、状态枚举
  rng.js           mulberry32，uint32 状态可序列化
  board.js         空盘、合法性校验、生成、可走性
  engine.js        四向拆线 + 压紧 + i+=2 合并 + 得分
  state.js         状态机与快照序列化/恢复
services/          唯一接触 wx API 的地方
  storage.js       get/setStorageSync 封装 + 写满降级为只存 best
  audio.js         本地 WAV 播放，缺失/不支持时静默降级
assets/sounds/     4 个轻量本地音效（spawn/merge/win/lose）
tests/             Node 单测（engine/state）与说明
```

## 本地存储

| Key | 类型 | 说明 |
| --- | --- | --- |
| `g2048.best` | 整数 | 历史最高分 |
| `g2048.pref` | `{v:1,muted,tutorialDone}` | 静音与新手引导标记 |
| `g2048.session` | `{v:1,phase,cells[16],score,won,keepPlaying,rngState,seed,savedAt}` | 当前进度；`phase` 为兼容扩展字段，旧快照缺失时由 `won/keepPlaying` 推导 |
| `g2048.debugSeed` | 整数（可选） | 调试用固定种子，设置后新局可复现 |

策略：每次有效滑动后与 `onHide` 落盘；无效滑动不落盘；存储写满或失败时降级为只存 best、内存继续、不弹错；冷启动校验快照非法则开新局。

## 调试桥（默认关闭）

`pages/game/game.js` 的调试桥**默认关闭**，正式包不会向 `wx` 注入任何调试入口。仅在开发者工具中显式写入合法的固定种子后才会启用：

```js
wx.setStorageSync('g2048.debugSeed', 12345) // 显式开启；重启小程序后生效
```

启用后可在控制台使用：

```js
wx.__G2048__.getState()          // {phase,cells,score,best,won,seed,rngState,...}
wx.__G2048__.dispatch('left')    // 'up'|'down'|'left'|'right'
wx.__G2048__.restart()           // 随机新局（仍受 debugSeed 影响）
wx.__G2048__.restart(12345)      // 固定种子新局
```

移除该 key（`wx.removeStorageSync('g2048.debugSeed')`）并重启即关闭。注意：`g2048.debugSeed` 同时会让新局使用固定种子，仅用于联调，发布前请确认用户存储中不存在该值。调试桥在页面 `onUnload` 时自动清理。

## 自测

```bash
node tests/engine.test.js && node tests/state.test.js && node tests/qa-supplement.test.js
```

修复版最近一次结果：`engine.test.js` 16 项、`state.test.js` 15 项、`qa-supplement.test.js` 9 项，共 40 项全部通过。详见 `tests/README.md`。

## 已知限制

- 未适配平板/折叠屏的宽屏布局，`pageOrientation` 固定为竖屏。
- 音效为极简合成 WAV；若设备不支持 WAV 解码会自动静默，不影响玩法。
- 本地存储容量由微信决定；写满时仅保证最高分落盘，当局进度可能丢失。
- `touristappid` 仅用于开发导入；正式发布需在微信公众平台替换为自己小程序的 AppID。
- 未在真机上逐型号验证基础库 2.20.0 的渲染差异，仅按能力探测做了降级处理。
