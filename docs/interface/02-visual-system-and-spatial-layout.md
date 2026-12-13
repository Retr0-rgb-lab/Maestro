# 02 · 视觉设计语言、3D 线性透视布局与空间原型

> **所属模块**：[Maestro 空间界面设计体系](./README.md)  
> **上游交互约束**：[../handgesture/01-expressive-capability-and-constraints.md](../handgesture/01-expressive-capability-and-constraints.md)

---

## 1. 视觉设计语言：Stark Precision × visionOS Clarity

电影里的钢铁侠 HUD（Jayse Hansen、Cantina Creative、John LePore）极具震撼力，但若原封不动搬到真实电脑上，高饱和霓虹线条与满屏滚动的装饰字符会在 10 分钟内造成严重视觉疲劳。Maestro 确立**四条反电影 FUI 视觉铁律**：

1. **所有线条必须承载真实语义**：取消纯装饰性的随机十六进制码和无意义旋转圆环；每个圆弧都对应真实的系统负载、手势捏合进度或旋钮数值。
2. **严格的三级语义色阶（遵循 Jayse Hansen 色彩法则）**：仅用冰青色构建静态骨架，仅用琥珀金表达当前唯一焦点，仅用猩红色保留给破坏性操作与警告。
3. **毛玻璃与 Vibrancy 可读性优先**：借鉴 Apple visionOS 材质规范，所有承载文字与窗口缩略图的卡片必须使用深黑曜石磨砂玻璃衬底，绝不让透明文字直接叠在杂乱背景上。
4. **待机静默呼吸 vs. 激活瞬时提亮**：未聚焦区域保持低不透明度与细微呼吸光；当手势进入磁性聚焦或打开径向菜单时，目标才沿 $+Z$ 轴浮起并点亮高光描边。

### 1.1 色彩与材质 Token 系统

| Token 名称 | 色值 / 材质定义 | 语义用途 |
| :--- | :--- | :--- |
| `--bg-obsidian-void` | `#05080F` $\rightarrow$ `#0A101D` | 空间工作台深空底色与透视网格背景 |
| `--glass-surface` | `rgba(14, 26, 43, 0.68)` + `blur(24px)` | 窗口卡片、Ornament 悬浮条、径向菜单毛玻璃基底 |
| `--glass-rim-idle` | `rgba(56, 232, 255, 0.22)` (`1px`) | 卡片默认高光描边（Specular Rim） |
| `--stark-ice-cyan` | `#38E8FF` / `#00C2FF` | 基础结构线、遥测刻度、取景角标、手势感应状态 |
| `--arc-amber-gold` | `#FFB020` / `#FF8A00` | **唯一当前聚焦态**、抓取中边框、选中扇区高光 |
| `--signal-crimson` | `#FF3B5C` | 关闭/销毁警告、边缘出框告警、系统异常 |
| `--text-mist-primary` | `#F0F6FC` | 标题与核心正文（高对比度） |
| `--text-slate-secondary` | `#8B9DB5` | 辅助元信息、帧率与时间戳 |

---

## 2. 3D 线性透视纵深布局几何规范（"The Stage & The Wings"）

结合用户“利用 Apple 系统那种侧边倾倒、线性透视纵深感”的核心构想，并吸取 **macOS Ventura Beta 早期 Stage Manager 因侧翼倾角过大导致缩略图难辨认而最终调小倾角** 的历史教训，Maestro 定义如下精准 3D 空间几何布局：

### 2.1 空间区域与透视相机参数

- **透视相机（Perspective Camera）**：垂直视场角 $\text{FOV} = 44^\circ$，主工作区水平视角严格控制在 **$30^\circ\text{–}60^\circ$ 舒适弧度**内（参照 Apple visionOS Spatial Layout HIG，避免频繁大幅转头/扫视）。
- **空间分区拓扑**：

