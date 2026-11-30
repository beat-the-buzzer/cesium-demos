# Cesium 相机系统完全指南

> 写这篇的原因：Cesium 的 Camera 是全库最常被误解的模块之一。它不是 Unity / Three.js 那种"直接改 position + rotation"就能工作的东西——因为它运行在**地心惯性坐标系**里，而且有 ENU 局部空间、椭球表面、地形贴地、参考系切换等语义叠加。本文从底层机制往上讲，最后落到你能直接抄的实战代码。

---

## 一、为什么 Cesium 相机不一样？

传统 3D 引擎（Unity / Three.js / Babylon）里，相机只是一个普通节点：
```ts
camera.position.set(x, y, z);
camera.rotation.set(rx, ry, rz);
```

Cesium 做不到这么简单，原因有三：

1. **世界是球形的**：`Cartesian3` 里的三个分量不是 x/y/z，而是地心到该点的三维向量。"往上走 100 米"不是 z + 100，而是沿着该点的**本地 up 向量**偏移 100。不同经纬度点的 up 方向互相不平行。

2. **姿态有两套坐标系**：
   - **地理参考系**：Heading / Pitch / Roll，相对于"正北"和"地平线"定义，人类好理解
   - **ENU 局部参考系**：East / North / Up，每个经纬度点有独立的局部笛卡尔基，数学计算用这个

3. **默认行为是"看椭球"**：Cesium 相机的默认 forward 方向会指向地心附近，这让"俯视地表"时的姿态表达变得绕。

---

## 二、坐标与姿态基础

### 2.1 Cartesian3 / Cartographic

```ts
// 经纬度 → 笛卡儿
const pos = Cesium.Cartesian3.fromDegrees(116.397, 39.908, 100); // 北京，椭球高 100m
// 反向
const carto = Cesium.Cartographic.fromCartesian(pos);
const lng = Cesium.Math.toDegrees(carto.longitude);
```

**关键**：`Cartesian3` 存的是地心坐标，**它不携带方向语义**。"往东走"需要先算 ENU 变换矩阵再组合。

### 2.2 ENU 局部变换

```ts
// 当前相机位置的 ENU 矩阵（列 0=东, 列 1=北, 列 2=上）
const enu = Cesium.Transforms.eastNorthUpToFixedFrame(camera.position);
const enuX = Cesium.Matrix4.getColumn(enu, 0, new Cesium.Cartesian4()); // 东
const enuY = Cesium.Matrix4.getColumn(enu, 1, new Cesium.Cartesian4()); // 北
const enuZ = Cesium.Matrix4.getColumn(enu, 2, new Cesium.Cartesian4()); // 上
```

这三个方向向量都是世界坐标系的，可以直接参与位移和旋转合成。

### 2.3 Heading / Pitch / Roll

| 属性 | 绕哪个轴 | 零值含义 | 正值方向 |
|---|---|---|---|
| Heading | **本地 Up（东偏北角度）** | 朝正北 | 顺时针（向右） |
| Pitch | **本地 Right（地表倾角）** | 水平看地平线 | 向上 |
| Roll | **本地 Forward（相机自身）** | 相机"正立" | 向右倾斜 |

⚠️ Cesium 内部 `camera.heading` 的定义略有不同——它用 **东为正**，所以把 `Cesium.Math.toDegrees(-camera.heading)` 才是直觉里的"北偏东几度"。

**万向锁问题**：在地理参考系里直接做 Pitch 旋转会在极地附近奇异点——解决方案见本文第五节第一人称漫游。

### 2.4 椭球高度 vs AGL 离地高度

```
        ← 椭球高度 (ellipsoidHeight)
    ┌───────────────────────────┐
    │   AGL 高度 = offset        │  ← 我们关心的飞行高度
    ├───────────────────────────┤
    │   地形高程 (terrainHeight) │  ← 需要采样
    └───────────────────────────┘
    ──────────────────────────────── 椭球表面
```

Cesium Camera 只认**椭球高度**，"AGL"必须自己采样计算：
```ts
const h = viewer.scene.sampleHeight(cartographic); // 地形高程（若无地形则为 0）
const agl = camera.positionCartographic.height - h;
```

---

