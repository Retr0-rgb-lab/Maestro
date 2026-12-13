# Maestro 技术路线与手势映射设计

> v0.1 草案 · 2026-12-12 · 待拍板
>
> 输入：Google Doc《手势操纵电脑》（Gemini 对话记录）[1][1]
> 范围：Windows 桌面、普通前置摄像头、不买专用硬件

## 0. 结论速览

- **路线**：Python 原生栈。MediaPipe Tasks（手部 21 点）+ OpenCV（采集）+ ctypes 调 `SendInput`（注入键鼠）+ PySide6（透明叠加层），在 Windows 原生环境运行。
- **手势体系**：手型即模式。握拳 = 松开，指向 = 光标，捏合 = 左键，双指 = 滚轮，张掌 = 系统手势，OK = 菜单。6 个静态手型，3 类动态手势。
- **原文档要改 4 处**：旧 `mp.solutions` 接口已移除、Model Maker 已弃用、Windows 上 Python 版无 GPU 代理、“捏合最佳”有反证（`1.3）。
- **下一步**：M0 探针（半天）测帧率、延迟、注入可用性，再决定是否沿 A 路线走完。

## 1. 背景

### 1.1 目标

用笔记本前置摄像头识别手势，替代鼠标完成桌面操作：移动、单击、双击、拖拽、右键、滚动、缩放、切换虚拟桌面、任务视图、显示桌面；支持用户自己录手势并绑定快捷键。

### 1.2 非目标（v1）

隔空打字、3D 建模、macOS/Linux、多用户、语音。

### 1.3 对原文档的修正

| 原文档说法                    | 2026-12 的情况                                                                                                                                                                                                                                 | 依据         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 直接调 `mp.solutions.hands` | 社区 issue 报告：0.10.31 起 `mp.solutions` 已移除；当前版本 1.4.0（2026-12-11 发布）。改用 Tasks API `HandLandmarker`                                                                                                                      | [2][4][6][7] |
| 用 Model Maker 训练自定义手势 | 官方定制指南标注 Deprecated，不再维护                                                                                                                                                                                                          | [3][3]       |
| 纯 CPU 30–60 FPS             | Windows 上 Python 版的 GPU 代理仍不可用：issue #4575 于 2026-10-28 以“改用 Web API”关闭。帧率需实测                                                                                                                                          | [5][5]       |
| 捏合是点击的最佳选择          | ISS 2022 的 Fitts 实验：食指敲击（Tap）最快（1490 ms，捏合 1810 ms）；错误率 Dwell 0%、Tap 1.77%、Pinch 1.99%；Tap 与 Dwell 的目标回入次数比 Push 与 Pinch 低约一半。实验有 Ultraleap 成员参与，用精确 3D 追踪完成，结论不能直接搬到单目摄像头 | [9][9]       |

“不需要深度相机”的结论成立，保留。

### 1.4 运行环境

- 仓库在 `E:\College_Projects\Maestro`，开发在 WSL；**运行必须在 Windows 原生**，WSL 拿不到摄像头，也不能向 Windows 注入键鼠。
- Python 建议 3.12 + uv。MediaPipe 1.4.0 声明支持 3.9–3.14 [7][7]，3.14 上其余依赖（PySide6 等）先在 M0 验证。

## 2. 技术路线

### 2.1 候选路线

| 路线             | 组成                                                                  | 优势                                                        | 代价                                                                           | 判断                     |
| ---------------- | --------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------ |
| A Python 原生    | MediaPipe Tasks（CPU）+ OpenCV + ctypes `SendInput` + PySide6       | 单进程；落地最快；可开窗口看骨架，调试直观；AI 辅助最顺手   | Windows 无 GPU 代理；PyInstaller 体积大；UI 表现力一般                         | **v1 采用**        |
| B Web 壳         | Electron/Tauri + `@mediapipe/tasks-vision`（GPU）+ 原生侧车注入键鼠 | 官方推荐的 Windows GPU 路径 [5][5]；CSS/Canvas 做全息 UI 强 | 两套进程；WebView 的摄像头权限与帧延迟不可控                                   | A 的帧率不达标时切换     |
| C Ultraleap 硬件 | Leap Motion Controller 2 + Ultraleap SDK                              | 典型 120 Hz；红外，暗光可用；真 3D                          | 起价 $219（官网搜索摘要，未能打开产品页核实）；要固定摆放；商用需授权          | 摄像头方案不可接受时再上 |
| D 深度相机       | RealSense / Orbbec / OAK-D                                            | 真深度                                                      | 贵；RealSense 2025-07 从 Intel 分拆，2026 年被 Cognex 以 5 亿美元收购 [13][13] | 不需要                   |
| E 自训练模型     | HaMeR / WiLoR / RTMPose                                               | 3D 网格更准                                                 | 重，CPU 做不到实时；许可复杂                                                   | 不需要                   |

### 2.2 A 路线架构

```
摄像头线程          视觉线程               手势引擎                      执行
OpenCV ──帧──▶ HandLandmarker ──21 点──▶ 归一化 → 1€ 滤波 ──▶ 状态机 ──▶ SendInput
(DSHOW,            (VIDEO 模式,            → 手型 / 捏合 / 速度判定      │       (ctypes)
 640×480,           CPU, 双手)                      │                 │
 缓冲=1)                                         └─ 骨架 + 状态 ──▶ PySide6 叠加层
                                                    配置 / 样本 ◀── TOML + JSON
