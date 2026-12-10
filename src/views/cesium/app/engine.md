# engine.js 设计文档

> Cesium 三维空间态势共享引擎 — 被 `crash.vue`（交会预警）和 `orbit-catalog.vue`（目录态势）共同使用。

---

## 1. 总体架构

```
engine.js
├── 常量 & 工具函数
│   ├── EARTH_R / MU / DEG       # 物理常数
│   ├── PALETTE                  # 配色表
│   ├── css(hex)                 # hex → Cesium.Color
│   └── rnd(seed)                # 可复现伪随机（Park-Miller）
│
├── 轨道推演层
│   ├── makeOrbit({alt,inc,raan,phase}) → orb
│   ├── orbitalPosition(orb, t) → {x,y,z}
│   ├── orbitPeriod(orb) → sec
│   ├── separation(a,b,t) → km
│   ├── goldenMin(f, lo, hi) → {x,y}     # 一维极小值搜索
│   ├── orbitNormal(orb) → {x,y,z}
│   └── solveConjunction(a, bBase) → {tca, distKm, phase}
│
├── Viewer 构建层
│   ├── createViewer(container) → viewer
│   └── setClock(viewer, startSec, endSec, multiplier)
│
├── 图元构造器
│   ├── addOrbitLine(viewer, orb, color, width, alpha) → Entity
│   └── addSatellite(viewer, orb, cfg) → Entity
│
├── 场景构造（二选一）
│   ├── buildConjunction(viewer, options) → {solved, stats, flyHome, entities}
│   └── buildCatalog(viewer, options) → {layers, stats, flyHome}
│
└── 入口：createScene(container, options) → api
```

---

## 2. 轨道推演层

### 2.1 圆轨道模型

`makeOrbit` 构造一条圆轨道参数：

```js
{
  a,      // 半长轴 km（= EARTH_R + alt）
  n,      // 平均运动 rad/s，n = √(μ / a³)
  inc,    // 倾角 rad
  raan,   // 升交点赤经 rad
  phase   // 初始相位 rad
}
```

**物理常数：**
- $R_\oplus = 6378.137$ km（WGS84 赤道半径）
- $\mu = 398600.4418$ km³/s²（地球引力常数）

### 2.2 位置求解

`orbitalPosition(orb, t)` 在惯性系（ECI）中求时刻 $t$ 的三维坐标。

1. 真近点角的圆轨道近似：$u = \text{phase} + n \cdot t$
2. 轨道平面内坐标：$x_p = a\cos u$，$y_p = a\sin u$
3. 旋转矩阵 $R = R_z(\Omega) \cdot R_x(i)$：

$$\begin{aligned} x &= \cos\Omega \cdot x_p - \sin\Omega \cos i \cdot y_p \\ y &= \sin\Omega \cdot x_p + \cos\Omega \cos i \cdot y_p \\ z &= \sin i \cdot y_p \end{aligned}$$

> 这里没有 $R_z(\omega)$ 是因为圆轨道近地点不定，$\omega=0$，phase 参数直接充当 $u_0$。

### 2.3 交会求解 `solveConjunction(a, bBase)`

目标：给定主目标轨道 `a` 和伴飞基准轨道 `bBase`，找到两轨道最接近时刻 $t_{\text{ca}}$ 和伴飞目标相位 $\text{phase}$，使标称距离逼近 $|\Delta a|$。

**预备：轨道法向量 `orbitNormal(orb)`**

从倾角和升交点赤经直接写出法向单位向量：

$$\hat{\mathbf{n}} = \begin{pmatrix} \sin\Omega \sin i \\ -\cos\Omega \sin i \\ \cos i \end{pmatrix}$$

这是 $R_z(\Omega)R_x(i)$ 的第三列，也是轨道平面的法向。

**两步求解：**

```
Step 1 — 几何最近点时刻（一维搜索）

  curveDist(t) 求解主目标点 p_a(t) 到伴飞轨道圆的解析距离：
  
  1) h = p_a(t) · n_b            // 点到伴飞轨道平面的带符号距离
  2) r = p_a(t) - h · n_b        // 点在伴飞平面上的投影向量
  3) rho = |r|                    // 投影向量长度
  4) dist = sqrt(h² + (rho - a_b)²)  // 点到圆的距离
  
  （圆在平面上，圆心距 p_a 的水平距离是 rho，圆半径是 a_b）

  网格粗扫 period/360 粒度 → 黄金分割细搜 120 轮 → 得 tca

Step 2 — 伴飞相位匹配（0~360° 遍历）

  在 tca 时刻求伴飞目标相位，使 gap(Δp) = |p_a(tca) - p_b(phase + Δp, tca)| 最小
  
  1° 网格粗扫 → 黄金分割细搜 ±1° 区间 → 得 phase
```