## 三、核心 API 全家桶

### 3.1 setView —— 瞬移

无动画，瞬间把相机放到指定位置和姿态。这是初始化和强制跳转的首选。

```ts
// 方式一：destination + orientation（最推荐）
viewer.camera.setView({
  destination: Cesium.Cartesian3.fromDegrees(116.4, 39.9, 500000),
  orientation: {
    heading: Cesium.Math.toRadians(0),   // 正北
    pitch: Cesium.Math.toRadians(-60),   // 俯视 60°
    roll: 0,
  },
});

// 方式二：position + direction + up（更底层）
viewer.camera.setView({
  destination: new Cesium.Cartesian3(...),
  orientation: {
    direction: forwardVector, // 必须是世界系单位向量
    up: upVector,
  },
});
```

**注意**：`orientation` 不能同时混用 heading/pitch/roll 和 direction/up——Cesium 会抛异常。

### 3.2 flyTo —— 平滑飞行

沿弧线飞到目标，最常用的"跳转 + 动画"API。

```ts
viewer.camera.flyTo({
  destination: Cesium.Cartesian3.fromDegrees(2.35, 48.85, 2000), // 埃菲尔铁塔
  orientation: {
    heading: Cesium.Math.toRadians(-45),
    pitch: Cesium.Math.toRadians(-30),
  },
  duration: 2,           // 秒，默认 3
  maximumHeight: 500000, // 弧线最高点，越大飞行越"飘"
  complete: () => { console.log('飞行结束'); },
  cancel: () => { console.log('被用户打断'); },
});
```

**⚠️ 坑**：`flyTo` 不返回 Promise（至少 Cesium 1.147.0 不保证）。需要"飞行结束后做事"，必须用 `complete` 回调——而且这个回调在**已到达**和**被打断**时都可能被调用（被取消时 `cancel` 也会触发）。

### 3.3 viewBoundingSphere —— 自适应取景

"把这个包围球全部塞进画面"的最方便做法。Cesium 会自动算距离。

```ts
// 让整个中国进入画面
viewer.camera.viewBoundingSphere(
  new Cesium.BoundingSphere(
    Cesium.Cartesian3.fromDegrees(104.0, 35.0), // 中心
    5000000                                        // 半径 (m)
  ),
  new Cesium.HeadingPitchRange(
    Cesium.Math.toRadians(0),    // heading
    Cesium.Math.toRadians(-60),  // pitch
    0                            // range: 0=自动
  )
);

// 最常见用法：把某个实体居中
const entity = viewer.entities.getById('target');
if (entity && entity.boundingSphere) {
  viewer.camera.flyToBoundingSphere(entity.boundingSphere, { duration: 1.5 });
}
```

### 3.4 lookAt —— 锁定目标

相机始终朝向某个点，heading/pitch 从目标点定义视角，适合做"跟随"效果。

```ts
// 锁定故宫为观察目标
const target = Cesium.Cartesian3.fromDegrees(116.397, 39.908, 0);
viewer.camera.lookAt(
  target,
  new Cesium.HeadingPitchRange(
    Cesium.Math.toRadians(45),     // 东偏北 45°
    Cesium.Math.toRadians(-30),    // 俯视 30°
    5000                            // 距离 5km
  )
);

// 释放锁定
viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
```

**⚠️ 重要**：进入 `lookAt` 后，用户的鼠标拖拽会让相机绕目标旋转（这是默认行为）。如果你想做第一人称漫游**不能**用 `lookAt`——它会把 forward 锁死。

### 3.5 增量变换

```ts
// 绕 up 轴（水平旋转）
viewer.camera.rotateLeft(Cesium.Math.toRadians(2));
viewer.camera.rotateRight(Cesium.Math.toRadians(2));
// 绕 right 轴（俯仰）
viewer.camera.rotateUp(Cesium.Math.toRadians(2));
viewer.camera.rotateDown(Cesium.Math.toRadians(2));
// 沿 forward 前进
viewer.camera.moveForward(100); // m
viewer.camera.moveBackward(100);
// 沿 up 上升
viewer.camera.moveUp(100);
viewer.camera.moveDown(100);
```