```

| 模块     | 选型                                                           | 要点                                                                                                                   |
| -------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 视觉     | `mediapipe` 1.4.0，`mp.tasks.vision.HandLandmarker` [2][2] | VIDEO 模式：优先跟踪，丢失才重跑手掌检测；`num_hands=2`；输出图像坐标、世界坐标（米）、左右手                        |
| 采集     | `opencv-contrib-python`，`VideoCapture(0, CAP_DSHOW)`      | MJPG、640×480、30/60 fps、`CAP_PROP_BUFFERSIZE=1`（不是所有后端都生效）；属性设置后回读确认；独立线程只保留最新一帧 |
| 平滑     | 1€ Filter [8][8]，自实现约 40 行                              | 官方调参法：先定 `fcmin` 去抖，再加 `beta` 降高速滞后                                                              |
| 手势判定 | 规则（手型、捏合、速度）+ kNN（自定义手势）                    | 见 `3                                                                                                                  |
| 输入注入 | ctypes → `user32.SendInput` [10][10]                        | 绝对坐标 0–65535，多显示器加 `VIRTUALDESK`；滚轮按 120 的倍数                                                       |
| 叠加层   | PySide6                                                        | `FramelessWindowHint` + `WindowStaysOnTop` + `WA_TranslucentBackground` + `WindowTransparentForInput`          |
| 配置     | TOML + JSON，放 `%APPDATA%\Maestro`                          | 绑定、阈值、激活区、自定义手势样本                                                                                     |
| 打包     | uv + PyInstaller                                               | 后期再定                                                                                                               |

Tasks 另有 `GestureRecognizer`，内置 None、Closed_Fist、Open_Palm、Pointing_Up、Thumb_Down、Thumb_Up、Victory、ILoveYou 八类 [15][15]。它不含“双指并拢”等本设计需要的手型，也不能自定义，只作对照基线，主判定用规则。

延迟预算（估计值，M0 实测后替换）：

| 环节                   | 估计      | 备注                                 |
| ---------------------- | --------- | ------------------------------------ |
| 摄像头曝光、读出、传输 | 20–60 ms | 最大且最不可控；暗光下自动曝光会拉长 |
| HandLandmarker 推理    | 10–25 ms | CPU、640×480                        |
| 滤波与判定             | 2–8 ms   | 1€ 在低速时的滞后                   |
| SendInput              | < 2 ms    |                                      |
| 合计                   | 35–95 ms | 目标 p95 < 100 ms                    |

### 2.3 B 路线：何时切换

出现以下任一情况就切 B：M0 实测 CPU 推理 p95 > 30 ms；暗光下频繁丢手且无法接受；叠加层要做复杂动效。

做法：Tauri 或 Electron 开一个透明置顶窗口，跑 `@mediapipe/tasks-vision`（`delegate: "GPU"`）；手势结果经 IPC 交给原生侧车（Rust `enigo` 或 Python `SendInput`）注入键鼠；摄像头用 WebView 的 `getUserMedia`。

### 2.4 C 路线：硬件