**黄金分割搜索 `goldenMin(f, lo, hi, iter=90)`**：标准 0.618 缩区间，solveConjunction 显式传 120 轮，收敛到亚毫秒精度。

---

## 3. Viewer 构建

### 3.1 `createViewer(container)`

创建一个"仪表盘风格"的 Cesium Viewer：

| 项 | 取值 | 目的 |
|---|---|---|
| animation / timeline | false | 隐藏时间控件 |
| baseLayer | false | 先用空白球，再异步加载 NaturalEarthII |
| globe.baseColor | `#0b2338` | 深色海洋底色 |
| atmosphere.hueShift | -0.06 | 青蓝色调 |
| sun / moon | false | 不渲染 |
| fog / HDR | false | 省性能 |
| enableLighting | false | 无日夜明暗 |
| inertiaSpin | 0.72 | 旋转手感 |
| credit 容器 | display:none | 隐藏版权水印 |
| TileMapServiceImageryProvider | NaturalEarthII | 离线底图，无需 ion token |
| brightness 0.78 / contrast 1.12 / saturation 0.82 | — | 低饱和科技蓝调 |

### 3.2 `setClock(viewer, startSec, endSec, multiplier)`

固定基准时刻 `2026-11-02T13:47:35Z`（代码里 `Date.UTC(2026, 10, 2, ...)`，month 参数是 0-based，10 = 十一月），设置：
- `clockRange = LOOP_STOP`（到 stopTime 自动回绕）
- 默认 multiplier = 60（1 秒 = 60 秒）

返回 `base` JulianDate，后续卫星 position 的 `CallbackProperty` 用它做秒差换算。

---

## 4. 图元构造器

### 4.1 `addOrbitLine`

- 周期内均匀采样 240 个点 → `Cartesian3`（km × 1000 = m）
- `ArcType.NONE`：直线段连接（不贴椭球）
- 默认 width 1.6，alpha 0.5

### 4.2 `addSatellite`

使用 `CallbackProperty` 每帧动态求位置：

```js
position = new CallbackProperty(time => {
  const t = JulianDate.secondsDifference(time, base)
  const p = orbitalPosition(orb, t)
  return Cartesian3(p.x*1000, p.y*1000, p.z*1000)
}, false)
```

配套 point（小圆点 + 外描边）+ label（带背景、8e7 距离自动隐藏）。

---

## 5. 场景模式

### 5.1 `buildConjunction` — 交会过程

**调用方**：`crash.vue`，传参：

```js
{
  mode: 'conj',
  aLabel, bLabel,   // 目标名称，默认 'T-1042' / 'CZ-6A DEB'
  distM,            // 标称最近距离（米），默认 312
  speedKmS,         // 标称相对速度（km/s），默认 11.42
  onStats(s) { ... }
}
```

---

#### 5.1.1 轨道合成：固定高度 + Δv 反推倾角差

**主目标轨道（a）**：完全硬编码，不读 options。

| 参数 | 值 | 说明 |
|---|---|---|
| alt | 780 km | 太阳同步轨道代表高度 |
| inc | 42° | 中等倾角 |
| raan | 25° | 初始升交点赤经，后续会整体旋转 |
| phase | 0 | 初始相位 |
| a.a | 7158.137 km | = EARTH_R + alt |
| n | 0.001042 rad/s | 平均运动 |
| vCirc | ≈ 7458 m/s | = n · a.a，圆轨道线速度 |

**伴飞目标轨道（bBase）**：由标称值反推。

**高度差**：`alt_b = 780 + distKm`，其中 `distKm = distM / 1000`。

> 设计意图：`distM` 的物理含义是"标称最近距离"，但在引擎里被当成了"高度差"。这是一个演示模型的简化——真实的交会可以同高度、同倾角、不同 RAAN，也可以完全异面；引擎用高度微差 + 倾角差的组合来近似，视觉上两条轨道高度相近但有明显的倾角差，效果更好。