这些方法**内部已经做了 ENU 变换**，所以在极地附近也安全。缺点是它们使用**椭球高度**，不贴地。

---

## 四、输入系统：ScreenSpaceEventHandler

### 4.1 鼠标事件一览

| 常量 | 事件 | movement 参数 |
|---|---|---|
| `LEFT_CLICK` | 单击 | `{ position }` |
| `LEFT_DOUBLE_CLICK` | 双击 | `{ position }` |
| `LEFT_DOWN` / `LEFT_UP` | 按下/抬起 | `{ position }` |
| `MOUSE_MOVE` | 移动 | `{ endPosition }` |
| `WHEEL` | 滚轮 | `{ amount }` |
| `RIGHT_DOWN` / `RIGHT_UP` | 右键 | 同上 |

### 4.2 覆盖默认相机操作

Cesium 默认把 WASD / 方向键 / 滚轮 / 左键拖拽都绑定到相机。**如果你想自定义交互，必须先禁用它们**：

```ts
// 方式一：把所有默认 action 置空
const handler = viewer.screenSpaceEventHandler;
const noop = () => {};
[
  Cesium.ScreenSpaceEventType.LEFT_CLICK,
  Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK,
  Cesium.ScreenSpaceEventType.LEFT_DOWN,
  Cesium.ScreenSpaceEventType.LEFT_UP,
  Cesium.ScreenSpaceEventType.MOUSE_MOVE,
  Cesium.ScreenSpaceEventType.WHEEL,
].forEach((t) => handler.setInputAction(noop, t));

// 方式二：清空 camera 内部的 inputState（私有属性，hack 但有效）
// @ts-expect-error
viewer.camera._inputState = null;
```

**⚠️ WASD 不走 ScreenSpaceEventHandler**——Cesium 把它绑在了 `document.addEventListener('keydown')`。覆盖 WASD 必须用 window 级事件监听 + capture 阶段 `stopPropagation`。

### 4.3 键盘事件屏蔽 WASD

```ts
// 注册时用 capture=true，这样先于 Cesium 默认
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['w', 'a', 's', 'd'].includes(k)) {
    e.preventDefault();
    e.stopPropagation();
    // 这里写你的 WASD 逻辑
  }
}, true);
```

---

## 五、实战：第一人称漫游（cs.vue 实现）

这是一个最能检验对 Cesium 相机理解深度的场景。完整流程在 `src/views/cesium/app/cs.vue`。

### 5.1 姿态分解：ENU 局部空间里做旋转

在地理参考系里直接改 heading/pitch 会在极地附近万向锁。正确做法是：

1. 相机当前位置算 ENU 矩阵
2. 把 yaw / pitch 当成 ENU 局部空间的旋转角
3. 先 pitch（绕 local x）、再 yaw（绕 local z），算出局部 forward
4. 把局部 forward 用 ENU 矩阵转到世界系
5. 用 `camera.setView({ direction: worldForward })` 应用

```ts
// 1) ENU 矩阵
const enu = Cesium.Transforms.eastNorthUpToFixedFrame(currentPos);
const enuX = new Cesium.Cartesian3();
const enuY = new Cesium.Cartesian3();
const enuZ = new Cesium.Cartesian3();
Cesium.Matrix4.getColumn(enu, 0, new Cesium.Cartesian4()).let((_) => { /* 读列 */ });
// ⚠️ Cesium 1.147 的 Matrix4.getColumn 返回 Cartesian4，.x/.y/.z 才是方向

// 2) 局部 forward（相机初始朝正北）
let fx = 0, fy = 1, fz = 0;
const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
const cosY = Math.cos(yaw),   sinY = Math.sin(yaw);
// pitch 绕 x 轴
const fy1 = fy * cosP - fz * sinP;
const fz1 = fy * sinP + fz * cosP; fy = fy1; fz = fz1;
// yaw 绕 z 轴
const fx2 = fx * cosY + fy * sinY;
const fy2 = -fx * sinY + fy * cosY; fx = fx2; fy = fy2;

// 3) 转到世界系
const wx = enuX.x * fx + enuY.x * fy + enuZ.x * fz;
const wy = enuX.y * fx + enuY.y * fy + enuZ.y * fz;
const wz = enuX.z * fx + enuY.z * fy + enuZ.z * fz;

// 4) 应用
viewer.camera.setView({
  destination: currentPos,
  orientation: { direction: new Cesium.Cartesian3(wx, wy, wz), up: enuZ },
});
```