Leap Motion Controller 2 规格（wiki 转引官方数据手册）[12][12]：典型 120 Hz，850 nm 红外，视野典型 140°×120°，追踪距离 10–110 cm。官方下载页给的最低配置：Windows 10 64 位、支持 AVX 的第 5 代 i3、2 GB 内存 [11][11]。精度数据来自 wiki 转引的 Sprague 等（Sensors，2025-09）评测，未核对原文：中心区手掌位置误差约 5 mm（原版约 8–10 mm），四角约 32 mm，比原版更差。

结论：先不买。M2 做完，如果点击精度或暗光表现不达标，再把它作为可选输入源接入：只换视觉层，手势引擎不变。

### 2.5 里程碑

| 里程碑  | 内容                                                                                                 | 预计    |
| ------- | ---------------------------------------------------------------------------------------------------- | ------- |
| M0 探针 | 装环境；跑通 Tasks API；测帧率与延迟；验证绝对移动、点击、`Win+Ctrl+←` 注入；确认双手能否同时入画 | 半天    |
| M1 光标 | POINT → 光标；激活区、1€ 滤波、光标环                                                              | 1–2 天 |
| M2 点击 | 捏合单击/拖拽/右键、双指滚轮、状态机与冷却                                                           | 1–2 天 |
| M3 系统 | 张掌挥动、双手缩放、Fitts 对比实验                                                                   | 2–3 天 |
| M4 扩展 | 径向菜单、自定义手势录制、设置界面、托盘                                                             | 2–3 天 |
| M5 收尾 | 打包、浸泡测试、调参                                                                                 | 2–3 天 |

### 2.6 已知风险