**倾角差反推**：

$$\Delta i = 2 \cdot \arcsin\left(\min\left(1,\ \frac{\Delta v}{2 \cdot v_{\text{circ}}}\right)\right)$$

这是经典的"两同高度圆轨道倾角差引起的相对速度"公式——在交点处，两条轨道的相对速度 $|\Delta v| \approx 2v_{\text{circ}} \sin(\Delta i/2)$。虽然 a 和 bBase 高度略有差异，但 $distKm \ll a$（0.3~4 km vs 7158 km），所以近似成立。

**数值示例**（以 crash.vue 默认值 `speedKmS=11.42` 为例）：

```
relV = 11.42 km/s
vCirc ≈ 7.458 km/s
Δi = 2 × arcsin(11.42 / 14.916) × 180/π = 2 × arcsin(0.7657) ≈ 2 × 50° = 100°

→ bBase.inc = min(165°, 42° + 100°) = 142°（逆行轨道，因为 > 90°）
→ bBase.raan = 55°（硬编码，与 a.raan=25° 差 30°）
```

**倾角上界 165°**：防止极端速度参数下得到逆行角过大的轨道（绕飞方向反了）。

---

#### 5.1.2 交会求解 `solveConjunction`

输出：

```js
{ tca,          // 交会时刻（秒，相对 setClock 的 base）
  distKm,       // 求解器得到的最小距离，应 ≈ distKm_b
  phase,        // 伴飞目标需要的相位偏移（弧度）
  phaseDeg,     // 角度版
  period }      // max(period_a, period_b)
```

求解器两步详解已在 §2.3 中覆盖。

---

#### 5.1.3 刚体旋转：交会点对齐到 100°E

这是一个很巧的设计——**轨道的绝对经度不影响它们的相对几何关系**（都是圆轨道，整体绕 Z 轴旋转一圈，两轨道面的夹角、轨道间距、交会时刻都不变）。但 Cesium Globe 上大陆纹理是对齐地理经度的，所以把交会点转到中国境内（100°E），画面更好看。

```js
// 1. 取 tca 时刻 a 在 ECI 中的位置
probe = orbitalPosition(a, solved.tca)

// 2. 计算"显示经度"——用 atan2(y, x) 得 ECI XY 平面方位角
//    因为引擎把 ECI 坐标当 ECEF 传给 Cesium，这个方位角就是 Globe 上看到的地理经度
lon0 = atan2(probe.y, probe.x) × 180/π

// 3. 计算需要补的 RAAN 角度
dRaan = (100 - lon0) × (π/180)

// 4. 同时旋转 a 和 bBase 的 raan
a.raan    += dRaan
bBase.raan += dRaan
```

旋转后 `b = { ...bBase, phase: solved.phase }`——**伴飞目标最终才从 bBase 分化出来**，solveConjunction 求解阶段用的是固定 phase=0 的 bBase。

> 为什么旋转 a.raan 会改变 tca？——不会！旋转是整体刚性变换，`orbitalPosition(a, tca)` 在旋转后的 raan 下，返回的位置刚好是旋转前的位置绕 Z 轴转了 dRaan。tca 值是相对于旋转前的轨道解出来的，但旋转不影响"哪个时刻两轨道面最接近"这个几何事实，只是把交会点的空间位置整体移了。

---

#### 5.1.4 时钟设置

```js
base = setClock(viewer, solved.tca - 1800, solved.tca + 1800, 60)
```

| 项 | 值 | 含义 |
|---|---|---|
| startTime | base + (tca - 1800) s | 交会前 30 分钟 |
| stopTime | base + (tca + 1800) s | 交会后 30 分钟 |
| multiplier | 60 | 真实 1s = 演示 60s |
| clockRange | LOOP_STOP | 到 stopTime 自动回绕到 startTime |

---

#### 5.1.5 图元绘制

**① 两条轨道线**（2 条）

```js
addOrbitLine(viewer, a, colorA, width=2.4, alpha=0.62)   // 主目标，蓝色
addOrbitLine(viewer, b, colorB, width=2.4, alpha=0.56)   // 伴飞目标，橙色
```

conj 模式轨道线比默认值（width=1.6, alpha=0.5）更粗更不透明，突出视觉重点。

**② 两个卫星实体**（2 条）

