# 星尘逃亡 · 打字追迹

一款纯前端、零依赖的英文打字竞速游戏。新伊甸星环都市的星尘核心失窃，你可以在「追迹者」与黑客「流光」之间选择身份，在环城高架上用输入速度完成追截或逃亡。

机制参考经典打字追迹玩法，但世界观、角色、载具、美术与全部英文文本均为原创。

## 运行

零依赖、无需构建，但源码使用原生 ES Modules，需要通过 HTTP 打开（`file://` 会被浏览器的模块 CORS 策略拦截）：

```bash
cd stardust
python3 -m http.server 8000
# 打开 http://127.0.0.1:8000
```

也可以使用 `npm run serve`（同样只是启动 `python3 -m http.server`）。建议使用较新的 Chrome / Edge / Firefox / Safari，并允许页面创建 AudioContext 以播放合成音效。

## 操作

| 按键 | 作用 |
| --- | --- |
| 任意可打印 ASCII 字符 | 输入当前高亮字符 |
| Backspace | 可选：清除错误提示（不按也能继续） |
| Esc | 暂停 / 继续；结算界面返回主菜单 |
| Enter | 结算界面再次挑战 |
| 鼠标 | 选择身份、文本、载具等级，开始 / 暂停 / 重试 |

输错字符只会计一次错误、速度归零并降回步行，不会吞掉后续输入；直接重新输入当前正确的字符就能继续推进，不需要按退格。退格仍可用于手动清掉错误提示。

## 核心规则

- 双方沿 2400 米闭合环线同向移动，位置按环形距离计算。
- 追迹者将间距缩短到 5 米以内即「接舷成功」；流光只要输入完全文即抵达地下传输点。
- 若全文先被输入完而追迹者仍未追上，则流光获胜。
- 每个正确字符推进 `1.25m × 载具等级系数 × 当前档位倍率`。
- AI 以固定巡航速度连续移动，并带有起步加速与轻微正弦波动。

### 自动档位

档位由最近 1.8 秒内的 CPS（每秒正确字符数）驱动，并带有升降档迟滞，避免在阈值附近抖动。

| 档位 | CPS 阈值 | 速度倍率 | 追迹者载具 | 流光载具 |
| --- | ---: | ---: | --- | --- |
| 0 | 0 | 1.00× | 徒步追迹 | 徒步奔逃 |
| 1 | 3.0 | 1.55× | 光影滑板 | 光影滑板 |
| 2 | 4.4 | 2.15× | 磁浮摩托 | 磁浮摩托 |
| 3 | 5.9 | 2.85× | 天穹拦截车 | 流光飞梭 |

- 升档需要持续高速输入约 0.55 秒，降档需要低输入约 0.70 秒。
- 单次输入错误会立即降到 0 档。
- 超过约 1.1 秒没有正确输入也会开始降档。

### 难度

| 等级 | 玩家推进系数 | AI 巡航速度 | 初始间距 |
| --- | ---: | ---: | ---: |
| I 标准级 | 0.92× | 4.8 m/s | 160m |
| II 竞速级 | 1.00× | 6.8 m/s | 190m |
| III 原型级 | 1.12× | 8.8 m/s | 220m |

玩家与对手的载具等级可以分别选择，因此可以组合出偏休闲或偏硬核的对局。

## 文本库

| # | 中文标题 | English | 长度 |
| --- | --- | --- | ---: |
| 01 | 幽灵信号 | Ghost Signal | 402 字符 |
| 02 | 停电账簿 | The Blackout Ledger | 461 字符 |
| 03 | 收容失效报告 | Containment Report | 443 字符 |
| 04 | 流光最后的留言 | Last Message from Liuguang | 529 字符 |

全部文本为 ASCII 英文，避免中文输入法与全角字符导致判定歧义。本地最佳 WPM 按「身份 + 文本」写入 `localStorage`。

## 目录结构

```text
stardust/
├── index.html              # 页面骨架、菜单 / 游戏 / 结算 DOM
├── css/style.css           # 赛博霓虹 UI、HUD、响应式布局、动效
├── js/
│   ├── content.js          # 角色、档位、载具、文章数据（ES Module）
│   ├── core.js             # TypingSession / GearMachine / RaceModel 纯逻辑
│   ├── random.js           # SeededRandom：可复现的背景随机序列
│   ├── sprite.js           # 载具精灵类层次（SpriteArt → VehicleArt → 各档位）
│   ├── audio.js            # WebAudio 合成音效与环境低频
│   ├── renderer.js         # 2.5D 环城高架渲染、粒子、冲击波
│   ├── menu-scene.js       # 主菜单动态城市 / 星环背景
│   ├── ui.js               # TypingView / GameHUD / OverlayView
│   ├── game.js             # 对局控制器与状态机
│   └── app.js              # App 入口：MenuController + 场景切换 + 启动
├── test/core.test.js       # 纯逻辑测试（Node ESM）
├── package.json            # type: module，仅用于 Node 测试与本地服务脚本
└── README.md
```

### 结构说明

- 全部模块使用原生 ES Modules（`import` / `export`），没有全局命名空间或 IIFE 包装；浏览器只加载 `js/app.js` 一个入口。
- `TypingSession`：严格字符匹配、输错锁推进但可直接重打恢复、退格清除、正确率 / 连击 / WPM。
- `GearMachine`：CPS 窗口、升档与降档迟滞、错误降档、暂停保档。
- `RaceModel`：环形位置、间距、接舷判定、全文完成判定；大跨度移动会被精确截断在接舷点，不能跳判。
- `ArenaRenderer`：椭圆环道采用前后分段着色与远近视差，广告牌、粒子、雨幕和冲击波均由代码绘制。
- 精灵类层次：`SpriteArt` 提供 Canvas 绘制原语；`VehicleArt` 定义载具接口（`draw` / `labelOffset` / `emblemMount`），`WalkerArt`、`HoverboardArt`、`HoverbikeArt`、`InterceptorArt` 各自实现一个档位；`StarCoreArt`、`TracerMarkArt` 是挂件；`RacerSprite` 只负责阴影、尾迹、姿态与标签，按档位多态选择载具。新增载具只需继承 `VehicleArt` 并加进 `RacerSprite` 的列表。
- `Game`：`idle → countdown → playing ⇄ paused → ending → result` 状态机，负责输入、AI、档位、HUD、音效与结算。
- `MenuController / App`：菜单选择、身份与载具配置、菜单 ↔ 对局场景切换、全局静音状态。

## 测试

```bash
cd stardust
node test/core.test.js   # 或 npm test
```

当前共 17 项检查，覆盖：

- 输入推进、输错锁推进、重打恢复、退格清除、准确率；
- 高速升档、中速稳档、低速步行、错误降档、空闲降档、暂停保档；
- 环形追击、大跨度移动截断、追迹者获胜、流光获胜、绕圈后的间距稳定性。

## 范围说明

当前版本为单机对 AI。局域网双人没有实现，游戏运行也不需要任何网络请求或外部依赖。
