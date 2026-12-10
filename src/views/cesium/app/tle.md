# TLE → 轨道：坐标系统全链路解析

> 对应页面：[tle.vue](./tle.vue)
> 依赖版本：satellite.js 7.1.0、CesiumJS（Viewer / Entity）
> 本文重点：TLE 如何被解析、SGP4 输出的是什么坐标系、TEME / ECEF / 大地坐标之间如何互相转换，以及页面里每处绘制用的是哪一段链路。

---

## 1. 总览

```
TLE 两行文本
   │  satellite.twoline2satrec()
   ▼
SatRec（开普勒根数 + B* + 历元儒略日 JD）
   │  satellite.propagate(satrec, Date)
   │    └─ tsince = (JD(t) − jdsatepoch) × 1440 分钟
   ▼
TEME 位置 r (km) / 速度 v (km/s)          ← SGP4 的原生输出
   │
   ├─ satellite.eciToEcf(r, θ) ──────────► ECEF 位置 ──×1000──► Cesium Cartesian3（轨道线 / 卫星点）
   │        θ = GMST
   │        速度需补牵连项：R·v + ω×r ───► ECEF 速度
   │
   ├─ satellite.eciToGeodetic(r, θ) ─────► 经纬高 (rad, km)
   │        └─ Cartesian3.fromRadians(lon, lat, 0) + clampToGround ──► 地面轨迹
   │
   └─ 原值直接展示 ──────────────────────► 面板「位置 / 速度 TEME」
```

整条链路只有两类坐标变换：

1. **TEME → ECEF**：绕 Z 轴旋转 GMST（速度另加牵连项）；
2. **ECEF → 大地坐标**：WGS-84 椭球上的经纬高换算。

---

## 2. TLE 解析：文本 → SatRec

### 2.1 两行结构

```
1 25544U 98067A   25250.50000000  .00016717  00000-0  30717-3 0  9993
2 25544  51.6400  208.9163 0006703 118.3651 241.6834 15.50000000123456
```

### 2.2 字段映射（satellite.js `twoline2satrec`）

| TLE 字段 | 列位置 | SatRec 字段 | 单位 | 说明 |
|---|---|---|---|---|
| 历元年（后两位） | L1 19–20 | `epochyr` | — | `< 57` 补 2000，否则补 1900 |
| 历元日（含小数） | L1 21–32 | `epochdays` | 天 | 年内序号，250.5 = 第 250 天 12:00 |
| B* 阻力系数 | L1 54–61 | `bstar` | 1/地球半径 | 形如 `30717-3` → `0.30717×10⁻³` |
| 倾角 i | L2 9–16 | `inclo` | **rad** | 解析时乘 `deg2rad` |
| 升交点赤经 Ω | L2 18–25 | `nodeo` | **rad** | |
| 偏心率 e | L2 27–33 | `ecco` | — | 隐含小数点，`0006703` → `0.0006703` |
| 近地点幅角 ω | L2 35–42 | `argpo` | **rad** | |
| 平近点角 M | L2 44–51 | `mo` | **rad** | |
| 平均运动 n | L2 53–63 | `no` | **rad/min** | rev/day ÷ `xpdotp`，`xpdotp = 1440/(2π) ≈ 229.183` |

历元再通过 `jday(year, mon, day, hr, min, sec)` 合成**儒略日** `jdsatepoch`（本页 TLE 对应 `2460926.0`，即 2025-09-07 12:00 UTC）。

### 2.3 派生量

- 轨道周期：`T = 2π / satrec.no`（分钟）。页面 `computeSatelliteParams()` 直接用这个式子。
- SGP4 内部历元：`jdsatepoch − 2433281.5`（1950-01-00）后再换算，`initSatrec` 里完成。

---

## 3. SGP4 推演：SatRec + 时刻 → TEME

`propagate(satrec, date)` 做三件事（`dist/propagation/propagate.js`）：

```js
const j = jday(date);                                  // 目标时刻的儒略日（UTC）
const m = (j - satrec.jdsatepoch) * 1440;              // 距历元的分钟数 tsince
const { position, velocity } = sgp4(satrec, m);        // TEME 的 r、v
```

