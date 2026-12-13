# 03 · 手势识别引擎状态机与信号流水线

> **所属模块**：[Maestro 手势交互规范](./README.md)  
> **前置映射**：[02-gesture-action-mapping.md](./02-gesture-action-mapping.md)  
> **UI 耦合文档**：[../interface/03-ui-state-machine-and-interactions.md](../interface/03-ui-state-machine-and-interactions.md)

---

## 1. 端到端信号处理流水线

在升级为 `WebView2` + `@mediapipe/tasks-vision`（WebGL2 GPU 代理）架构后，单帧端到端处理预算控制在 **$35\text{–}65\text{ ms}$（$p95 < 80\text{ ms}$）**，支撑 60 FPS 丝滑空间物理反馈：

```mermaid
flowchart LR
    A["Webcam 采集 (640x480, 30/60fps)"] --> B["MediaPipe HandLandmarker (WebGL2 GPU, VIDEO)"]
    B --> C["镜像 X 翻转与掌尺归一化 (0->9 距离)"]
    C --> D["1€ 自适应低通滤波 (fcmin + beta)"]
    D --> E["几何特征提取 (伸直率 / p / 法向 / 速度 / 滚转角)"]
    E --> F["防抖与意图消歧引擎 (State Machine)"]
    F --> G["GestureIntent 事件总线 -> 3D 空间界面 / Rust 侧车"]
```

### 各阶段关键参数

1. **坐标对齐与归一化**：
   - 将原始非镜像帧送入 `HandLandmarker` 以保证 `handedness` 左右手判定准确，随后对输出坐标执行 $x' = 1 - x$ 完成屏幕镜像映射。
   - 掌尺基准 $S = \lVert \mathbf{L}_0 - \mathbf{L}_9 \rVert$（手腕到中指掌指关节距离），所有指尖捏合距离均除以 $S$ 实现远近尺度无关。
2. **1€ Filter（Casiez et al., CHI 2012）**：
   - 低速（瞄准/悬停）：截止频率收敛至 $f_{c,\min} = 1.0\text{ Hz}$，压制关键点回归抖动。
   - 高速（弹道挥动/拖拽）：随速度增大由 $\beta = 0.05$ 动态放宽带宽，避免肉眼可见拖尾。
3. **几何特征向量**：
   - 四指伸直判定：$\lVert \mathbf{L}_{\text{tip}} - \mathbf{L}_0 \rVert > 1.05 \times \lVert \mathbf{L}_{\text{PIP}} - \mathbf{L}_0 \rVert$（基于 `hand_world_landmarks`）。
   - 掌面法向：$\mathbf{n} = \text{normalize}((\mathbf{L}_5 - \mathbf{L}_0) \times (\mathbf{L}_{17} - \mathbf{L}_0))$，右手/左手符号翻转以统一朝向语义。
   - 手腕滚转角：$\phi = \text{atan2}(L_{17,y} - L_{5,y},\ L_{17,x} - L_{5,x})$ 相对进入旋钮时刻 $\phi_0$ 的差值 $\Delta \phi \in [-45^\circ, +45^\circ]$。

---

## 2. 手势引擎完整状态机

状态机负责把连续嘈杂的几何特征收敛为**严格互斥、可随时安全中断**的交互状态：