```js
entA = addSatellite(viewer, a, { label: aLabel, pixelSize: 12, base })
entB = addSatellite(viewer, b, { label: bLabel, pixelSize: 12, base, labelBelow: true })
```

- pixelSize=12（默认 9），conj 模式目标更大
- `labelBelow=true` 让 entB 的 label 显示在目标点下方，entA 在上方，**避免两目标 label 重叠**
- CallbackProperty 每秒更新位置，跟随时钟运动

**③ 动态虚线连线**（1 条）

```js
linkEntity = viewer.entities.add({
  polyline: {
    positions: CallbackProperty(() => {
      p = orbitalPosition(a, t)
      q = orbitalPosition(b, t)
      return [p×1000, q×1000]    // km → m
    }, false),
    material: PolylineDashMaterialProperty({
      color: alarm.withAlpha(0.9),
      dashLength: 14               // 虚线间隔（像素）
    }),
    width: 1.6,
    arcType: NONE
  }
})
```

- CallbackProperty 每帧重算两端点（无缓存），实时反映两目标的空间距离
- `dashLength: 14` 是像素间距，不是世界坐标
- stats() 里会动态调整 width（1.6 ↔ 2.6）

**④ 逼近告警球**（1 条）

```js
bubble = viewer.entities.add({
  position: CallbackProperty(() => orbitalPosition(a, t) × 1000, false),
  ellipsoid: {
    radii: Cartesian3(320000, 320000, 320000),  // 320 km 半径球
    material: alarm.withAlpha(0.06),              // 极淡填充
    outline: true,
    outlineColor: alarm.withAlpha(0.3),           // 淡红色外框
    outlineWidth: 1,
    slicePartitions: 24,
    stackPartitions: 16,
    show: false                                   // 默认隐藏，stats() 动态控制
  }
})
```

- 球心跟随主目标 a 运动（CallbackProperty）
- 球体默认不显示，stats() 里距离 < 320 km 时才显形
- **320 km 既是球的半径，也是显隐阈值**
- `slicePartitions × stackPartitions = 球体三角面片数`，24×16=384 面（低模，省 GPU）

**⑤ TCA 位置标注**（1 条）

```js
tcaEntity = viewer.entities.add({
  position: Cartesian3(orbitalPosition(a, solved.tca) × 1000),   // 固定，不随时间
  point: { pixelSize: 7, color: alarm(0.85), outlineWidth: 6, outlineColor: alarm(0.25) },
  label:  { text: 'TCA', fillColor: '#ffb3b3', backgroundColor: '#2a0d10'(0.7) }
})
```

- TCA 点是**静态实体**，位置固定在 `tca` 时刻主目标 a 的 ECI 位置，不随时钟变化
- `outlineWidth: 6` 在一个 pixelSize=7 的点上加 6px 外描边，形成明显的红色光晕效果
- label 距离自动隐藏距离 6×10⁷ m，避免相机拉远后杂乱

**共 7 条 Entity**（2 轨道线 + 2 卫星 + 1 虚线连线 + 1 告警球 + 1 TCA 点）。

---

#### 5.1.6 相机对准

```js
tcaPosB = orbitalPosition(b, solved.tca)
mid    = (tcaPos + tcaPosB) / 2   // 两目标连线中点
viewer.camera.lookAt(mid, HeadingPitchRange(0, -70°, 2.3e7))
viewer.camera.lookAtTransform(Matrix4.IDENTITY)
```

| 参数 | 值 | 含义 |
|---|---|---|
| 目标点 mid | 两目标 TCA 时刻中点 | 交会区几何中心 |
| Heading | 0° | 从 +X 方向看过来 |
| Pitch | −70° | 从高空俯视（负值 = 低头） |
| Range | 2.3e7 m = 23,000 km | 视距 |
| lookAtTransform(IDENTITY) | — | 解除锁定，用户可自由旋转 |

---

#### 5.1.7 `stats()` 实时回调

闭包内变量 `let minDist = Infinity`，`stats()` 每次被调用时更新：