### 5.2 WASD 方向跟随当前视角

WASD 的"前/后/左/右"必须跟随视角，不能永远朝地理方向走。做法是从 ENU + forward 合成右方向：

```ts
// right 方向 = ENU 的 x 轴（东方向）—— 简化处理
// 如果想让 right 也跟随 forward（比如在大俯仰角度），可用 cross(forward, up)
const worldRight = enuX;

// WASD 累积位移
const step = speed * dt; // dt 是帧间隔，保证 FPS 无关
if (keys['w']) { dx += wx * step; dy += wy * step; dz += wz * step; }
if (keys['d']) { dx += worldRight.x * step; ... }
// Space / Shift 用 worldUp，避免低头时变成"往前爬"
if (keys[' ']) dz += worldUp.z * step;
```

### 5.3 AGL vs 椭球高度统一

内部**只用 AGL**，每帧从地表采样：

```ts
function sampleTerrainNow(): number {
  const v = viewer;
  const carto = v.scene.globe.ellipsoid.cartesianToCartographic(currentPos);
  // 双通道兜底
  const h = v.scene.sampleHeight(carto)
        ?? v.scene.globe.getHeight(carto)
        ?? 0;
  return h;
}

// 贴地模式：强制 terrain + aglOffset
if (mode === 'ground') {
  const fixedHeight = sampleTerrainNow() + aglOffset;
  Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, fixedHeight, ...);
}
// 飞行模式：直接维持 currentHeight
```

### 5.4 帧率自适应位移

```ts
const dt = Math.min(0.1, (now - lastFrame) / 1000); // 限制单帧最多 0.1s，避免后台切回来爆冲
const step = speed * dt;
```

---

## 六、相机事件

```ts
// 相机姿态变化（防抖阈值）
viewer.camera.percentageChanged = 0.01; // 位置/姿态变化 ≥1% 才触发
const off = viewer.camera.changed.addEventListener(() => {
  const h = viewer.camera.positionCartographic.height;
  console.log('当前高度', h);
});
// 清理
off();
```

其他常用：
- `scene.postRender`：每帧（可放 2s 节流做统计，不要每帧都 console）
- `scene.preRender`：渲染前最后一刻（cs.vue 里用来把我们的 camera 写回，防止 Cesium 内部动画覆盖）

---

## 七、拾取系统（与相机配合）

拾取是"从屏幕坐标取到世界坐标"，相机的逆变换就是它的基础。

```ts
// 双通道取点
function screenToWorld(windowPos: Cesium.Cartesian2): Cesium.Cartesian3 | undefined {
  const v = viewer;
  // 1) scene.pickPosition：能穿过模型/地形
  const p = v.scene.pickPosition(windowPos);
  if (Cesium.defined(p)) return p;
  // 2) globe.pick：射线与椭球/地形求交（最兜底）
  const ray = v.camera.getPickRay(windowPos);
  if (!ray) return undefined;
  const p2 = v.scene.globe.pick(ray, v.scene);
  return Cesium.defined(p2) ? p2 : undefined;
}

// drillPick 穿透拾取最多 10 层
const picked = viewer.scene.drillPick(windowPos, 10);
// 返回有序数组：最顶层 → 最底层
```

---

## 八、避坑指南

### ❌ 反模式 1：假设 flyTo 返回 Promise

```ts
// 错（Cesium 1.147 不保证）
await viewer.camera.flyTo({ destination: ... });

// 对：用 complete 回调
viewer.camera.flyTo({
  destination: ...,
  complete: () => { /* 飞行结束后做事 */ },
});
```

### ❌ 反模式 2：多入口各自写 orientation

同页面里 A 函数写 pitch=-60，B 函数写 pitch=-90，初始化和点击跳转动画观感割裂。

**对**：收敛到一个 `cameraLook(location, options)` 函数，orientation 在里面统一：
```ts
function cameraLook(lng: number, lat: number, h: number) {
  viewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(lng, lat, h),
    orientation: { heading: 0, pitch: -Cesium.Math.toRadians(60), roll: 0 },
  });
}
```