- 输出单位：位置 **km**、速度 **km/s**（`sgp4.js` 末尾 `mrt * earthRadius`、`mvt * vkmpersec`）。
- 坐标系：**TEME**（True Equator, Mean Equinox，真赤道平春分点）。
- 传播失败（轨道衰减、根数非法）时返回 `null` / 无效值，页面用 `lastValidIssPosition` 兜底，避免卫星瞬移到地心。
- SGP4 本身使用 **WGS-72** 常数：`R = 6378.135 km`、`μ = 398600.8 km³/s²`；而大地坐标换算用 **WGS-84** 椭球，二者在 km 级以下有微小差异，属于正常现象。

> 常见误解：satellite.js 的字段名和文档都写作 `EciVec3`、`eciToEcf`，口语也称 ECI。但 SGP4 实际输出的是 TEME，不是 J2000/ICRF。库对 OMM 的约束也写明：SGP 星历的 `REF_FRAME` 只能是 `'TEME'`。

---

## 4. 三个坐标系

| 坐标系 | 原点/轴 | 用途 | 是否随地球转 |
|---|---|---|---|
| **TEME** | 地心；Z 轴 = 当日**真赤道**法向，X 轴 = 当日**平春分点** | SGP4 输出、面板「惯性系」 | 否（准惯性系） |
| **ECEF / PEF（ECF）** | 地心；X 轴 = 本初子午线，Z 轴 = 自转轴 | Cesium 地球的固定坐标系 | 是 |
| **大地坐标（Geodetic）** | WGS-84 椭球；经度 λ、纬度 φ、椭球高 h | 经纬度展示、地面轨迹 | 是 |

> 严格的地固系 ITRF 还要扣掉极移（< 0.5″，约 15 m），本页忽略；因此 ECEF 与 PEF 等价看待。

两个关键角度：

- **GMST**（格林尼治平恒星时）：TEME 的 X 轴（平春分点）与 ECEF 的 X 轴（本初子午线）之间的夹角，`satellite.gstime(date)` 按 Vallado 2004 式 3-45 计算，用 UTC 近似 UT1。
- **地球自转角速度**：`ω = 7.292115 × 10⁻⁵ rad/s`，用于速度的牵连项。

---

## 5. 坐标转换详解（重点）

### 5.1 TEME → ECEF：位置

设 θ = GMST。绕 Z 轴把惯性系基底转到地固系基底：

$$
\begin{pmatrix}x_{\text{ECEF}}\\ y_{\text{ECEF}}\\ z_{\text{ECEF}}\end{pmatrix}
=
\begin{pmatrix}
\cos\theta & \sin\theta & 0\\
-\sin\theta & \cos\theta & 0\\
0 & 0 & 1
\end{pmatrix}
\begin{pmatrix}x_{\text{TEME}}\\ y_{\text{TEME}}\\ z_{\text{TEME}}\end{pmatrix}
$$

即 `satellite.eciToEcf(r, θ)` 的实现（`dist/transforms.js`）：

```js
const x = eci.x * Math.cos(gmst) + eci.y * Math.sin(gmst);
const y = eci.x * -Math.sin(gmst) + eci.y * Math.cos(gmst);
const z = eci.z;
```

要点：

- 只旋转、不缩放，模长守恒：`|r_ECEF| = |r_TEME|`。
- 这里 θ 是 **GMST**，不是真恒星时 GAST；对 TEME 而言这就是标准做法（TEME → PEF 用 GMST）。
- 页面里的封装：`eciKmToFixed()` 先 `eciToEcf`，再 `×1000` 把 km 换成 Cesium 需要的 m。

**算例**（2026-12-10 12:00 UTC，θ = 259.2307°）：

```
TEME  (-4448.2, -224.4, 5032.1) km
  ↓ Rz(GMST)
ECEF  ( 1051.6, -4327.9, 5032.1) km
```

Z 分量不变、XY 平面内整体转了一个 GMST 角，符合预期。

### 5.2 TEME → ECEF：速度（必须补牵连项）