| 风险       | 说明                                                                                 | 缓解                                      |
| ---------- | ------------------------------------------------------------------------------------ | ----------------------------------------- |
| 摄像头延迟 | 端到端延迟的最大来源                                                                 | 640×480、固定曝光、保证光线              |
| CPU 推理   | Windows Python 无 GPU 代理                                                           | 降分辨率；必要时切 B 路线                 |
| 注入限制   | UIPI 权限；Win 组合键可能误弹开始菜单                                                | 见附录 B；M0 实测                         |
| 误触       | Midas Touch                                                                          | `3.8 + 浸泡测试                           |
| 疲劳       | 长时间举手                                                                           | 激活区放低；30 s 无手释放摄像头；限时使用 |
| 隐私       | 图像在本机处理、不上传，但官方声明会发送 API 性能与使用统计 [7][7]；摄像头指示灯常亮 | 评估是否可关；不用时暂停                  |
| 打包       | PyInstaller 体积大                                                                   | 后期再定                                  |

## 3. 手势—动作映射

### 3.1 设计原则

1. 离合优先。任何时刻都有一个“松开”姿势：握拳。
2. 手型即模式。模式由手型决定，不由位置决定；同一时刻只有一个模式。
3. 通道正交。光标看掌心位移，点击看指尖距离，系统手势看整掌速度。
4. 词表小。内置手势不超过 10 个；低频动作进径向菜单，不为每个动作发明手势。
5. 无跳跃。模式切换和捏合瞬间光标不瞬移；进入光标模式时滑行 120 ms。
6. 反馈先行。隔空没有触感，每个触发都要有视觉反馈和可选的声音提示。
7. 省力。激活区放画面中下部，手肘可以搭在桌面上。

### 3.2 基础手型

伸直判定（世界坐标）：

- 四指：`‖指尖 − 手腕‖ > 1.05 × ‖近端指间关节 − 手腕‖`。
- 拇指：拇指尖（4）到食指掌指关节（5）的距离大于拇指指间关节（3）到 5 的距离。

| 代号  | 手型    | 判定                                    | 作用               |
| ----- | ------- | --------------------------------------- | ------------------ |
| FIST  | 握拳    | 食指、中指、无名指、小指均弯曲          | 离合               |
| POINT | 指向    | 仅食指伸直，未捏合                      | 光标模式           |
| TWO   | 双指    | 食指、中指伸直                          | 滚轮模式           |
| OPEN  | 张掌    | 五指伸直                                | 系统手势           |
| PINCH | 捏合    | `p = ‖4 − 8‖ / ‖0 − 9‖ < θ_on` | 左键；双手时为缩放 |
| OK    | OK 手势 | 捏合，且中指、无名指、小指伸直          | 径向菜单           |

关键点编号：0 手腕，3 拇指指间关节，4 拇指尖，5 食指掌指关节，8 食指尖，9 中指掌指关节，12 中指尖，17 小指掌指关节。

### 3.3 映射表

**第 0 层：离合**

| 手势       | 触发条件       | 效果                                              |
| ---------- | -------------- | ------------------------------------------------- |
| 握拳       | 任一状态       | 冻结光标、屏蔽点击；若在拖拽先松开左键；回到 IDLE |
| 指向       | 保持 ≥ 150 ms | 进入光标模式                                      |
| 手离开画面 | ≥ 400 ms      | 回到 IDLE，光标留在原位                           |
| 无手       | ≥ 30 s        | 释放摄像头，指示灯熄灭                            |
| 全局热键   | `Ctrl+Alt+M` | 暂停/恢复                                         |

**第 1 层：光标（POINT 模式）**

| 操作 | 手势              | 判定                                                              | 注入     |
| ---- | ----------------- | ----------------------------------------------------------------- | -------- |
| 移动 | POINT 下移动手掌  | 锚点 = {0, 5, 9, 13, 17} 的质心；激活区 → 全屏绝对映射；1€ 滤波 | 绝对移动 |
| 单击 | 拇指+食指短捏     | `p < θ_on` 连续 2 帧 → 按下；`p > θ_off` → 松开           | 左键     |
| 双击 | 连续两次短捏      | 间隔 < 系统双击时间（默认 500 ms），位移 < 4 px                   | 左键 ×2 |
| 拖拽 | 捏合保持并移动    | 按下后光标冻结；累计位移 > 8 px 才跟随                            | 左键按住 |
| 右键 | 拇指+中指短捏     | `‖4 − 12‖ / ‖0 − 9‖ < θ_on`；前置：300 ms 内处于 POINT   | 右键     |
| 滚轮 | TWO 上下/左右移动 | 进入后光标冻结；Δy → 垂直滚轮，Δx → 水平滚轮                  | 滚轮     |

**第 2 层：系统调度（OPEN 模式）**

| 操作                  | 手势          | Windows 动作                      |
| --------------------- | ------------- | --------------------------------- |
| 上一个/下一个虚拟桌面 | 张掌左挥/右挥 | `Win+Ctrl+←` / `Win+Ctrl+→` |
| 任务视图              | 张掌上挥      | `Win+Tab`                       |
| 显示桌面              | 张掌下挥      | `Win+D`                         |

挥动判定：手在画面内稳定 ≥ 200 ms 后才开始计速；掌心速度 > 1.2 画面宽/秒（纵轴也按画面宽归一化），持续 ≥ 3 帧且位移 ≥ 15% 画面宽；速度回落到峰值一半时触发；触发后手还要留在画面 ≥ 150 ms，否则取消；冷却 700 ms。任一只手的张掌挥动都有效。

**第 3 层：连续量与菜单**

| 操作     | 手势                               | 判定                                                    | 动作                                                 |
| -------- | ---------------------------------- | ------------------------------------------------------- | ---------------------------------------------------- |
| 缩放     | 双手张开后同时捏合，拉开/合拢      | 双手 `p < θ_on`；两个捏合点间距变化 → `Ctrl+滚轮` | 放大/缩小                                            |
| 径向菜单 | 从握拳或张掌直接比 OK，保持 300 ms | 捏合 + 三指伸直                                         | 光标处弹出菜单；移动捏合点选扇区；松开执行；握拳取消 |

菜单默认项：任务视图、显示桌面、截图、上一个桌面、下一个桌面、静音、播放/暂停、打开终端，均可改绑。

缩放和菜单都只能从非光标状态进入。原因是：从 POINT 进入时，捏合会先触发一次点击。

**第 4 层：自定义手势**

| 手势           | 触发                                 | 动作               |
| -------------- | ------------------------------------ | ------------------ |
| 用户录制的手型 | 保持 ≥ 400 ms，kNN 距离低于拒识阈值 | 绑定的快捷键或脚本 |

### 3.4 状态机

```mermaid
stateDiagram-v2
    [*] --> IDLE
    IDLE --> CURSOR: POINT 保持 150 ms
    CURSOR --> IDLE: 握拳 / 手丢失 400 ms
    CURSOR --> DRAG: 捏合按下
    DRAG --> CURSOR: 捏合松开
    DRAG --> IDLE: 握拳，先松开左键
    CURSOR --> SCROLL: TWO 保持 120 ms
    SCROLL --> CURSOR: POINT 保持 120 ms
    SCROLL --> IDLE: 握拳 / 手丢失
    IDLE --> MENU: OK 保持 300 ms
    MENU --> IDLE: 松开执行 / 握拳取消
    IDLE --> ZOOM: 双手捏合
    ZOOM --> IDLE: 任一手松开
    IDLE --> SLEEP: 全局热键
    CURSOR --> SLEEP: 全局热键
    SLEEP --> IDLE: 全局热键