```mermaid
stateDiagram-v2
    [*] --> DORMANT
    DORMANT --> IDLE_WATCH: "检测到手进入舒适区 >= 200ms"
    IDLE_WATCH --> DORMANT: "无手 >= 30s (释放摄像头)"

    IDLE_WATCH --> MAGNETIC_AIM: "主手 POINT 保持 >= 120ms"
    MAGNETIC_AIM --> IDLE_WATCH: "握拳 >= 80ms / 手丢失 >= 400ms"

    MAGNETIC_AIM --> PINCH_PENDING: "p < 0.28 连续 2 帧 (冻结指针防抖)"
    PINCH_PENDING --> MAGNETIC_AIM: "p > 0.42 且位移 <= 10px (触发单击/激活)"
    PINCH_PENDING --> GRAB_DRAG: "位移 > 10px (进入 3D 卡片抓取)"
    GRAB_DRAG --> FLICK_COAST: "快速甩动后松开 p > 0.42 (速度 > 阈值)"
    GRAB_DRAG --> MAGNETIC_AIM: "低速松开 p > 0.42 (就地放置)"
    FLICK_COAST --> MAGNETIC_AIM: "动量投射完成"
    GRAB_DRAG --> IDLE_WATCH: "握拳 >= 80ms (取消拖拽并弹回原位)"

    MAGNETIC_AIM --> SCROLL_GLIDE: "TWO 保持 >= 120ms"
    SCROLL_GLIDE --> MAGNETIC_AIM: "POINT 保持 >= 120ms (保留余速滑行)"
    SCROLL_GLIDE --> IDLE_WATCH: "握拳 / 手丢失"

    IDLE_WATCH --> RADIAL_MENU: "OK >= 260ms 或 非主手 PALM_UP 轻捏"
    MAGNETIC_AIM --> RADIAL_MENU: "非主手 PALM_UP 轻捏"
    RADIAL_MENU --> ROTARY_DIAL: "选中连续参数扇区 (如 MEDIA/ZOOM)"
    RADIAL_MENU --> IDLE_WATCH: "松开提交扇区动作 / 握拳取消"
    ROTARY_DIAL --> IDLE_WATCH: "短捏确认 / 握拳退出"

    IDLE_WATCH --> BIMANUAL_TRANSFORM: "双手同时 PINCH 或 双手 OPEN 外推"
    BIMANUAL_TRANSFORM --> IDLE_WATCH: "任一手松开 / 握拳 / 重叠保护"

    IDLE_WATCH --> LEGACY_POINTER: "从径向菜单或热键切入传统桥接"
    LEGACY_POINTER --> IDLE_WATCH: "切换回空间模式 / 握拳离合"

    IDLE_WATCH --> MOUSE_YIELD: "物理鼠标移动 / 键盘输入"
    MAGNETIC_AIM --> MOUSE_YIELD: "物理鼠标移动 / 键盘输入"
    MOUSE_YIELD --> IDLE_WATCH: "热键或张掌唤醒 >= 350ms"
```

---

## 3. 状态转移守护条件与异常恢复表

| 当前状态 | 目标状态 | 触发守护条件（Guards） | 防抖 / 迟滞参数 | 边界异常与安全兜底 |
| :--- | :--- | :--- | :--- | :--- |
| `IDLE_WATCH` | `MAGNETIC_AIM` | 主手单食指伸直，腕节点在 Active Strike Box 内 | 持续 $\ge 120\text{ ms}$ | 入场瞬间若在边缘 `< 8%` 区域则暂缓激活并显示边界环 |
| `MAGNETIC_AIM` | `PINCH_PENDING` | 归一化捏合比 $p < \theta_{\text{on}}$ | $\theta_{\text{on}} = 0.28$，连续 2 帧 | **立即冻结当前准星与磁性焦点**，消除屈指带来的偏移 |
| `PINCH_PENDING` | `GRAB_DRAG` | 捏合维持且掌心累计位移 $> \Delta_{\text{drag}}$ | $\Delta_{\text{drag}} = 10\text{ px}$（按 DPI 缩放） | 防止微颤单击误变成拖拽 |
| `GRAB_DRAG` | `IDLE_WATCH` | 检测到 `FIST` 握拳或手丢失 $> 400\text{ ms}$ | `FIST` 保持 $\ge 80\text{ ms}$ | **回滚语义**：强制撤销本次抓取，卡片按弹簧动画安全归位 |
| `IDLE_WATCH` | `RADIAL_MENU` | 从 `IDLE_WATCH` / `FIST` 直接转 `OK`，或非主手 `PALM_UP` 轻捏 | `OK` 保持 $\ge 260\text{ ms}$ | 若刚从 `MAGNETIC_AIM` 退出不到 `200 ms`，屏蔽 `OK` 防连带误点 |
| `RADIAL_MENU` | `ROTARY_DIAL` | 划选或停留在带旋钮属性的扇区 | 扇区驻留 $\ge 180\text{ ms}$ | 记录初始滚转角 $\phi_0$，后续增量限幅在 $\pm 45^\circ$ |
| 任意 | `BIMANUAL_TRANSFORM` | 画面可见双手（不交叠），同时捏合或同时张掌外推 | 两侧手腕水平间距 $> 0.15$ 画面宽 | 若双手靠近至交叠阈值，立即锁定变换并保持当前状态，防交换跳点 |
| 任意活跃态 | `MOUSE_YIELD` | 系统监听到物理 `pointermove`（位移 $> 4\text{ px}$）或键盘按键 | 立即让渡（$< 5\text{ ms}$） | 保持摄像头后台低频哨兵或暂停，随时支持零成本回归 |

