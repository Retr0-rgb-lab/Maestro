# 01 · 产品形态选型与 Windows 空间系统架构

> **所属模块**：[Maestro 空间界面设计体系](./README.md)  
> **技术演进基线**：[../specs/01-tech-routes-and-gesture-map.md](../specs/01-tech-routes-and-gesture-map.md)

---

## 1. 产品形态深度权衡：我们到底造一个什么“东西”？

在 Windows 11 上构建一个“不依赖键鼠、像钢铁侠那样用 3D 纵深调度任务”的界面，有三条工程路线。经过对 Windows DWM 机制与 Linux 空间合成器（SimulaVR / Stardust XR）的对比调研，各形态可行性如下：

| 形态方案 | 核心理念 | Windows 11 可行性 | 关键优势 | 致命瓶颈 / 阻塞点 | 裁决 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **形态 A<br>独立空间工作站 App** | 全屏封闭 3D 画布，所有应用/笔记/终端均内置实现 | 高 | 坐标系完全统一，零 Win32 焦点/UIPI 冲突，60–120 FPS 极致丝滑 | 无法运行用户日常真实使用的 VS Code、Photoshop、Office、桌面浏览器；第三方网站受 `X-Frame-Options` 拦截 | **仅作为内层模块**，不做封闭孤岛 |
| **形态 B<br>混合空间外壳 + 原生窗口编排** | 透明/全屏 GPU 3D HUD 壳层 + 通过 WGC 捕获真实窗口为 3D 透视卡片调度；点选后呼出真实应用并进入点击穿透专注态 | **高（工程甜点）** | 兼容**全部**真实 Windows 软件；真正发挥手势在宏观调度、3D 切换与空间小组件上的优势；打字/精细操作零损耗回落原生窗口 | 需妥善处理 `setIgnoreCursorEvents` 穿透防抖、`SetForegroundWindow` 焦点策略与最小化窗口快照 | **★ 最终拍板主形态** |
| **形态 C<br>真 3D 桌面合成器（替换 OS Shell）** | 像 Linux Wayland 空间合成器（SimulaVR / Stardust XR）一样把任意倾斜/弯曲的真实 Windows 应用贴图直接作为 3D 交互面转发键鼠 | **结构性受阻** | 理论上最科幻（直接在斜着的 3D 平面上实时打字修图） | 1. Windows 无法替换 `dwm.exe`（强耦合 `explorer.exe`/WDDM/Winlogon）<br>2. `SendInput` 无法定向后台或倾斜窗口<br>3. UIPI 拦截管理员窗口<br>4. WGC 无法捕获最小化窗口<br>5. 游戏/反作弊忽略模拟输入 | **明确否决**（避免陷入不可解的 OS 深坑） |

### 最终产品定位：渐进式双层混合空间外壳（Dual-Layer Hybrid Spatial Shell）

Maestro 由两个互补层组成：
1. **外层（Spatial Shell & Window Orchestrator）**：全屏置顶 3D 空间壳层，把 Windows 上正在运行的真实应用（Browser、IDE、Terminal、Docs 等）实时捕获为 3D 线性透视卡片，提供 Stage & Wings 调度、Orbit 凹面全览与工作区编组；当你选定某个应用进入工作时，自动通过 Win32 API 将真实窗口置于舞台中央并切为 **Focus Pass-Through** 低噪模式。
2. **内层（Gesture-Native Spatial Modules）**：内置在右翼与径向HUD中的第一方原生空间模块（JARVIS 系统遥测环、AI 助理控制台、媒体旋钮、空间便签、3D 模型检视器），100% 为凌空手势原生打造。

---

## 2. Windows 系统工程架构（承接 Route B 技术演进）

在 [01-tech-routes-and-gesture-map.md §2.3](../specs/01-tech-routes-and-gesture-map.md) 中已明确约定：*当需要复杂 3D 动效叠加层或克服 Windows Python 版 MediaPipe 无 GPU 代理限制时，切换至 Web 壳 + 原生侧车（Route B）*。本设计正式采用 **Tauri v2（Rust + WebView2）+ React Three Fiber / Three.js + WebGL2 GPU MediaPipe** 作为主技术栈：