```

- 握拳在任何状态都回到 IDLE，并先安全收尾：松开按键、关闭菜单。
- 捏合只在“300 ms 内处于 POINT”时有效；握着杯子进入画面不会触发点击。
- 双手同时可见时以主手为准（默认右手，可配置）；非主手只在双手捏合时参与。
- OPEN、TWO、OK、ZOOM 下光标冻结。

### 3.5 初始参数

| 参数       | 初值                                    | 说明                 |
| ---------- | --------------------------------------- | -------------------- |
| 激活区     | 宽 50% × 高 45%，中心在画面 (0.5, 0.6) | 标定后覆盖           |
| θ_on      | 0.30                                    | 捏合按下             |
| θ_off     | 0.42                                    | 捏合松开，迟滞防抖   |
| 捏合确认   | 连续 2 帧                               |                      |
| POINT 进入 | 150 ms                                  |                      |
| 握拳退出   | 80 ms                                   |                      |
| 拖拽阈值   | 8 px                                    | 按屏幕缩放           |
| 滚轮增益   | 2400 / 画面高度                         | 10% 画面高度 ≈ 2 格 |
| 缩放增益   | 2400 / 画面宽                           |                      |
| 挥手阈值   | 1.2 画面宽/秒                           | 见 `3.3              |
| 挥手冷却   | 700 ms                                  |                      |
| 1€ 滤波   | `fcmin` 1.0 Hz，`beta` 0.05         | M1 调                |

所有阈值都是初值，M2 用标定数据覆盖。

### 3.6 光标映射：绝对 vs 相对

|      | 绝对映射（v1）                                                                | 相对映射                                 |
| ---- | ----------------------------------------------------------------------------- | ---------------------------------------- |
| 做法 | 激活区 → 全屏，手在哪光标在哪                                                | 进入时记录偏移，之后只累计位移           |
| 优点 | 直观，“指哪打哪”；不需要学离合                                              | 无瞬移；增益可调低，精度高；多显示器友好 |
| 缺点 | 增益固定（1920 px / 约 20 cm ≈ 1 px/0.1 mm），靠滤波压抖；进入模式时光标会跳 | 长距离移动要多次握拳复位；新手要适应     |

v1 用绝对映射 + 进入时 120 ms 滑行。映射器做成策略类，M3 测完 Fitts 再决定是否默认切相对。

标定流程：用户在手肘搭桌的舒适范围内移动手掌，取锚点位置的 2%–98% 分位作为激活区。

### 3.7 自定义手势

- 录入：托盘菜单或快捷键进入录制 → 倒数 3-2-1 → 保持手型约 1.5 s（约 45 帧）。
- 特征：21 个世界坐标点，平移到手腕为原点，除以手掌尺寸，按 0→9 方向对齐旋转，展平成 60 维向量。
- 识别：kNN（k=3–5），距离超过拒识阈值判为未知；5–8 帧多数投票；同一标签保持 ≥ 400 ms 才触发；冷却 1 s。
- 防冲突：录入时计算与内置手型原型的距离，太近则提示换手型。

### 3.8 误触分析

