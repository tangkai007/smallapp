# 单元测试

`core/` 是纯 CommonJS，Node 可直接 `require`，无需安装任何依赖。

## 运行

在项目根目录执行：

```bash
node tests/engine.test.js
node tests/state.test.js
```

或一次跑完：

```bash
node tests/engine.test.js && node tests/state.test.js
```

## 覆盖范围

`engine.test.js`（16 项）

- 四方向拆线顺序、压紧与 `i+=2` 合并
- `[2,2,2,2]→[4,4,0,0]`、`[4,4,8,0]→[8,8,0,0]`、隔空合并、禁止连锁合并
- 横向/纵向四向滑动、gained 累加、trace / merges 结构
- 无效滑动不生成新块且不消耗随机数；有效滑动恰好消耗两次 `next()`
- mulberry32 同种子可复现、状态可序列化恢复
- `hasMoves` / `checkStatus` 胜负判定优先级

`state.test.js`（15 项）

- 新局两块、同种子复现、不同种子产生不同盘面
- 无效滑动不改状态；有效滑动 `READY→MOVING`、计分与 best 更新
- 动画期输入锁、180ms 提交后的 `READY|WON|LOST`
- 胜利后可继续挑战、失败判定、快照序列化/恢复后继续走同一序列
- 非法快照冷启动被拒绝、pref 校验、best 清洗
- **零网络证据**：扫描 `core/` 源码，断言不含设备 API、`request`、`cloud`、`ad`、`http`、网络/云开发/广告字样

## 零网络人工复核

```bash
# 全工程（core 必须为 0；仅 services/ 与 pages/game/game.js 允许出现 wx.）
grep -rnE "wx\.|wx\.request|cloud|ad" core/ || echo "core clean"
```