直接把速度向量做同样的旋转是**错的**，因为 ECEF 是旋转参考系。正确形式：

$$
\mathbf v_{\text{ECEF}} = R(\theta)\,\mathbf v_{\text{TEME}} - \boldsymbol\omega \times \mathbf r_{\text{ECEF}}
$$

其中 $\boldsymbol\omega = (0, 0, \omega)$，$\mathbf r_{\text{ECEF}} = (r_x, r_y, r_z)$，展开：

$$
\boldsymbol\omega \times \mathbf r =
\begin{pmatrix}-\omega r_y\\ \omega r_x\\ 0\end{pmatrix}
\quad\Longrightarrow\quad
\mathbf v_{\text{ECEF}} =
R(\theta)\,\mathbf v_{\text{TEME}} +
\begin{pmatrix}\omega r_y\\ -\omega r_x\\ 0\end{pmatrix}
$$

页面实现（`fixedState` 计算块）：

```js
const rotVel = satellite.eciToEcf(vel, gmst);        // 先旋转
const evx = rotVel.x + EARTH_ROTATION_RATE * ecf.y;  // 再补 ω×r
const evy = rotVel.y - EARTH_ROTATION_RATE * ecf.x;
const evz = rotVel.z;
```

**算例**：

| | X | Y | Z | 速率 |
|---|---|---|---|---|
| v TEME (km/s) | -1.655 | -7.308 | -1.785 | 7.703 |
| v ECEF (km/s) | 7.173 | -0.337 | -1.785 | 7.400 |

牵连项量级 `ω·r ≈ 7.29e-5 × 6700 ≈ 0.49 km/s`，所以两个系的速率会差零点几 km/s。漏掉这一项会得到「ECEF 速率 = TEME 速率」的假结果。

> 顺带一提：`satellite.eciToEcf(velocity, gmst)` 只做坐标基旋转，不包含 −ω×r；库里的 `dopplerFactor` 等函数也是按这个约定使用速度的。若需要相对地面的速度，必须自己补牵连项。

### 5.3 ECEF → 大地坐标（WGS-84）

`satellite.eciToGeodetic(r, θ)` 内部并不是先转 ECEF 再查表，而是直接解析 + 迭代（`dist/transforms.js`）：

1. **经度**（先减去 GMST，再归一化到 (−π, π]）：

$$
\lambda = \operatorname{wrap}\!\left(\operatorname{atan2}(y, x) - \theta\right)
$$

2. **纬度**（初值取地心纬度，迭代 20 次）：

$$
R = \sqrt{x^2 + y^2},\qquad
C = \frac{1}{\sqrt{1 - e^2\sin^2\varphi}},\qquad
\varphi \leftarrow \operatorname{atan2}\!\left(z + a C e^2 \sin\varphi,\; R\right)
$$

3. **椭球高**：

$$
h = \frac{R}{\cos\varphi} - aC
$$

其中 WGS-84：`a = 6378.137 km`、`b = 6356.7523142 km`、`e² = 2f − f² ≈ 6.69437999014×10⁻³`。

输出单位：经/纬为 **rad**，高为 **km**。因此面板展示前必须 `satellite.degreesLong/degreesLat` 转度；注意这两个函数对越界输入会抛 `RangeError`，所以 `eciToGeodetic` 的 wrap 不能省。

### 5.4 大地坐标 → ECEF（反向）

`geodeticToEcf()`：

$$
N = \frac{a}{\sqrt{1 - e^2\sin^2\varphi}},\quad
\begin{cases}
x = (N + h)\cos\varphi\cos\lambda\\
y = (N + h)\cos\varphi\sin\lambda\\
z = \big(N(1-e^2) + h\big)\sin\varphi
\end{cases}
$$

本页地面轨迹没有走这条反向链路——它直接拿到 `lon/lat` 后交给 Cesium，由 Cesium 自己完成椭球投影（见 5.5）。

### 5.5 ECEF / 大地坐标 → Cesium

- **空间轨道线、卫星点**：Cesium 的默认世界坐标就是 ECEF（WGS-84），所以把 `eciToEcf` 的结果 `×1000` 后构造 `Cartesian3` 即可：

