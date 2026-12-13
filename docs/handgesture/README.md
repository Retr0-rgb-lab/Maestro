# Maestro 手势交互规范与表达体系（Hand Gesture System）

> **版本**：v1.0 设计基准 · 2026-12-12  
> **演进基线**：[../specs/01-tech-routes-and-gesture-map.md](../specs/01-tech-routes-and-gesture-map.md)（v0.1 传统桌面鼠标映射草案）  
> **对应界面规范**：[../interface/README.md](../interface/README.md)

---

## 1. 模块定位与范式跃迁

早期草案（[01-tech-routes-and-gesture-map.md](../specs/01-tech-routes-and-gesture-map.md)）的核心假设是“用摄像头手势模拟鼠标与快捷键去操作传统 Windows 桌面”。在深入调研 Apple visionOS、Meta Horizon OS、Ultraleap XR 规范以及单目 RGB MediaPipe 的物理特性后，Maestro 正式确立**范式跃迁原则**：

> **不要让凌空手势勉强去适配为鼠标设计的 16px 按钮，而要为手部的生物力学特性原生设计空间交互语法。**

本目录定义 Maestro 手势引擎的完整能力边界、人体工学约束、5 层空间动作映射词表、键鼠平滑兼容协议以及实时状态机。

---

## 2. 核心设计支柱

1. **单目可靠性优先（Monocular-First Honesty）**：基于 MediaPipe `HandLandmarker`（21 关键点 + `hand_world_landmarks`），明确将手部信号划分为 **Tier 1 稳健通道**、**Tier 2 受控门控通道** 与 **Tier 3 严禁使用通道**（彻底禁用单目极不稳定的绝对 Z 轴前戳与正对镜头指向）。
2. **手肘搭桌微动区（Elbow-Anchored Comfort）**：将有效交互区收缩到画幅中下部 65%×50% 的前臂枢轴舒适锥内，配合 CD-Gain 速度曲线消除“大猩猩手臂（Gorilla Arm）”疲劳。
3. **双手非对称运动链（Guiard Kinematic Chain）**：非主手（默认左手）设定空间语境、工作区与模式框架；主手（默认右手）负责磁性聚焦、抓取、旋钮微调与径向划选；同时提供完整的**单手降级策略**。
4. **防海森堡抖动与防误触（Anti-Heisenberg & Anti-Midas-Touch）**：捏合提交瞬间锁定磁性焦点与指针坐标、采用不对称迟滞阈值（$\theta_{\text{on}}=0.28, \theta_{\text{off}}=0.42$）与全局握拳离合，做到“喝水、托腮、打字 0 误触”。
5. **键鼠原生双栖（Seamless Fallback）**：任何空间手势意图均通过统一抽象总线 `GestureIntent` 派发，与鼠标射线、键盘热键保持 1:1 语义对齐。

---

## 3. 文档导航

| 文档 | 核心内容 | 适用读者 |
| :--- | :--- | :--- |
| [01-expressive-capability-and-constraints.md](./01-expressive-capability-and-constraints.md) | 问题重定义、单目 RGB MediaPipe 三级能力边界、人体工学 DoF 表达矩阵、Active Strike Box 与双手协同/单手降级 | 视觉算法、交互设计 |
| [02-gesture-action-mapping.md](./02-gesture-action-mapping.md) | 动作域↔手势原语匹配总表、5 层空间手势词表、键鼠 1:1 映射兼容表、防误触与冲突消歧矩阵 | 交互设计、前端/状态机开发 |
| [03-gesture-state-machine.md](./03-gesture-state-machine.md) | 端到端信号流水线（1€ 滤波/归一化）、完整手势状态机（12 状态）、转移守护条件、`GestureIntent` 事件契约 | 核心引擎与前端工程师 |

---

## 4. 与早期技术草案（v0.1）的演进对照

| 维度 | v0.1 草案（`01-tech-routes-and-gesture-map.md`） | v1.0 空间手势体系（本目录） | 演进原因 |
| :--- | :--- | :--- | :--- |
| **定位目标** | 替代鼠标完成 WIMP 点击/拖拽/滚轮 | 原生空间外壳交互（磁性聚焦、3D 卡片调度、凹面全览、旋钮、标记菜单） | 消除 16px 小目标与捏合瞬移（海森堡抖动） |
| **视觉引擎** | Python `HandLandmarker`（Windows 纯 CPU） | 主方案升级至 WebView2 `@mediapipe/tasks-vision`（WebGL2 GPU，~8–18 ms） | 触发 v0.1 §2.3 的 B 路线切换条件，释放 60 FPS 与 3D 动效空间 |
| **Z 轴交互** | 未定义深入空间动作 | 严禁单目 Z 轴前推按压，改用**双手捏合间距 $\Delta D$** 映射 Z 轴拉近与缩放 | 单目摄像头沿光轴深度存在严重尺度歧义与抖动 |
| **菜单与连续量** | `OK` 触发径向菜单；手腕旋钮暂缓 | 完整纳入 Kurtenbach 径向标记菜单（引导+盲划）与 `±45°` 手腕滚转连续旋钮 | 契合高频连续调控与无弹窗层级直达需求 |
| **传统桌面控制** | 唯一主模式 | 收敛为第 4 层 `LEGACY_POINTER` 兼容子模式 | 保留控制普通 Win32 软件的能力，但不作为主交互负担 |