```js
const stats = () => {
  const t = JulianDate.secondsDifference(clock.currentTime, base)
  const d = separation(a, b, t)              // 当前距离 km

  // 中心差分估计相对速度
  const dt = 0.25                            // 演示时间 ±0.25s
  const va = (orbitalPosition(a, t+dt) - orbitalPosition(a, t-dt)) / (2*dt)
  const vb = (orbitalPosition(b, t+dt) - orbitalPosition(b, t-dt)) / (2*dt)
  const vel = Math.hypot(va.x-vb.x, va.y-vb.y, va.z-vb.z)

  if (d < minDist) minDist = d

  // 动态视觉提示
  bubble.ellipsoid.show   = d < 320          // 告警球显隐
  linkEntity.polyline.width = d < 320 ? 2.6 : 1.6   // 连线加粗

  return { distKm: d, speedKmS: vel, tca: solved.tca, tcaInSec: solved.tca - t, minDistKm: minDist }
}
```

**被谁调？** → createScene 里注册 `preRender` listener，节流 120ms 后调用 `onStats(stats())`。

**数值微分精度**：`dt = 0.25 s` 是演示时间。时钟 multiplier = 60 时，0.25 演示秒 ≈ 4.17ms 真实秒。两轨道在 0.5s 演示时间内走的弧长 ≈ 7.5 km/s × 0.5s = 3.75 km，曲率可以忽略，中心差分对二体圆轨道是精确的（位置方程是三角函数，中心差分 = 导数）。

**告警球 + 连线动态显隐的时间尺度**：距离变化率 ≈ 相对速度 ≈ 几 km/s，从"远"到"320 km 临界"的过渡是几秒级的演示时间，视觉上自然。

**minDist 闭包变量的语义**：它是**本次会话**（页面挂载后）观察到的全局最小距离。因为时钟设置 `clockRange = LOOP_STOP`，到达 stopTime 后自动回绕到 startTime，但 `minDist` 不会重置。如果用户让时钟循环多次，`minDist` 会跨周期保持最小值。对 crash.vue 演示场景影响不大，但若要展示"每个 TCA 周期独立的 minDist"，需要在 clock 回绕事件中重置。

---

#### 5.1.8 返回值

```js
return {
  solved,                              // { tca, distKm, phase, phaseDeg, period }
  stats,                               // 闭包函数
  flyHome() { camera.lookAt(mid, ...) },
  setLayer() {},                       // 空函数占位
  entities: [entA, entB, tcaEntity]    // 未被外部使用（死代码）
}
```

- `solved` 透传到 createScene 返回的 api.solved
- `setLayer()` 在 conj 模式是空函数，catalog 模式才有真实实现——**两个场景返回的 parts 形状不同，但 createScene 用统一 api 包装**
- `entities` 数组在 engine.js 内部无人引用，页面 crash.vue 也没用它（crash.vue 只管 createScene 返回值），属于预留扩展点或遗留死代码

---

### 5.2 `buildCatalog` — 目录态势

**调用方**：`orbit-catalog.vue`，传参：

```js
{
  mode: 'catalog',
  orbitType,    // '全目录' | 'LEO' | 'MEO' | 'GEO'
  density,      // 目标总数（按比例分到三层）
  onStats(s) { ... }
}
```

**轨道分组参数：**

| 层 | altitude km | inc ° | count 比例 | lineShares |
|---|---|---|---|---|
| LEO | 450–980 | 32–100 | density × 0.5 | 46 条画轨道线 |
| MEO | 19000–21200 | 52–64 | density × 0.28 | 26 |
| GEO | 35760–35810 | 0.2–2.4 | density × 0.22 | 28 |

轨道根数由种子 `rnd(20261102)` 生成，保证每次刷新布局一致。

**附加图元：**

- 4 个地面观测站（密云/喀什/三亚/佳木斯），用 `fromDegrees(lon, lat, 6000)` 放在海拔 6km 处
- 预警区域椭圆（默认隐藏，layer 控制）
- 相机初始对准 (104°E, 30°N)，HeadingPitchRange(0°, -44°, 3.4e7)

**stats() 回调返回：**

```js
{ count: layers.point.length }   // 实际渲染目标数
```

---

## 6. 入口 `createScene`

### 6.1 生命周期

```
createScene(container, options)
  │
  ├── try createViewer
  │   ├── 失败 → 容器显示 fallback HTML，返回空 api
  │   └── 成功 ↓
  │
  ├── 构建场景
  │   ├── mode='conj' → buildConjunction(viewer, options)
  │   └── 否则         → buildCatalog(viewer, options)
  │
  ├── ResizeObserver → viewer.resize()
  │
  ├── preRender listener → 节流 120ms → options.onStats(parts.stats())
  │   （~8fps，避免高频回调）
  │
  └── 返回 api 对象
```