```js
Cesium.Cartesian3.fromElements(ecf.x * 1000, ecf.y * 1000, ecf.z * 1000)
```

- **地面轨迹**：用大地坐标直接贴地：

```js
Cesium.Cartesian3.fromRadians(gd.longitude, gd.latitude, 0)
// 实体另设 clampToGround: true、arcType: Cesium.ArcType.GEODESIC
```

`fromRadians` 内部就是 5.4 的公式；`clampToGround` 让线贴椭球/地形；`GEODESIC` 保证相邻采样点之间沿椭球面走，而不是空间直线。

### 5.6 ECEF → TEME（反向）

`ecfToEci()` 是 5.1 的转置：

$$
\begin{pmatrix}x_{\text{TEME}}\\ y_{\text{TEME}}\\ z_{\text{TEME}}\end{pmatrix}
=
\begin{pmatrix}
\cos\theta & -\sin\theta & 0\\
\sin\theta & \cos\theta & 0\\
0 & 0 & 1
\end{pmatrix}
\begin{pmatrix}x_{\text{ECEF}}\\ y_{\text{ECEF}}\\ z_{\text{ECEF}}\end{pmatrix}
$$

页面未使用，列出以保证链路完整。

---

## 6. 页面各功能使用的坐标链路

| 功能 | 代码位置 | 链路 | 关键点 |
|---|---|---|---|
| 轨道线 | `computeOrbitPoints()` | 逐点 TEME → **统一 GMST** → ECEF → Cartesian3 | 整条线用同一个 θ，冻结当前轨道平面 |
| 卫星当前位置 | `computeIssPosition()` | 每帧 TEME → 当前 GMST → ECEF | 与轨道线同一时刻的 θ，保证点落在线上 |
| 面板实时坐标 | `updateSatPosition()` | TEME → GMST → ECEF + 大地坐标 | 200 ms 节流刷新 |
| 地面轨迹 | `computeGroundTrackPoints()` | 逐点 TEME → **各自 GMST** → 大地坐标 → `fromRadians` | 逐点吸收地球自转，得到星下点轨迹 |
| 指定时刻状态 | `fixedState` | 固定 `Date.UTC(2026,11,10,12)` 静态算一次 | TEME 与 ECEF 两套位置 + 速度 |
| 面板根数 | — | `satrec` 原值 + 单位换算 | 角度 rad→deg，周期 `2π/no` |

### 6.1 为什么轨道线用「统一 GMST」

同一组 TEME 采样点，用两种方式转 ECEF 会得到两种完全不同的形状：

- **每点用各自的 GMST**：得到的是「一段时间内卫星在 ECEF 中的实际轨迹」，地球自转被逐点吸收，画出来是一条缓慢西移的带子，不是一个刚性椭圆。
- **所有点用同一个 GMST（本页采用）**：相当于把当前时刻的整张轨道平面整体转到 ECEF，得到一条刚性闭合的椭圆。轨道线看起来稳定、干净，同时随着模拟时间推进，整条椭圆会绕 Z 轴缓慢西移——这正是「惯性系轨道平面固定、地球在下面自转」的可视化表达。

这也解释了代码里的注释：`gmstNow` 在循环外只算一次。

### 6.2 时间链路

```
Date.now() + simOffsetMs  ──► currentSimDate()
      ▲                              │
      │  timeScale 倍率累加           ├─► propagate(satrec, date) ─► TEME
      │  simOffsetMs += dt×(scale−1)  ├─► gstime(date) ───────────► GMST
      └───────────────────────────────┴─► 面板显示（toISOString）
```

- 「暂停」只是停止累加 `simOffsetMs`，坐标随之冻结；
- 「重置 / 实时」把 `simOffsetMs` 归零；
- 所有换算都以同一个 `Date` 为基准，避免位置与 GMST 不同步。

### 6.3 历元显示的 JD → 日期

面板「Epoch UTC」把 `jdsatepoch` 转成 Unix 毫秒：

```js
new Date((jdsatepoch - 2440587.5) * 86400000)
```

