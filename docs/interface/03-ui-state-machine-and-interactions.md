# 03 · 空间界面主状态机、物理动效与端到端交互走查

> **所属模块**：[Maestro 空间界面设计体系](./README.md)  
> **手势事件输入契约**：[../handgesture/03-gesture-state-machine.md](../handgesture/03-gesture-state-machine.md)

---

## 1. 空间界面主状态机（UI Scene State Machine）

手势识别引擎（[03-gesture-state-machine.md](../handgesture/03-gesture-state-machine.md)）处理“人手在做什么”，而本状态机处理“3D 空间界面处于什么形态、如何调度 Windows 原生窗口以及怎样切换点击穿透”。

```mermaid
stateDiagram-v2
    [*] --> STAGE_SHELL

    STAGE_SHELL --> PASS_THROUGH_FOCUS: "向下轻拂 / Esc / 点击原生工作窗"
    PASS_THROUGH_FOCUS --> STAGE_SHELL: "WAKE_PALM (>= 350ms) / 边缘光条唤出 / 热键"

    PASS_THROUGH_FOCUS --> SLEEP_DORMANT: "无手 >= 30s 且键鼠空闲"
    STAGE_SHELL --> SLEEP_DORMANT: "无手 >= 30s (双翼淡出，释放摄像头)"
    SLEEP_DORMANT --> PASS_THROUGH_FOCUS: "物理键鼠唤醒"
    SLEEP_DORMANT --> STAGE_SHELL: "检测到手进入舒适区并 WAKE_PALM"

    STAGE_SHELL --> CARD_DRAG_STAGE: "GRAB_START (捏合抓取左/右翼卡片)"
    CARD_DRAG_STAGE --> STAGE_SHELL: "GRAB_RELEASE (投递入舞台 / 弹回原位 / 甩出关闭) 或 GRAB_CANCEL"

    STAGE_SHELL --> ORBIT_OVERVIEW: "ORBIT_TRIGGER (双手张掌外推 / Alt+O)"
    ORBIT_OVERVIEW --> STAGE_SHELL: "选中卡片入舞台 / 双手合拢 / 握拳"

    STAGE_SHELL --> RADIAL_COMMAND: "RADIAL_OPEN (非主手掌心朝上或 OK)"
    PASS_THROUGH_FOCUS --> RADIAL_COMMAND: "RADIAL_OPEN (非主手掌心朝上呼出快捷控制)"
    RADIAL_COMMAND --> WIDGET_DIAL: "进入带旋钮属性扇区 (如 MEDIA / ZOOM)"
    RADIAL_COMMAND --> STAGE_SHELL: "RADIAL_COMMIT / 握拳取消"
    WIDGET_DIAL --> STAGE_SHELL: "短捏确认 / 握拳退出"

    STAGE_SHELL --> LEGACY_POINTER_OVERLAY: "从径向菜单切入传统 Win32 指针模式"
    LEGACY_POINTER_OVERLAY --> STAGE_SHELL: "握拳离合或切回空间模式"
```

### 1.1 双状态机跨层耦合对照表

