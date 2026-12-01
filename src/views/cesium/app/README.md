# TLE → 轨道曲线 完整流程说明

文件：[tle.vue](./tle.vue)

本文件实现了"从两行 TLE 数据到 Cesium 场景中可见的国际空间站轨道曲线"的完整链路。核心依赖是 [`satellite.js`](https://satellitejs.com/)（SGP4/SDP4 标准传播模型）和 Cesium（坐标变换 + 渲染）。

## 一、整体流程（一句话版）

```
TLE 文本 ──twoline2satrec──▶ satrec  ──propagate──▶  ECI位置(km)  ──eciToEcf + Cesium.Cartesian3.fromElements──▶  ECEF 笛卡尔(m)  ──Cesium Entity.Polyline 渲染──▶  轨道曲线
```

## 二、分步详解

### 第 1 步：TLE 文本 → SatRec 结构（satellite.js）

```ts
const issSatrec = satellite.twoline2satrec(ISS_LINE1, ISS_LINE2);
```

**输入**：两行定宽 69 字符的 TLE 文本。示例：

```
ISS (ZARYA)
1 25544U 98067A   25250.50000000  .00016717  00000-0  30717-3 0  9993
2 25544  51.6400  208.9163 0006703 118.3651 241.6834 15.50000000123456
```

**输出**：`SatRec` 对象，内部包含：

| 字段 | 含义 | 本 Demo 用到了 |
| --- | --- | --- |
| `jdsatepoch` | TLE epoch 的儒略日 | ✓ |
| `inclo` | 倾角（弧度） | ✓ |
| `no` | 平均运动（rad/min），`T = 2π/n` 即轨道周期 | ✓ |
| `ecco` | 偏心率 | 供 SGP4 使用 |
| `nodeo` | 升交点赤经 | 供 SGP4 使用 |
| `argpo` | 近地点幅角 | 供 SGP4 使用 |
| `mo` | 平近点角 | 供 SGP4 使用 |
| `bstar` | B* 大气阻力系数（定宽科学计数法，由 twoline2satrec 按规范还原） | 供 SGP4 使用 |
| `method` | `'n'`（近地 SGP4）或 `'d'`（深空 SDP4） | 自动选择 |
| `error` | 传播错误码（`None=0` 表示正常） | 可用于校验 |

**注意**：`twoline2satrec` 只做**解析**，不做任何传播或轨道计算。它会根据 `no` 和 `bstar` 自动选择 SGP4 / SDP4 模式，并按 TLE 规范还原 B* 的符号位+5 位尾数+2 位指数。**本 Demo 不在这一层重写动力学**（参见失败经验 1578535）。

### 第 2 步：计算轨道参数 + TLE 原始根数（用于面板展示）

轨道参数函数只做**两次直接读/算**，不调用 `propagate`：

```ts
function computeSatelliteParams(satrec: satellite.SatRec) {
  const periodMin = (2 * Math.PI) / satrec.no;        // 开普勒第三定律，T = 2π/n
  const inclinationDeg = Cesium.Math.toDegrees(satrec.inclo); // satrec 直接给，弧度→度
  return { periodMin, inclinationDeg };
}
```

面板另外还直接读了几个 `issSatrec` 原始字段，用于展示 TLE 根数本身，**也不需要 propagate**：

| 字段 | 面板显示 | 格式化方式 |
| --- | --- | --- |
| `jdsatepoch` | Epoch (JD) | `.toFixed(5)` 保留原始儒略日 |
| `jdsatepoch` | Epoch UTC | 再转 JS Date → `YYYY-MM-DD HH:mm:ss UTC` |
| `ecco` | 偏心率 e | `.toFixed(6)` |
| `nodeo` | 升交点赤经 Ω | 弧度 → 度 `.toFixed(2)` |
| `argpo` | 近地点幅角 ω | 弧度 → 度 `.toFixed(2)` |
| `mo` | 平近点角 M | 弧度 → 度 `.toFixed(2)` |
| `bstar` | B\* 阻力系数 | `.toExponential(5)` 科学计数法 |

三个角度量（nodeo、argpo、mo）satrec 里都是弧度，统一用 `Cesium.Math.toDegrees` 转度。B\* 用科学计数法是因为 TLE 规范里它本来就带定宽指数。

#### 为什么没有轨道高度？

TLE 存的是六个轨道根数（a、e、i、Ω、ω、M），半长轴 a 藏在 `no` 里可反推，但地球是椭球（赤道半径 6378 km、极半径 6357 km）没有唯一"地球半径"可用，而且 SGP4 会对 a 做短期摄动修正。所以轨道高度如果要显示，最稳的做法是"传播一个样本点 → ECI→geodetic → `gd.height`"。本 Demo 面板不展示高度，所以连这段 propagate 也省了。

### 第 3 步：时间推进

```ts
function tick(now: number) {
  const dt = now - lastRealTime.value;
  lastRealTime.value = now;
  if (timePlaying.value) {
    simOffsetMs.value += dt * (timeScale.value - 1);
  }
}
function currentSimDate(): Date {
  return new Date(Date.now() + simOffsetMs.value);
}
```

- 用一个 `simOffsetMs` 相对真实时钟的偏移表达"模拟时间"。
- `timeScale = 50` 意味着模拟时间流速是真实时间的 50×；`dt * (scale - 1)` 把"真实经过的时间"乘倍率累加到偏移上。
- 暂停 = 把 `timePlaying` 置 false，`simOffsetMs` 就不再推进。

### 第 4 步：轨道传播（ECI 位置）

```ts
const pv = satellite.propagate(issSatrec, t);
// pv.position = { x, y, z }  // km，ECI（地心惯性系）
// pv.velocity = { x, y, z }  // km/s，ECI
```

对轨迹上每个采样时刻 `t` 调用一次 `propagate`，satellite.js 内部按 satrec 的 `method` 分支：

| method | 模型 | 适用 |
| --- | --- | --- |
| `'n'` | SGP4 | 近地轨道（ISS 380 km 属于这一类） |
| `'d'` | SDP4 | 深空轨道（GPS ~20200 km） |

**关键约束**：返回的是 **ECI 坐标（地心惯性系，单位 km）**。satellite.js 不会给 ECEF，也不会给大地坐标，后续变换要自己做。

### 第 5 步：ECI → ECEF 变换

```ts
function eciKmToFixed(eci, gmst) {
  const ecf = satellite.eciToEcf(eci, gmst);
  return Cesium.Cartesian3.fromElements(ecf.x * 1000, ecf.y * 1000, ecf.z * 1000, new Cesium.Cartesian3());
}
```

`satellite.eciToEcf(pos, gmst)` 做的是绕 Z 轴的旋转：

$$
\begin{bmatrix}
x_{ecf} \\ y_{ecf} \\ z_{ecf}
\end{bmatrix}
=
\begin{bmatrix}
\cos \theta & \sin \theta & 0 \\
-\sin \theta & \cos \theta & 0 \\
0 & 0 & 1
\end{bmatrix}
\begin{bmatrix}
x_{eci} \\ y_{eci} \\ z_{eci}
\end{bmatrix}
$$

其中 θ = **GMST**（格林尼治恒星时），由 `satellite.gstime(date)` 算出。GMST 随时间近似线性变化（约 15°/小时 = 地球自转速率）。

#### 惯性系轨迹 vs 地固系轨迹（决定体验的点）

| 做法 | GMST 取值 | 结果 |
| --- | --- | --- |
| **惯性系轨迹（本 Demo 当前实现）** | 整条轨迹所有采样点统一用 `gstime(now)`（当前时刻） | 轨迹线是该时刻惯性轨道平面在 ECEF 中的投影，固定不动；时间推进时轨道线整体绕地轴旋转（地球自转效果） |
| 地固系轨迹（之前版本） | 每个采样点各用 `gstime(t_i)` | 轨迹线下一刻就会"漂移"，无法连成闭合椭圆 |

所以**惯性系轨迹的核心技巧是"统一 GMST"**：

```ts
function computeOrbitPoints() {
  const now = currentSimDate();
  const gmstNow = satellite.gstime(now);  // ← 整条轨迹共享这一个 GMST
  for (const t of sample_times) {
    const pv = satellite.propagate(issSatrec, t);
    points.push(eciKmToFixed(pv.position, gmstNow));
  }
  return points;
}
```

而地面轨迹（`computeGroundTrackPoints`）要按每个采样时刻自己的 GMST 做 `eciToGeodetic`，因为星下点确实是"卫星在该时刻、该位置、该地球自转角度下"投到地表的点。

### 第 6 步：单位换算

`satellite.js` 输出的距离都是 **km**，Cesium 内部统一用 **m**。所以所有 `ecf.x * 1000` 必须乘好再喂给 `Cartesian3.fromElements`，否则轨道会缩放到正确大小的 1/1000。

### 第 7 步：Cesium Entity 渲染

```ts
// 卫星当前位置（每帧 CallbackProperty 重算）
viewer.entities.add({
  id: 'iss',
  position: new Cesium.CallbackProperty(() => {
    const date = currentSimDate();
    const gmst = satellite.gstime(date);
    const pv = satellite.propagate(issSatrec, date);
    return eciKmToFixed(pv.position, gmst);   // ← 用与轨迹同一个 gmst，保证卫星落在轨迹上
  }, false),
  point: { pixelSize: 9, color: issColor, outlineColor: Cesium.Color.WHITE },
  label: {
    text: ISS_NAME,
    font: '12px "SF Mono", Menlo, monospace',
    translucencyByDistance 已删除（见下文反模式）,
    show: showLabels.value,
    ...
  },
});

// 轨道线（每帧 CallbackProperty 重算整条）
viewer.entities.add({
  id: 'iss-orbit',
  polyline: {
    positions: new Cesium.CallbackProperty(() => computeOrbitPoints(), false),
    width: 1,
    material: Cesium.Color.WHITE.withAlpha(0.35),   // 半透明让视觉变轻，WebGL lineWidth 最低 1px
  },
});

// 地面轨迹（可选，clampToGround + GEODESIC 大地线插值）
viewer.entities.add({
  id: 'iss-track',
  polyline: {
    positions: new Cesium.CallbackProperty(() => computeGroundTrackPoints(), false),
    width: 1,
    material: issColor.withAlpha(0.45),
    clampToGround: true,
    arcType: Cesium.ArcType.GEODESIC,   // 贴地后用大地线插值，Cesium 自动细分
  },
});
```

**标签透明度反模式**：之前加了 `translucencyByDistance: NearFarScalar(150km, 1.0, 20000km, 0.0)`，意图是"拉远镜头时淡出"。但全局视角相机在 ~9600 km 高空，相机-卫星距离落在淡出区间中间（插值到 alpha ≈ 0.5），叠在地球背景上几乎看不见。**标签不需要距离淡出**，直接删除属性。

**轨道平滑度的两个层次**：

1. **轨道线（离地面 400 km）**：`ArcType` 只能是 `NONE`（直线段），GEODESIC 在高空会画穿地球。所以平滑度完全靠**采样密度**——默认 `orbitSamples = 720`，每条轨道 721 个采样点，每段弦长 ≈ 59 km（之前 180 点时是 237 km，近距离能看出折角）。滑块范围 `[120, 1440]` 允许用户按需加密。
2. **地面轨迹（贴地高度 0）**：显式声明 `arcType: GEODESIC`，Cesium 渲染时会自动在每对顶点之间插入足够的大地线细分点，即使采样 360 也足够平滑。GEODESIC 的物理意义是"地球表面两点间的最短路径"，刚好匹配星下点轨迹的实际含义。

**为什么轨道线不能用 GEODESIC？** 因为 Cesium 的大地线插值走的是 WGS84 椭球面上的测地线算法，两点之间一定在椭球面上画——400 km 高的轨道点插进去会穿地。只有 `clampToGround: true` 的贴地线才能安全用 GEODESIC。

**轨道线的"最细"问题**：WebGL `gl.lineWidth` 在所有主流浏览器上都硬 clamp 到 ≥ 1px，Cesium 的 `PolylineGraphics.width` 走的就是这条底层管线，所以写 `width: 0.5` 也会被驱动层退回 1。想让线"看起来更细"只能换视觉：低 alpha（本 Demo 用 0.35）、虚线 PolylineDashMaterial、或者用 Primitive 层的 `BufferPolylineCollection` + `widthUnits: "meters"`（世界空间宽度，近粗远细，但全局视角下会变极细）。

**为什么用 `CallbackProperty`？** 因为 `polyline.positions` 是 `Property` 类型，`CallbackProperty` 会在每一帧 Cesium 渲染前回调取值，从而让轨道和卫星随模拟时间自动更新，不需要手动改 `positions`。类型上需要 `as unknown as Cesium.Property` 做双重断言，因为 Cesium 1.147.0 的类型定义把 `CallbackProperty` 声明为独立类。

### 第 8 步：初始视角（全局俯视）

```ts
// 不能让相机精确落在 Z 轴上 (0, 0, Z)，否则 DepthPlane.computeDepthQuad
// 内部 cross(UNIT_Z, cameraPos) = (0,0,0) 零向量，normalize 后 NaN。
// 把 x 偏移 1 米绕开奇异性，视觉上几乎无差别。
const camPos = Cesium.Cartesian3.fromElements(1, 0, earthRadius * 1.5);
v.camera.setView({
  destination: camPos,
  orientation: {
    direction: Cesium.Cartesian3.fromElements(-1, 0, -earthRadius * 1.5),
    up: Cesium.Cartesian3.fromElements(0, 1, 0),
  },
});
```

相机放在北极点正上方 1.5 倍地球半径处俯视整个地球。

#### 反模式：为什么不能写 `(0, 0, Z)`？

Cesium 内部的 `DepthPlane.computeDepthQuad` 会做：

```js
const qUnit = Cartesian3.normalize(camera.positionWC);
const eUnit = Cartesian3.normalize(Cartesian3.cross(Cartesian3.UNIT_Z, q));
```

当相机精确位于 Z 轴上（`destination = (0, 0, Z)`）时，`cross(UNIT_Z, (0,0,Z)) = 零向量`，对零向量做 `normalize` 会抛 `DeveloperError: normalized result is not a number`，渲染循环直接停止。这是 Cesium 的**已知数学奇异点**，不是本 Demo 的 bug。

**修复**：任何一个方向偏移 1 米（`(1, 0, Z)`、`(0, 1, Z)`、`(1, 1, Z)` 都行）即可让 cross 结果非零，同时视觉上看不出偏移。`direction` 也相应改成从相机指向地心的向量（不再显式归一化，Cesium 会自动处理）。

> 这个陷阱只有在相机**精确位于地轴上**才触发；如果只是 `(0.1, 0, Z)` 这种"非零但极近"的点也会安全通过。但精确等于 `(0, 0, Z)` 必崩。

## 三、两个坐标系对比（一张表讲清）

| 坐标系 | 原点 | X 轴 | 随时间变化 | 本 Demo 用途 |
| --- | --- | --- | --- | --- |
| **ECI** | 地心 | 指向春分点（惯性空间固定） | 不随地球转 | `satellite.propagate` 的输出 |
| **ECEF** | 地心 | 指向本初子午线 | 随地球自转（≈15°/h） | Cesium 渲染用的笛卡尔系 |
| **大地（WGS84 geodetic）** | — | 经度/纬度/椭球高 | — | 地面轨迹贴地、读取轨道高度 |

ECI → ECEF 的唯一差别就是"要不要旋转地球自转角度 GMST"，同一个 ECI 点在不同时刻对应不同的 ECEF 坐标。

## 四、数据在代码里的生命周期

```
ISS_LINE1 / ISS_LINE2   (module 常量，未被 UI 暴露)
        │ twoline2satrec
        ▼
    issSatrec           (SatRec，单次生成)
        │ propagate(每个采样时刻)
        ▼
    pv.position         (ECI km)
        │ gstime(now) 取 GMST
        │ eciToEcf(km → m)
        ▼
    Cesium.Cartesian3   (ECEF m)
        │ CallbackProperty 包装成 Property
        ▼
    Entity.polyline.positions / Entity.position
        │ Cesium 渲染循环每帧取值
        ▼
    地球仪上可见的轨道曲线
```

## 五、已知边界

- **TLE epoch 越老，propagate 越不准**。本 Demo 写死了一条 epoch 为 25250（2025 年第 250 天）的 TLE，要长期准确建议从 Celestrak 定期拉取新的。
- **SGP4 大气阻力模型**仅在 `bstar` 有效时工作；ISS 这种低轨高度衰减明显，若用 5 年前的 TLE 轨道漂移会很严重。
- **速度向量 `pv.velocity`** 本 Demo 没有用到，若要画速度方向箭头或计算地面站可见性可以取来用。
- **Cesium Ion Token** 没配置也不影响本 Demo，因为影像走的是打包进 dist 的 `NaturalEarthII`。
- **相机不能精确落在地轴上**（`destination = (0, 0, Z)`），会触发 `DepthPlane.computeDepthQuad` 内部 `cross(UNIT_Z, cameraPos) = 零向量`，normalize 后抛出 `DeveloperError: normalized result is not a number`。必须至少偏移 1 米（`(1, 0, Z)` 即可）。见第 8 步反模式说明。

## 六、跑起来

```bash
npm run dev
# 访问 #/cesium/app/tle 路由
```
