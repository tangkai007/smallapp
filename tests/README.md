# 单元测试

`core/` 是纯 CommonJS，Node 可直接 `require`，无需安装任何依赖。

## 运行

在项目根目录执行（需 Node 14+，无 npm 依赖）：

```bash
node tests/board.test.js
node tests/engine.test.js
node tests/state.test.js
node tests/qa-supplement.test.js
```

或一次跑完：

```bash
node tests/board.test.js && node tests/engine.test.js && node tests/state.test.js && node tests/qa-supplement.test.js
```

## 覆盖范围（共 64 项）

`board.test.js`（18 项）

- 100 格空盘、cells / tray 合法性校验
- `canPlace` 越界、重叠、合法索引
- `place` 纯函数性与非法回退
- `findFullLines` 满行 / 满列 / 多行多列
- `clearLines` 交叉点去重、无满行时不变
- `hasAnyPlacement` 孤立空格与横条、槽全空
- 形状集边界与颜色、形状袋抽取复现

`engine.test.js`（18 项）

- 放置合法性四种 reason：`locked` / `invalid_slot` / `invalid_place` / 接受
- 计分：放置格数×1；同消 k=1/2/3/4 得 10/30/60/100
- 三槽用尽补块、未用尽不补块、rngState 推进
- 无解判定 OVER 与仍有解 READY
- `ANIMATING` 相位、`pending` 与 180ms 提交结果
- `applyPlacement` 纯函数性、消除动画数据

`state.test.js`（13 项）

- pref / best 清洗、`createNewGame` 与种子复现
- 快照合法性校验（v / phase / cells / tray / 数值 / uint32）
- `restoreGame` 字段还原、`toSession` 动画态归一化
- 快照回滚：ANIMATING 落盘后冷启动与 commit 后一致
- 恢复后走同一随机序列、死盘兜底 OVER、best 保底

`qa-supplement.test.js`（15 项）

- 连续 10 次有效落子：零联网 API、盘面合法、可提交推进
- 无效落点轻反馈、不改盘、不落盘
- `onHide` 动画中提交 + 落盘一致性
- 存储写满降级只保 best、异常存储值清洗
- 零网络静态扫描：`core/` 无设备/联网/云/广告字样；全产品源码无联网/登录/广告 API；无 DAU/埋点/上报代码
- 调试桥门控（默认关闭 / 显式种子启用 / `onUnload` 清理）
- 触摸坐标映射（含缩放）、完整拖拽流程、固定种子复现、落盘一致性

## 零网络人工复核

```bash
# core/ 必须 0 命中；仅 services/ 与 pages/game/game.js 允许出现 wx.
grep -rnE "wx\.|request|cloud|https?://" core/ || echo "core clean"
```