| 手势引擎事件（`GestureIntent`） | UI 状态机当前态 | UI 执行动作与 Win32 侧车行为 | 点击穿透（`setIgnoreCursorEvents`） |
| :--- | :--- | :--- | :--- |
| `AIM_MOVE(x, y)` | `STAGE_SHELL` | 驱动 3D `Raycaster`；命中翼侧卡片时触发 $+Z$ 浮起与 `#FFB020` 琥珀发光 | `false`（壳层接收控制） |
| `GRAB_START` / `GRAB_MOVE` | `CARD_DRAG_STAGE` | 卡片脱离翼侧队列，1:1 跟随手势移动，舞台中央显示虚线投递吸附框 | `false` |
| `GRAB_RELEASE(vx, vy)` | `CARD_DRAG_STAGE` | 落入舞台区 $\rightarrow$ 调 Rust `SetWindowPos` 激活目标真实 HWND 并切前景；甩出边缘 $\rightarrow$ 最小化/关闭窗口 | 激活原生窗口后平滑过渡至 `true`（进入 Focus） |
| `ORBIT_TRIGGER(true)` | `STAGE_SHELL` | 展开 7 卡凹面圆柱全览，WGC 刷新率提升至 30 FPS；`BALLISTIC_SWIPE` 带动弧线惯性滑动 | `false` |
| `RADIAL_OPEN` | `PASS_THROUGH_FOCUS` | 无需切回全屏双翼，直接在当前光标处局部弹出半透明径向菜单 | 仅菜单碰撞区域 `false`，其余穿透 |
| `DIAL_ROTATE(delta)` | `WIDGET_DIAL` | 实时旋转内圈刻度弧，通过系统音频/亮度 API 或媒体进度条生效 | `false` |
| `INPUT_SOURCE_CHANGED("mouse")` | 任意 | 隐藏手势准星环，切为鼠标射线；若在原生应用窗口内移动则切回 `PASS_THROUGH_FOCUS` | 依光标是否悬停 3D 控件动态节流切换 |

---

## 2. 三阶段无触觉反馈闭环（Tactile Substitution Loop）

隔空手势没有物理微动开关阻尼，UI 必须在**每一毫秒**告诉用户系统正在理解什么：

| 阶段 | 触发时机 | 视觉反馈（Stark × visionOS） | 空间微音效（可选，默认轻柔） |
| :--- | :--- | :--- | :--- |
| **1. Pre-Activation<br>悬停预热** | 准星进入控件 $1.2\times$ 磁性热区 | 卡片沿 $+Z$ 轴温和前移 $+0.20\text{ m}$、边线由冰青渐变为琥珀微光、准星出现温和吸附偏置 | 极轻低频空气感 Tick（$-28\text{ dB}$） |
| **2. Tentative<br>确认进行中** | 捏合开口度 $p$ 收缩进入确认区间，或按住维持类手势 | 准星中心绘制**收缩指环 + 进度圆弧**；拖动卡片时舞台中央出现透明虚影占位框（Ghost Preview），此时握拳可随时安全撤销 | 随闭合度轻微升调的晶体共鸣音 |
| **3. Post-Commit<br>提交回响** | `PINCH` 跨过提交阈值或卡片落入舞台槽位 | 控件瞬间执行 **Z 轴物理下压回弹**，边缘迸发一圈极细的青/琥珀色能量波纹（180 ms 消散） | 清脆机械锁定音（类似精致旋钮卡位声） |

---

## 3. 弹簧动力学、速度投射与橡皮筋物理规范

借鉴 Apple WWDC18 *Designing Fluid Interfaces*，Maestro 全界面严禁使用生硬的固定时长 `ease-in-out` 曲线，全部动效由**可中断二阶弹簧物理引擎**驱动（手势可随时在动画飞行途中“一把抓住”并改变方向）：

### 3.1 核心物理参数

| 运动类型 | 刚度（Stiffness / Response） | 阻尼比（Damping Ratio $\zeta$） | 物理手感定位 |
| :--- | :--- | :--- | :--- |
| **卡片磁性聚焦抬升** | 高刚度（$\omega_n \approx 18$） | 临界阻尼（$\zeta = 0.92$） | 干脆利落、无多余晃动 |
| **拖拽卡片投递入舞台** | 中高刚度（$\omega_n \approx 14$） | 轻微欠阻尼（$\zeta = 0.85$） | 带有一丝沉稳质量感与微弹锁定 |
| **Orbit 凹面弧惯性滚动** | 低摩擦衰减（摩擦系数 $\mu = 0.94/\text{frame}$） | 速度投射捕获 | 轻甩多张顺滑滑过并精准落位正中 |
| **径向菜单弹出/收起** | 极高刚度（$\omega_n \approx 24$） | 临界阻尼（$\zeta = 0.95$） | 几乎零延迟跟手出现，不阻挡熟手盲划 |

### 3.2 速度投射与越界橡皮筋公式