| 风险           | 场景                       | 对策                                                                |
| -------------- | -------------------------- | ------------------------------------------------------------------- |
| 误点击         | 握杯、挠头时拇指与食指靠近 | 捏合要求 300 ms 内处于 POINT；连续 2 帧确认                         |
| 误拖拽         | 单击时手轻微移动           | 按下后光标冻结，位移 > 8 px 才跟随                                  |
| 误触发系统手势 | 抬手入场、下放休息         | 稳定 200 ms 后才计速；挥动后手须留在画面                            |
| 挥手连发       | 一次挥动触发多次           | 速度回落时触发一次；冷却 700 ms                                     |
| 切屏时拖走图标 | 挥手与光标同时进行         | OPEN 不是光标模式，光标在 OPEN 下冻结                               |
| 菜单前误点     | 从 POINT 比 OK             | 菜单只从 IDLE 进入                                                  |
| 左右手混淆     | 双手交叉                   | 用 handedness 选主手；交叉时忽略非主手                              |
| 镜像方向错     | 手向右移，光标向左         | 送原始帧给模型，自己翻转 x；官方说明镜像输入会反转左右手标签 [6][6] |

### 3.9 反馈

- 光标环：跟随系统光标；`p` 越接近 θ_on 环越收拢，按下时变实心。
- 保持类手势（菜单 300 ms 等）显示进度弧。
- 角落 HUD：当前状态、识别到的手型、帧率与延迟，可关。
- 可选提示音：按下、松开各一声。
- IDLE 时光标环半透明。

### 3.10 备选手势（暂不进 v1）

| 手势                 | 动作                         | 暂缓原因                                                    |
| -------------------- | ---------------------------- | ----------------------------------------------------------- |
| OK 手势 + 手腕旋转   | 音量/亮度旋钮                | 与径向菜单共用入口，需菜单先选“旋钮”                      |
| 非主手捏合时主手移动 | 连续量（音量、亮度、时间轴） | 双手要同时入画，疲劳度高                                    |
| 握拳后快速张开       | 截图                         | 与“握拳 → 张开 → 挥动”易混                              |
| 食指敲击             | 单击                         | 与握拳离合的下压动作同形，需延迟到回弹才触发；M3 做对比实验 |
| 停留                 | 单击（无障碍）               | 慢（800 ms 级），作备选                                     |

先例：eViacam 用头部运动控制鼠标、以停留点击，作为无障碍工具长期可用 [14][14]。这说明摄像头指针在真实桌面下行得通，瓶颈在点击方式而不在移动。

## 4. 验证

| 项目       | 方法                                                                                  | 通过标准                              |
| ---------- | ------------------------------------------------------------------------------------- | ------------------------------------- |
| 帧率与延迟 | M0 记录每帧推理耗时；手机 240 fps 慢动作同时拍手和屏幕，数帧                          | 推理 p95 < 30 ms；端到端 p95 < 100 ms |
| 点击性能   | Fitts 测试：目标宽 16/32/64 px × 3 档距离，每格 20 次；对比捏合/敲击/停留、绝对/相对 | 16 px 目标错误率 < 10%                |
| 误触       | 60 分钟正常办公：打字、喝水、看手机、伸懒腰                                           | 0 次非预期点击或拖拽                  |
| 疲劳       | 连续使用 20 分钟自评                                                                  | 肩臂无明显酸痛                        |

## 5. 待拍板

1. 点击方式：捏合（默认）、食指敲击、停留。后两者做成可配置，M3 用 Fitts 测试决定默认值。
2. 光标映射：绝对（默认）或相对。多显示器建议相对。
3. 双手缩放和径向菜单是否进 v1。建议放 M3、M4，不放 M1、M2。
4. 叠加层做全息风格，还是只留光标环和 HUD。
5. 平台是否只做 Windows 11。
6. Python 用 3.12（推荐）还是 3.14。

## 6. 参考资料

1. Google Doc《手势操纵电脑》（本设计的输入）[1][1]
2. MediaPipe Hand Landmarker 官方文档 [2][2]
3. MediaPipe 手势识别模型定制指南（Model Maker 弃用声明）[3][3]
4. Issue #6204：0.10.31 起 `mp.solutions` 移除 [4][4]
5. Issue #4575：Windows Python 无 GPU 代理，2026-10-28 关闭 [5][5]
6. MediaPipe Releases（v1.2.2 关于左右手标签的说明；v1.4.0）[6][6]
7. PyPI mediapipe 1.4.0（依赖与隐私声明）[7][7]
8. 1€ Filter（Casiez、Roussel、Vogel，CHI 2012）[8][8]
9. Dube 等，Push, Tap, Dwell, and Pinch（ISS 2022）[9][9]
10. SendInput（Microsoft Learn）[10][10]
11. Ultraleap Leap Motion Controller 2 下载页（系统需求）[11][11]
12. VR & AR Wiki：Ultraleap Leap Motion Controller 2（规格与精度）[12][12]
13. Humanoids Daily：Cognex 完成收购 RealSense [13][13]
14. eViacam（开源摄像头鼠标）[14][14]
15. MediaPipe Gesture Recognizer 官方文档 [15][15]