```text
                [ Upper Horizon Arc: Workspace Pills · Clock · Hand Status ]
  +----------------------+   +-------------------------------+   +----------------------+
  |  LEFT WING (Yaw +22°)|   |         CENTER STAGE          |   | RIGHT WING (Yaw -22°) |
  |  [App Card 1]  Z:-0.4|   |                               |   | Z:-0.4 [JARVIS Gauge] |
  |  [App Card 2]* Z:-0.2|   |   Active Focused Workspace    |   | Z:-0.8 [AI Assistant] |
  |  [App Card 3]  Z:-0.9|   |     (Z = 0, Yaw = 0 deg)      |   | Z:-1.2 [Media Dial]   |
  |  [App Card 4]  Z:-1.4|   |                               |   |                       |
  +----------------------+   +-------------------------------+   +----------------------+
                               [ Ornament Floating Bar Z:+0.15 ]
                         ( Lower Strike Zone: Hand Telemetry Capsule )
```

### 2.2 精确几何与姿态参数表

| 空间区域 | 承载内容 | 水平位置 / 占比 | Z 轴深度与倾角（Yaw） | 聚焦态动态变化 |
| :--- | :--- | :--- | :--- | :--- |
| **Central Stage<br>中央主舞台** | 当前正在使用的核心应用或 3D 空间画布 | 居中，占视口宽 **60%–64%** | $Z = 0.0\text{ m}$，$\text{Yaw} = 0^\circ$（完全正对用户，确保零透视畸变） | 四角亮起极细冰青色战术角标；抓取替换时有 Z 轴微压与弹簧回弹 |
| **Ornament Bar<br>悬浮辅助条** | 舞台下方的快捷动作（切换模式、分屏、AI 召唤、语音/静音） | 紧贴中央舞台下缘，宽度 $\le$ 舞台宽 70% | $Z = +0.15\text{ m}$（略浮于舞台前方的平行平面） | 热区 $\ge 60 \times 60\text{ pt}$，手势掠过按顺序泛起微光 |
| **Left Perspective Wing<br>左翼透视应用队列** | 最近使用的 4–5 个 Windows 应用组实时卡片（WGC 捕获） | 左侧 **16%–18%** | **内倾角严格限制为 $\text{Yaw} = +22^\circ$**（保证文字/缩略图清晰可读）；纵深阶梯 $Z = -0.35\text{ m}$ 至 $-1.40\text{ m}$ | **磁性聚焦态**：卡片沿 $+Z$ 轴滑出 $+0.20\text{ m}$，内倾角旋正至 $+10^\circ$，亮起 `#FFB020` 琥珀金边框 |
| **Right Perspective Wing<br>右翼空间小组件队列** | JARVIS 系统同心圆遥测、AI 助理流、媒体与旋钮面板 | 右侧 **16%–18%** | 对称内倾 **$\text{Yaw} = -22^\circ$**，阶梯 $Z = -0.35\text{ m}$ 至 $-1.20\text{ m}$ | 同左翼：磁性聚焦前浮旋正，可直接做旋钮或轻捏展开 |
| **Upper Horizon Arc<br>顶部地平线弧** | 工作区空间胶囊（`CODE` / `DESIGN` / `RESEARCH`）、时间、连接状态 | 顶部中央 45% | $Z = -0.10\text{ m}$，微仰倾角 $-6^\circ$ | 挥手切换工作区时胶囊呈弧线滑动 |
| **Lower Strike Zone<br>底部手势感知胶囊** | 微缩手部骨架状态、边界警告灯、键鼠切换提示 | 底部中央极小区域 | $Z = +0.25\text{ m}$（HUD 最前景） | 平时极暗呼吸态；手近画幅边界 `< 8%` 时边缘亮起琥珀环 |

---

## 3. 四大空间视图形态与设计原型展示

### 3.1 `STAGE_SHELL`：Stage & Wings 3D 透视主工作台

![Stage & Wings 3D 透视主界面](./assets/01-stage-perspective-view.png)

**设计拆解**：
- **纵深秩序**：中央舞台保持 $0^\circ$ 正视清晰度，确保代码与文档毫无扭曲；左右两翼以 $+22^\circ / -22^\circ$ 线性透视向深处收敛，既建立出强烈的 Apple Stage Manager 式空间纵深，又保留了每张预览卡片的辨识度。
- **焦点单一性**：全屏仅左翼第 2 张被手势准星锁定的卡片向前浮起并点亮琥珀金描边，其余卡片保持冷冽冰青色微光，视线无需四处搜寻即可感知当前可抓取对象。
- **右翼 Stark 遥测**：同心圆仪表盘直观显示 CPU 负荷、手势追踪帧率（60 FPS）与音频脉冲，将电影感的仪表盘改造为真实可用的系统监控器。