### 6.2 返回 API

```js
{
  solved,                    // solveConjunction 的解 {tca, distKm, phase}（仅 conj 模式）
  flyHome(),                 // 相机归位到初始视角
  replay(),                  // 时钟重置到 startTime + flyHome
  setLayer(key, on, opacity),// 图层开关/透明度（catalog 模式；conj 模式是空函数）
  camera(),                  // 返回 viewer.camera（或 null）
  destroy()                  // 清理 ResizeObserver + preRender listener + viewer.destroy
}
```

> ⚠️ **stats() 不在 api 里**。场景内部的 `parts.stats()` 仅在 `preRender` listener 中被节流调用，然后通过外部传入的 `options.onStats(s)` 回调推送。调用方在 `createScene` 时注册回调，不能事后再取 stats。

**setLayer 支持的 key：**

| key | 影响的 Entity 集合 | 透明度处理 |
|---|---|---|
| `orbit` | layers.orbit（轨道线） | polyline material alpha = original × ratio |
| `point` | layers.point（卫星点） | point.color alpha = max(0.18, ratio) |
| `station` | layers.station（地面站） | 同上 |
| `warning` | layers.warning（预警椭圆） | material + outlineColor 都按比例 |

### 6.3 容器挂载

构建成功后在 DOM 容器上挂一个 `__bcsScene` 隐藏属性：

```js
container.__bcsScene = { viewer, parts, mode, api }
```

方便外部调试或热插拔。

---

## 7. 两页面调用对比

| 项 | crash.vue | orbit-catalog.vue |
|---|---|---|
| mode | `'conj'` | `'catalog'` |
| import | `'./engine.js'`（同目录相对路径） | `'./engine.js'`（同目录相对路径） |
| 核心 options | `{ aLabel, bLabel, distM, speedKmS, onStats }` | `{ orbitType, density, onStats }` |
| onStats 返回字段 | `distKm / speedKmS / tcaInSec / tca / minDistKm` | `count` |
| 页面触发 replay | ✅（顶部按钮） | ❌（api.replay 存在但 UI 没调用） |
| 页面触发 setLayer | ❌（conj 模式 setLayer 是空函数） | ✅（Modal 里的图层控制） |
| 销毁时机 | `onBeforeUnmount` + watch(eventId) 触发重建 | `onBeforeUnmount` + watch([orbitType, density]) 触发重建 |

---

## 8. 配色表

```js
PALETTE = {
  leo:    '#6fd6ff',  // 浅蓝 - 低轨
  meo:    '#7affc8',  // 青绿 - 中轨
  geo:    '#ffd479',  // 暖黄 - 同步
  a:      '#6fd6ff',  // 主目标
  b:      '#ffb45a',  // 伴飞目标
  alarm:  '#ff6b6b',  // 告警 / 连线 / TCA
  station:'#9fd6ff'   // 地面观测站
}
```

所有颜色通过 `css(hex)` → `Cesium.Color.fromCssColorString`，后续再用 `.withAlpha(α)` 调透明度。

---

## 9. 关键设计决策

### 9.1 惯性系轨道
轨道点直接在 ECI 坐标系画成折线段，不贴 WGS84 椭球，所以用 `ArcType.NONE`。这样好处是：
- 目标沿轨道运动非常直观（不会被地球自转"拽"歪）
- 交会时刻的空间距离就是惯性系几何距离

### 9.2 离线底图
用 `Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII')` + `TileMapServiceImageryProvider`，无需 ion token，部署到内网也能跑。

### 9.3 `enableLighting = false`
关闭日夜明暗，让轨道线在背光面也可见。仪表盘场景优先可读性而非写实性。

### 9.4 clock 循环 + ×60 加速
conj 模式用 `LOOP_STOP`，catalog 模式用 2 小时窗口循环。`multiplier=60` 方便演示。

### 9.5 节流 onStats
`preRender` 每帧触发，callback 内部做 120ms 节流，避免高频字符串模板拼接阻塞主线程。

### 9.6 resolveConjunction 精度
1° 网格 + 黄金分割 120 轮 → 收敛到亚米级距离，实际数值取决于模型简化（圆轨道 + 解析投影 + 二体推演），而非求解器精度。