```mermaid
flowchart TD
    subgraph Frontend["WebView2 渲染与视觉进程 (React + Three.js / R3F)"]
        CAM["getUserMedia (640x480, 30/60fps)"] --> MP["@mediapipe/tasks-vision (WebGL2 GPU ~8-18ms)"]
        MP --> HE["手势状态机 & 1€ 滤波 (60Hz)"]
        HE --> BUS["统一输入总线 InputCursor (Hand / Mouse / Keyboard)"]
        BUS --> UISTATE["空间界面状态机 (Stage / Orbit / Radial / Focus)"]
        UISTATE --> R3F["Three.js 3D 透视渲染层 + 毛玻璃/粒子后处理"]
        SHMEM["SharedBuffer 接收缩略图纹理"] --> R3F
    end

    subgraph Backend["Rust Tauri v2 原生侧车 (windows-rs)"]
        WGC["windows-capture (WGC ID3D11Texture2D)"] --> D3D["D3D11 GPU 下采样 (480x270, 15-30fps)"]
        D3D --> POST["CoreWebView2.PostSharedBufferToScript"]
        WIN["Win32 编排 (SetWindowPos / IVirtualDesktopManager)"]
        ENIGO["enigo / SendInput (传统兼容子模式与全局热键)"]
        HIT["Click-Through 仲裁 (setIgnoreCursorEvents 防抖)"]
    end

    POST --> SHMEM
    UISTATE -- "Tauri Commands (调度/激活窗口)" --> WIN
    UISTATE -- "Hover 状态变化 (50-100ms 节流)" --> HIT
    HE -- "LEGACY_POINTER 模式" --> ENIGO
```

### 2.1 技术选型对比与关键结论

| 模块 | 选型 | 理由与实测约束 |
| :--- | :--- | :--- |
| **桌面外壳** | **Tauri v2（Rust + WebView2）** | 安装包轻、内存占用远低于 Electron；Rust 原生绑定 `windows-rs` 调 WGC 与 Win32 API 极稳。 |
| **手势推理** | **`@mediapipe/tasks-vision`（`delegate: "GPU"`）** | 在 WebView2 内通过 **WebGL2** 跑 GPU 推理（~8–18 ms），绕开 Windows Python 版 MediaPipe 纯 CPU 瓶颈。初始化需校验未静默回退至 XNNPACK CPU（注入 `--enable-gpu-rasterization --enable-zero-copy`）。 |
| **3D 渲染** | **Three.js + React Three Fiber + Drei** | 原生支持透视摄像机、毛玻璃/泛光后处理、弹簧物理动画及统一 `Raycaster`；少量 DOM 控件用 Drei `<Html>` 锚定。 |
| **实时窗口捕获** | **`Windows.Graphics.Capture`（WGC）** | 见下节对比表：唯一能稳定截取现代 GPU/DirectComposition 窗口并输出 D3D11 纹理的官方接口。 |
| **跨进程纹理传输** | **Rust D3D11 GPU 下采样 + `CoreWebView2SharedBuffer`** | 避开 Tauri JSON `invoke` 序列化像素的 30–100 ms 卡顿；每张翼侧卡片在 GPU 下采样至 `480×270` 并限制在 `15–30 FPS`，带宽可控在极低水平。 |

### 2.2 Windows 实时窗口捕获 API 选型对比

| API | 输出形式 | 3D WebGL 贴图可用性 | 最小化窗口表现 | 关键限制 |
| :--- | :--- | :--- | :--- | :--- |
| `DwmRegisterThumbnail` | DWM 合成 **2D 矩形** | **不可用**（无法取纹理进 Three.js） | 空白 / 停更 | 目标必须是顶层 HWND |
| **`Windows.Graphics.Capture` (WGC)** | **`ID3D11Texture2D`** | **★ 最佳（经共享缓冲区/下采样入 WebGL）** | 可枚举但**不产帧** | Win11 需调用 `IsBorderRequired = false` 去黄框 |
| `DXGI Desktop Duplication` | 整屏纹理 | 仅适合整屏镜像，难以按单窗口拆 3D 卡片 | 不适用 | 双显卡（iGPU+dGPU）笔记本易报错 |
| `PrintWindow` (GDI) | CPU `HBITMAP` | 极慢，静态截图 | 部分老软件可用 | Chromium/WPF/WinUI 窗口常返回**黑屏** |

---

## 3. 键鼠混合回退架构（Hybrid Input Parity）