---

### 3.2 `RADIAL_COMMAND`：JARVIS 径向标记菜单与连续旋钮

![JARVIS 径向标记菜单与手势反馈](./assets/02-radial-hud-and-hand-feedback.png)

**设计拆解**：
- **6 扇区大靶面**：扇区角度高达 $60^\circ$，完全免疫手势指向抖动；默认布局为 `WORKSPACE`、`MEDIA`、`AI CORE`、`CAPTURE`、`LAYOUT`、`SETTINGS`。
- **双层同心复合结构**：外圈用于方向划选（Kurtenbach 标记菜单，支持悬停看图与熟手盲划）；当选中具有连续量属性的扇区（如 `MEDIA`）时，内圈同步点亮**琥珀金连续旋钮刻度弧**，直接配合手腕 $\pm 45^\circ$ 旋转实现无级调节。
- **零触觉视觉补偿**：中心处的“指尖捏合收缩反馈环”实时反映 $p = \lVert 4-8 \rVert / \lVert 0-9 \rVert$ 的闭合度，用户靠视觉闭环即可准确感知何时到达触发阈值。

---

### 3.3 `ORBIT_OVERVIEW`：凹面圆柱 3D 全览模式

![Orbit 凹面圆柱 3D 全览模式](./assets/03-orbit-mission-overview.png)

**设计拆解**：
- **凹面圆柱弧线（Concave Cylindrical Arc）**：当用户双手张掌外推时，所有打开的原生应用与空间卡片从双翼解放出来，沿着环绕用户的凹面圆柱弧展开（类似 Cover Flow 与 Stark 实验室全息墙的结合）。中央最前方的目标卡片放大居正并亮起琥珀框，两侧随角度平滑旋转后退并伴随轻微景深虚化。
- **高效空间调度**：手势左右弹道挥动即可驱动整条弧线带惯性高速滚动，速度投射算法确保每次轻甩都会恰好卡位在某张卡片正中。

---

### 3.4 `PASS_THROUGH_FOCUS`：低噪日常专注穿透模式

![低噪专注穿透模式](./assets/04-focus-passthrough-mode.png)

**设计拆解**：
- **8 小时可用性的关键**：在需要长时间沉浸写代码或阅读文档时，一键将左右双翼收束为屏幕两侧极细的半透明边栏光条，将 82%+ 的屏幕空间毫无保留地让给中央无遮挡的原生工作窗口。
- **克制的 HUD 存在感**：仅在窗口四角保留极其纤细的冰青色取景角标，底部角落悬浮极小状态胶囊（`HAND READY · 60 FPS` 与 `ESC / MOUSE` 提示）。用户既享受“随时一抬手就能展开钢铁侠全息台”的掌控感，又完全不会被多余特效分散注意力。

---

## 4. 手势原生组件规范（Anti-WIMP UI Guidelines）

1. **大热区与隐形扩边（Hit Slop）**：
   - 所有手势可交互控件视觉尺寸不小于 $48 \times 48\text{ pt}$，**实际碰撞热区（含隐形 Hit Slop）不小于 $60 \times 60\text{ pt}$（视角 $\ge 4.5^\circ$）**；相邻按钮间距 $\ge 16\text{ pt}$。
2. **温和磁性吸附（Magnetic Snap）**：
   - 准星进入控件热区边缘 $1.2\times$ 范围且移动速度低于阈值时，准星展示环平滑吸附到控件中心，消除海森堡捏合抖动。
3. **卡片信息密度约束**：
   - 翼侧预览卡片仅允许展示**应用图标、精简标题、实时缩略流与单个状态角标**，严禁在倾斜侧翼卡片内部放置可点击的小按钮。
4. **明确禁止的 WIMP 反模式**：
   - 严禁出现 $< 20\text{ px}$ 的关闭小叉（关闭操作统一通过捏合外甩或径向菜单完成）；
   - 严禁出现 12px 细滚动条（滚动统一由 `TWO` 双指惯性滑行驱动）；
   - 严禁出现多级悬停折叠下拉菜单（全部扁平化为 1–2 层径向标记菜单）。