[1]: https://docs.google.com/document/d/1PN_G-zjAZ96dphdS4yII9zWsRVyH8GJxnDWYuy6RtwU/edit?usp=sharing
[2]: https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker
[3]: https://developers.google.com/edge/mediapipe/solutions/customization/gesture_recognizer
[4]: https://github.com/google-ai-edge/mediapipe/issues/6204
[5]: https://github.com/google-ai-edge/mediapipe/issues/4575
[6]: https://github.com/google-ai-edge/mediapipe/releases
[7]: https://pypi.org/project/mediapipe/
[8]: https://gery.casiez.net/1euro/
[9]: https://www.yorku.ca/mack/iss2022.html
[10]: https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-sendinput
[11]: https://www.ultraleap.com/downloads/leap-motion-controller-2/
[12]: https://vrarwiki.com/wiki/Ultraleap_Leap_Motion_Controller_2
[13]: https://www.humanoidsdaily.com/news/cognex-completes-realsense-acquisition
[14]: https://github.com/cmauri/eviacam
[15]: https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer
## 附录 A：Tasks API 最小骨架

模型文件（已确认可下载）：`https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`

```python
import time

import cv2
import mediapipe as mp
import numpy as np

options = mp.tasks.vision.HandLandmarkerOptions(
    base_options=mp.tasks.BaseOptions(model_asset_path="models/hand_landmarker.task"),
    running_mode=mp.tasks.vision.RunningMode.VIDEO,
    num_hands=2,
)

cap = cv2.VideoCapture(0, cv2.CAP_DSHOW)
cap.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
cap.set(cv2.CAP_PROP_FPS, 30)

with mp.tasks.vision.HandLandmarker.create_from_options(options) as landmarker:
    while cap.isOpened():
        ok, bgr = cap.read()
        if not ok:
            break
        rgb = np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = landmarker.detect_for_video(image, int(time.perf_counter() * 1000))
        for landmarks, world, side in zip(
            result.hand_landmarks, result.hand_world_landmarks, result.handedness
        ):
            # landmarks：21 个归一化图像坐标；world：21 个米制 3D 点
            # side[0].category_name：被拍摄者的 "Left" / "Right"
            pass
```

未在本机运行（无摄像头），以官方 Python 文档 [2][2] 为准。

## 附录 B：Windows 动作与注入方式

| 动作           | 方式                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 鼠标移动       | `SendInput`，`MOUSEEVENTF_MOVE` + `MOUSEEVENTF_ABSOLUTE`，多显示器加 `MOUSEEVENTF_VIRTUALDESK`，坐标归一化到 0–65535 |
| 左键、右键     | `MOUSEEVENTF_LEFTDOWN/UP`、`RIGHTDOWN/UP`                                                                                 |
| 垂直、水平滚轮 | `MOUSEEVENTF_WHEEL`、`MOUSEEVENTF_HWHEEL`，增量按 120 的倍数                                                              |
| 缩放           | 按住 Ctrl + 滚轮                                                                                                              |
| 切换虚拟桌面   | `Win+Ctrl+←/→`                                                                                                            |
| 任务视图       | `Win+Tab`                                                                                                                   |
| 显示桌面       | `Win+D`                                                                                                                     |
| 截图           | `Win+Shift+S`                                                                                                               |
| 音量           | COM `IAudioEndpointVolume`（pycaw），或 `VK_VOLUME_UP/DOWN`                                                               |
| 亮度           | WMI `WmiMonitorBrightness`（仅笔记本内屏）                                                                                  |
| 媒体           | `VK_MEDIA_PLAY_PAUSE` 等                                                                                                    |

限制 [10][10]：`SendInput` 受 UIPI 约束，只能注入完整性级别相同或更低的窗口；被拦截时既不报错也不返回失败。管理员权限的窗口和 UAC 弹窗无法控制。含 Win 的组合键可能被系统当成单独按 Win 而弹出开始菜单，M0 要实测。