虽然 Maestro 主打“脱离键鼠的原生手势操作”，但工程上必须保障键鼠随时无缝介入、零摩擦共存：

1. **统一抽象层 `InputCursor`**：
   ```typescript
   interface InputCursor {
     x: number; // 归一化坐标 [0..1]
     y: number;
     source: "hand" | "mouse" | "keyboard";
     active: boolean;
   }
   ```
   Three.js `Raycaster` 与空间磁性吸附逻辑只消费 `InputCursor`，完全不关心坐标来自手势还是鼠标。
2. **瞬间鼠标接管（Instant Mouse Override）**：
   - 监听到任意物理 `pointermove`（位移 $> 4\text{ px}$）或 `mousedown`，立即将 `source` 切为 `"mouse"`，隐藏 3D 手势准星并平滑切为鼠标射线；
   - 当用户再次抬手保持唤醒姿态（$\ge 350\text{ ms}$）或按下热键时，平滑重归 `"hand"`。
3. **透明叠加层点击穿透防抖（Click-Through Arbitration）**：
   - **严禁每帧 `mousemove` 都调用 `setIgnoreCursorEvents`**（频繁触发 `SetWindowLongPtr` 会引发 DWM 合成树重建卡顿）。
   - 采用 **50–100 ms 节流 + 状态变更触发**：处于 `PASS_THROUGH_FOCUS` 模式时，仅在指针或手势准星落入边缘唤醒条 / HUD 胶囊碰撞体时才切为 `setIgnoreCursorEvents(false)`，其余区域完全穿透给底层真实 Windows 应用。
4. **DOM 与 3D 射线事件隔离**：
   - 非激活状态下的覆盖层标记 `pointer-events: none`；可交互的 Drei `<Html>` 面板调用 `e.stopPropagation()` 防止误触发底层 3D 视角拖拽。

---

## 4. 分阶段工程路线图与已知风险规避

### 4.1 渐进实施里程碑

| 阶段 | 核心交付 | 验证指标 |
| :--- | :--- | :--- |
| **Phase 0：混合外壳与 GPU 视觉探针** | Tauri v2 透明置顶壳 + WebView2 WebGL2 GPU MediaPipe 跑通 + `setIgnoreCursorEvents` 节流穿透验证 | 推理 $p95 < 20\text{ ms}$，CPU 占用 $< 15\%$ |
| **Phase 1：Stage & Wings 空间工作台** | 3D 线性透视布局 + WGC 后台窗口 GPU 下采样共享纹理 + `POINT` 磁性聚焦与捏合拽卡入舞台 | 4 张实时预览卡片稳定 $\ge 30\text{ FPS}$ |
| **Phase 2：JARVIS HUD 与全览交互** | 6 扇区 Kurtenbach 径向菜单 + `±45°` 手腕连续旋钮 + 双手外推 Orbit 凹面全览 + 弹簧动量物理 | 盲划菜单与旋钮连续调参零卡顿 |
| **Phase 3：日常专注与传统桥接** | Focus Pass-Through 低噪模式 + 键鼠双栖接管 + 第一方空间组件（AI/遥测/3D 检视）+ `LEGACY_POINTER` 兼容层 | 60 分钟日常办公 0 误触，8 小时低疲劳 |

### 4.2 Windows 底层已知坑位与工程对策

1. **WGC 无法捕获最小化窗口**：当窗口最小化时，保留该窗口最后一次活跃期的 GPU 缩略图快照并叠加“已最小化”半透明角标；点选入舞台时再通过 Win32 `SW_RESTORE` 恢复并重新挂接捕获流。
2. **`SetForegroundWindow` 抢焦点被系统闪烁拦截**：参照成熟 Windows 平铺窗口管理器（如 Komorebi / GlazeWM）的合规策略，在切卡提交瞬间由拥有前台权限的壳层执行安全焦点交接。
3. **幽灵 / 辅助窗口过滤**：Electron 与 WinUI 3 应用常存在隐藏宿主窗口，枚举时必须通过 `DwmGetWindowAttribute(..., DWMWA_CLOAKED, ...)` 过滤被隐藏/悬置的幽灵 HWND，仅保留有任务栏可见矩形的真实应用窗口。
4. **黄色捕获边框消除**：Win11 上配置 `GraphicsCaptureSession.IsBorderRequired = false`，并在打包清单声明无边框捕获权限。