---

## 4. 向空间界面层广播的语义事件契约（Intent Bus Schema）

手势引擎不直接操作 DOM 或 Win32，而是以最高 60 Hz 向界面状态机广播强类型语义帧与离散意图：

```typescript
export type GestureEngineState =
  | "DORMANT"
  | "IDLE_WATCH"
  | "MAGNETIC_AIM"
  | "PINCH_PENDING"
  | "GRAB_DRAG"
  | "FLICK_COAST"
  | "SCROLL_GLIDE"
  | "RADIAL_MENU"
  | "ROTARY_DIAL"
  | "BIMANUAL_TRANSFORM"
  | "LEGACY_POINTER"
  | "MOUSE_YIELD";

export interface HandTelemetryFrame {
  timestampMs: number;
  engineState: GestureEngineState;
  activeHand: "Left" | "Right" | null;
  bimanualActive: boolean;
  /** 归一化舒适区坐标 [0..1]，已做镜像翻转与 1€ 滤波 */
  cursorNorm: { x: number; y: number } | null;
  /** 掌尺归一化捏合开口度 (0=闭合, 1=张开) */
  pinchRatio: number;
  /** 进入确认阈值进度 [0..1]，用于绘制收缩指环动画 */
  commitProgress: number;
  /** 手部接近摄像头边界警告 */
  edgeWarning: boolean;
}

export type GestureIntent =
  | { type: "AIM_MOVE"; x: number; y: number }
  | { type: "TARGET_COMMIT"; x: number; y: number }
  | { type: "GRAB_START"; x: number; y: number }
  | { type: "GRAB_MOVE"; dx: number; dy: number }
  | { type: "GRAB_RELEASE"; velocityX: number; velocityY: number }
  | { type: "GRAB_CANCEL" }
  | { type: "BALLISTIC_SWIPE"; direction: "left" | "right" | "up" | "down"; velocity: number }
  | { type: "SCROLL_DELTA"; dx: number; dy: number; isMomentum: boolean }
  | { type: "RADIAL_OPEN"; anchorX: number; anchorY: number; blindMode: boolean }
  | { type: "RADIAL_VECTOR"; angleRad: number; magnitude: number }
  | { type: "RADIAL_COMMIT"; sectorIndex: number }
  | { type: "DIAL_ROTATE"; deltaDegrees: number }
  | { type: "BIMANUAL_SCALE"; scaleRatio: number }
  | { type: "BIMANUAL_ROTATE"; deltaAngleRad: number }
  | { type: "ORBIT_TRIGGER"; expand: boolean }
  | { type: "SHELL_TOGGLE_FOCUS" }
  | { type: "INPUT_SOURCE_CHANGED"; source: "hand" | "mouse" | "keyboard" };
```