`2440587.5` 是 **1970-01-01T00:00:00Z** 的儒略日（JavaScript `Date` 的毫秒基准）。误用其他历元（如 GPS 历元 `2444244.5`）会让显示时间偏移约 10 年。

---

## 7. 精度、近似与易错点

1. **TEME ≠ J2000/ICRF**。两者相差岁差 + 章动 + 框架偏差，随时间累积：主岁差约 50.3″/年，距 J2000 25 年约 0.35°，对应 LEO 位置误差 30~40 km。若要与 J2000 星历对齐，需要额外的岁差/章动转换（本页没有做）。
2. **GMST 用 UTC 代替 UT1**。`gstime()` 没有 DUT1 修正，`|DUT1| < 0.9 s`，对应经度误差 < 0.004°（赤道约 0.4 km），演示可忽略。
3. **忽略极移**。PEF 与 ITRF 差 < 0.5″（约 15 m）。
4. **SGP4 用 WGS-72，大地坐标用 WGS-84**。两套椭球参数差约 2 m，属于算法常规做法。
5. **SGP4 有效窗口**。TLE 通常只在历元前后几天内准确；本页把 2025-09-07 的 TLE 推到 2026-12-10（约 15 个月），阻力项外推会使高度明显偏低（算例约 354 km），仅适合演示。
6. **速度的坐标系必须与位置一致地标注**。ECEF 速度必须含 `−ω×r`；面板已分别标明 TEME / ECEF。
7. **单位**：satellite.js 全程 km、km/s、rad；Cesium 要 m、rad。转换点只有 `×1000` 和 `fromRadians` / `toDegrees` 几处，新增代码时不要混用。
8. **`degreesLong/Lat` 会抛异常**。输入超出 [−π, π] / [−π/2, π/2] 直接 `RangeError`，经度必须先 wrap。

---

## 8. 常量速查

| 常量 | 值 | 用途 |
|---|---|---|
| WGS-84 a | 6378.137 km | 大地坐标 / Cesium 椭球 |
| WGS-84 b | 6356.7523142 km | 同上 |
| WGS-84 e² | 6.69437999014×10⁻³ | 纬度迭代、高度 |
| WGS-72 R | 6378.135 km | SGP4 内部 |
| WGS-72 μ | 398600.8 km³/s² | SGP4 内部 |
| ω | 7.292115×10⁻⁵ rad/s | ECEF 速度牵连项 |
| JD(Unix 历元) | 2440587.5 | JD → Date |
| JD(1950-01-00) | 2433281.5 | SGP4 内部历元 |
| JD(J2000) | 2451545.0 | GMST 公式的 T₀ |
| xpdotp | 1440/(2π) ≈ 229.183 | rev/day → rad/min |

---

## 9. 公式速查

**TEME → ECEF（位置）**

$$
\mathbf r_{\text{ECEF}} = R_z(-\theta)\,\mathbf r_{\text{TEME}},\qquad
R_z(-\theta)=
\begin{pmatrix}\cos\theta & \sin\theta & 0\\ -\sin\theta & \cos\theta & 0\\ 0&0&1\end{pmatrix}
$$

**TEME → ECEF（速度）**

$$
\mathbf v_{\text{ECEF}} = R_z(-\theta)\,\mathbf v_{\text{TEME}} + (\omega r_y,\; -\omega r_x,\; 0)
$$

**ECEF → 大地坐标**

$$
\lambda = \operatorname{wrap}\!\big(\operatorname{atan2}(y,x) - \theta\big),\quad
\varphi = \operatorname{atan2}\!\big(z + aCe^2\sin\varphi,\; \sqrt{x^2+y^2}\big),\quad
h = \frac{\sqrt{x^2+y^2}}{\cos\varphi} - aC
$$

**大地坐标 → ECEF**

$$
x=(N+h)\cos\varphi\cos\lambda,\quad
y=(N+h)\cos\varphi\sin\lambda,\quad
z=\big(N(1-e^2)+h\big)\sin\varphi,\quad
N=\frac{a}{\sqrt{1-e^2\sin^2\varphi}}
$$