### ❌ 反模式 3：用 Cartesian3 当位置 + 直接改 z

```ts
// 错：这个 z 不是"离地高度"
camera.position.z += 100;

// 对：从椭球表面采样再加偏移
const carto = viewer.scene.globe.ellipsoid.cartesianToCartographic(camera.position);
const terrain = viewer.scene.sampleHeight(carto) ?? 0;
const pos = Cesium.Cartesian3.fromDegrees(lng, lat, terrain + desiredAgl);
```

### ❌ 反模式 4：setView 里混用两套 orientation

```ts
// 错：heading 和 direction 同时给 → 抛异常
camera.setView({ destination: ..., orientation: { heading: 0, direction: vec } });
```

### ❌ 反模式 5：WASD 走地理方向

```ts
// 错：永远朝北（或固定地理方向）
if (keys['w']) camera.position.y += 10;
```

**对**：从 ENU + forward 组合出世界系位移向量（见第五节）。

### ❌ 反模式 6：贴地时用绝对椭球高度

```ts
// 错：500m 椭球高度在珠峰上等于"在地表里"
const pos = Cartesian3.fromDegrees(lng, lat, 500);

// 对：先采样地形高程再叠加 AGL
const terrain = sampleHeight(carto);
const pos = Cartesian3.fromDegrees(lng, lat, terrain + 500);
```

### ✅ 最佳实践清单

| 项目 | 做法 |
|---|---|
| 初始化相机 | `setView` 瞬移 + 统一 orientation |
| 平滑跳转 | `flyTo` + `complete` 回调（**不**假设 Promise） |
| 范围自适应 | `viewBoundingSphere` / `flyToBoundingSphere` |
| 跟随目标 | `lookAt` + `HeadingPitchRange` |
| 自由漫游 | ENU 局部旋转 + `setView({direction, up})`，**不用** `lookAt` |
| 贴地飞行 | 每帧采样 `scene.sampleHeight`，`height = terrain + aglOffset` |
| 单位 | 对外全用度，边界 `Math.toRadians` |
| FPS 自适应位移 | `dt = min(0.1, (now - last) / 1000)` |
| 输入屏蔽 | ScreenSpaceEventHandler `setInputAction(noop, ...)` + window capture 阶段监听 |
| 拾取 | 先 `pickPosition`，失败回退 `globe.pick` |
| 事件监听 | `camera.changed`（配 `percentageChanged` 阈值） |

---

## 九、进阶话题

### 9.1 惯性系 / 地固系切换

Cesium Camera 默认运行在**惯性系**（ECI），但默认渲染（地面/地形）在**地固系**（ECEF）。当你引入 3D Tiles 或 CZML 时，参考系可能自动切换。判断当前参考系：

```ts
console.log(viewer.camera.referenceFrame); // Matrix4.IDENTITY = 惯性系；否则地固系 ECEF
```

### 9.2 trackedEntity

让相机自动跟随某个实体：

```ts
viewer.camera.trackedEntity = entity; // 或 null 取消追踪
```

⚠️ 与第五节第一人称冲突——`trackedEntity` 会持续改写相机位置，你的 WASD 会被覆盖。

### 9.3 性能

- `scene.debugShowFramesPerSecond`：开 Cesium 内置 FPS
- 自建面板（见 `src/views/cesium/app/performance.vue`）：用 `preRender/postRender` 测 CPU 耗时、`camera.changed` 节流、`positionCartographic.height` 读高度
- `scene.globe.tileLoadProgressEvent`：瓦片加载监控

### 9.4 与 Cesium Ion 解耦

Cesium 1.147 默认不再需要 Ion Token 就能跑（NaturalEarthII 内置）。但 3D Tiles / 地形高精度仍需 Token：

```ts
Cesium.Ion.defaultAccessToken = '你的 token';
```

---

## 十、版本

本文基于 **Cesium 1.147.0**，对应项目 `src/views/cesium/basic/` 和 `src/views/cesium/app/` 下的六个 Demo 文件。某些 API 在 1.100 前版本有细微差异（特别是 Camera 的私有 `_inputState` 字段）。
