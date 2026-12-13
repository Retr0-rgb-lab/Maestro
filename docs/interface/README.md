# Maestro 空间操作界面设计体系（Spatial Interface Architecture）

> **版本**：v1.0 设计基准 · 2026-12-12  
> **演进基线**：[../specs/01-tech-routes-and-gesture-map.md](../specs/01-tech-routes-and-gesture-map.md)  
> **对应手势规范**：[../handgesture/README.md](../handgesture/README.md)

---

## 1. 设计愿景：Stark Precision × Apple Spatial Clarity

Maestro 的目标不是在 Windows 上堆砌刺眼却难用的“科幻电影乱码特效”，也不是简单做一个只有几颗按钮的桌面悬浮窗，而是打造一种**真正为手势而生、兼顾钢铁侠全息工程感与 Apple 空间易读性的 3D 纵深操作界面**：

- **视觉灵感融合**：
  - **钢铁侠 / Stark Lab HUD（Jayse Hansen & Cantina Creative）**：同心圆遥测刻度、多平面视差纵深、能量感状态光环、极简战术取景框与惯性物理反馈。
  - **Apple 3D 纵深空间范式（Stage Manager + visionOS + Cover Flow）**：深色磨砂毛玻璃（Vibrancy）、温和内倾的线性透视双翼队列（"The Stage & The Wings"）、前浮悬浮控制条（Ornament）、凹面圆柱空间弧度与可中断弹簧动力学。
- **日用克制原则**：日常长时编码/阅读时可一键收敛至 **Focus Pass-Through 低噪专注模式**，绝不让炫酷特效遮挡或刺痛眼睛；需要调度多任务、调整系统参数或操控 3D 模块时，抬手即刻展开立体舞台。

---

## 2. 空间原型图预览索引（Nano Banana）

| 视图模式 | 原型图文件 | 核心展示内容 |
| :--- | :--- | :--- |
| **Stage & Wings 主工作台** | [01-stage-perspective-view.png](./assets/01-stage-perspective-view.png) | 正面中央舞台 + 左右 `±22°` 3D 线性透视翼侧卡片 + JARVIS 遥测环 + Ornament 悬浮条 |
| **JARVIS 径向菜单与旋钮** | [02-radial-hud-and-hand-feedback.png](./assets/02-radial-hud-and-hand-feedback.png) | 6 扇区 Kurtenbach 径向标记菜单 + 内圈手腕连续旋钮弧 + 指尖捏合收缩反馈环 |
| **Orbit 凹面 3D 全览** | [03-orbit-mission-overview.png](./assets/03-orbit-mission-overview.png) | 7 张半透明毛玻璃卡片沿凹面圆柱弧展开 + 景深层次 + 顶部工作区空间胶囊 |
| **Focus 低噪日常专注** | [04-focus-passthrough-mode.png](./assets/04-focus-passthrough-mode.png) | 82% 面积无遮挡生产力主窗 + 极细冰青战术角标 + 边缘收束光条 + 左/右下状态胶囊 |

---

## 3. 文档导航

| 文档 | 核心内容 | 适用读者 |
| :--- | :--- | :--- |
| [01-product-form-and-architecture.md](./01-product-form-and-architecture.md) | Windows 11 三种产品形态可行性裁决、混合空间外壳系统架构、WGC 实时捕获管线、键鼠混合回退、分阶段路线图 | 系统架构师、Rust/前端工程 |
| [02-visual-system-and-spatial-layout.md](./02-visual-system-and-spatial-layout.md) | 视觉 Token 体系、防电影 FUI 污染四铁律、Stage & Wings 3D 线性透视几何参数、4 大视图原型拆解、手势原生组件规范 | UI/UX、Three.js 渲染开发 |
| [03-ui-state-machine-and-interactions.md](./03-ui-state-machine-and-interactions.md) | 空间界面主状态机、与手势引擎的双向事件耦合、三阶段无触觉反馈闭环、WWDC18 弹簧与投射物理、端到端交互走查 | 交互设计、状态机开发 |