- **弹道落点投射（Velocity Projection）**：松开拖拽或完成挥动瞬间，预测自然滑行终点并就近吸附至最近的卡片槽位或边缘边界：
  $$x_{\text{projected}} = x_{\text{release}} + \frac{v_{\text{release}} \cdot d}{1 - d} \quad (d = 0.92\text{ 为毫秒归一化衰减系数})$$
- **越界橡皮筋（Rubber-Banding）**：当用户将卡片或 Orbit 弧线拉出合法边界 $\Delta x_{\text{over}}$ 时，施加非线性递减阻尼（$k = 0.55$），防止硬碰撞带来的“撞墙生硬感”：
  $$\Delta x_{\text{display}} = \left(1 - \frac{1}{\frac{\Delta x_{\text{over}} \cdot k}{D} + 1}\right) \cdot D$$

---

## 4. 四大核心交互端到端走查

### 场景 A：唤醒空间舞台并将左侧应用卡拖入中央工作区
1. 用户双手刚从键盘移开，处于 `PASS_THROUGH_FOCUS` 模式；单手 `OPEN` 张掌保持 `350 ms`（或向斜上方轻轻一挥）。
2. 左右两翼沿线性透视滑入视野（`STAGE_SHELL`），右翼 JARVIS 遥测环微光亮起。
3. 用户抬起食指（`POINT`），右手腕在桌面舒适区内小幅向左微摆，磁性准星温和吸附至左翼第 2 张 `Browser` 卡片；该卡片前浮 $+0.20\text{ m}$，边框点亮琥珀金。
4. 拇指与食指短捏（触发指针防抖锁定），向中央拖拽超过 `10 px` 进入 `CARD_DRAG_STAGE`；中央舞台浮现虚影投递框。
5. 松开捏合，卡片以可中断弹簧缩放旋正至 $0^\circ$；Rust 侧车立即调用 `SetWindowPos` 将真实浏览器窗口对齐舞台区域并置前，同时界面可自动或按需收敛至低噪工作态。

### 场景 B：双手外推展开 Orbit 全览并切换工作区
1. 用户需要跨多个任务找窗口，双手自然张开在体前向两侧轻轻一推（`ORBIT_TRIGGER`）。
2. 7 张实时应用与数据卡片沿凹面圆柱弧线流畅散开，地面浮现极淡的同心轨道刻度。
3. 主手 `OPEN` 向左弹道挥动一次，速度投射驱动整条弧线带惯性滑过 3 张卡片，最终将目标 `Code Lab` 卡片精准卡位在弧线最中央；捏合确认即刻进入该工作区。

### 场景 C：呼出 JARVIS 径向菜单并用“手腕旋钮”调节音量
1. **新手路径**：非主手（左手）掌心朝上轻捏（或主手比 `OK` 保持 `260 ms`），光标旁展开 6 扇区毛玻璃径向环；用户移动准星指向 `MEDIA` 扇区（琥珀金高光），内圈瞬间展开圆弧刻度条（当前 `68%`）。
2. **手腕连续旋钮**：无需继续举着左手，右手进入 `WIDGET_DIAL`，前臂自然顺时针轻转 $30^\circ$，音量顺滑提升至 `82%`；短捏或握拳瞬间锁定数值并收起菜单。
3. **熟手盲划路径**：熟练用户比出入口手势后，不等待 260 ms 视觉展开，直接朝右上方向一划即松手，直接静音或切换上一首，实现零等待肌肉记忆操作。

### 场景 D：键鼠无缝接管与恢复手势
1. 用户需要将一段复杂代码粘贴并连续编辑，右手直接握住物理鼠标移动。
2. 界面在 `< 5 ms` 内收到 `INPUT_SOURCE_CHANGED("mouse")`：手势准星悄然消隐，鼠标直接接管 3D 射线或在点击原生编辑器后自动进入 `PASS_THROUGH_FOCUS`（底层壳层释放穿透，`HAND READY` 胶囊静默挂在角落）。
3. 编辑结束后手移开键盘、张掌正对镜头轻停，Maestro 即刻平滑重归手势掌控。
