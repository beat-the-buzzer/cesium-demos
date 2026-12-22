# 碎片场景业务逻辑

本页面使用 Cesium 展示 30000 个演示用空间碎片。碎片数据是随机生成的简化轨道参数，不是实际卫星目录或真实碎片轨迹。数据生成、初始对象创建和逐帧运动分成三个阶段：Web Worker 生成数据，主线程分批创建 Billboard，Cesium `preRender` 持续更新已创建碎片的位置。

相关文件：
- [fragment.vue](./fragment.vue)：Viewer 初始化、数据接收、批量绘制、运动更新和资源清理。
- [fragmentData.worker.ts](./fragmentData.worker.ts)：生成随机轨道参数和显示属性。
- [fragmentData.ts](./fragmentData.ts)：记录数量、字段索引及每条记录的字段宽度。

## 页面启动流程

1. Vue 组件挂载后注册 Web Vitals 指标回调，并创建 Cesium Viewer。
2. 页面设置全球视角，添加四个地面雷达站及其向高空扩张的圆锥覆盖体。
3. 创建一个 4×4 的纯白 Canvas 纹理，后续通过 Billboard 的颜色属性显示不同颜色的碎片。
4. 创建一个 `BillboardCollection`，并启动碎片数据 Worker。
5. Worker 生成完数据后，将整个 `Float64Array` 作为可转移对象发送给主线程。主线程收到后设置 `dataReady`，并在控制台记录 Worker 生成耗时。
6. 数据就绪且 Cesium 至少完成一次 `postRender` 后，开始逐帧创建碎片。8 秒定时器是首帧事件的兜底，不会直接关闭 loading。
7. 全部碎片绘制完毕后关闭 loading 提示，并终止 Worker。

## 随机碎片生成

Worker 根据 `FRAGMENT_COUNT` 生成 30000 条记录。每条记录有 11 个 `Float64` 数值，连续存放在一个一维数组中；第 `i` 条记录的起始位置为 `i × FRAGMENT_STRIDE`。字段下标由 `FRAGMENT_FIELDS` 定义，避免主线程和 Worker 使用不同的字段顺序。

| 字段 | 单位/范围 | 用途 |
| --- | --- | --- |
| `semiMajorAxis` | 米 | 轨道半长轴，取地球赤道半径加轨道高度 |
| `inclination` | 弧度 | 轨道倾角 |
| `raan` | 弧度，0 到 2π | 升交点赤经，决定轨道平面方向 |
| `phase` | 弧度，0 到 2π | 初始轨道相位 |
| `speed` | 弧度/秒 | 相位角速度 |
| `red`, `green`, `blue`, `alpha` | 0 到 1 | Billboard 的 RGBA 颜色 |
| `width`, `height` | 屏幕像素，2 到 4 | Billboard 显示尺寸 |

轨道高度采用分段概率分布，让低轨碎片更密集：

| 高度范围 | 概率 |
| --- | ---: |
| 400–900 km | 60% |
| 900–1500 km | 25% |
| 1500–2500 km | 10% |
| 2500–4500 km | 5% |

倾角有两种分布：一半碎片在 0–45° 范围内随机取值，另一半在 0–135° 范围内随机取值。`raan` 和 `phase` 均在 0–360° 范围内均匀随机生成。

角速度先按简化的开普勒平均角速度计算，再加入随机倍率，避免所有碎片同相运动：

$$
n = \sqrt{\frac{GM}{a^3}}, \qquad \omega = n \cdot r, \qquad r \in [0.6, 1.4]
$$

其中 $GM$ 是地球引力常数，$a$ 是半长轴。颜色按预设权重抽样，绿色碎片占多数，另有红、黄、琥珀、青和白色。随机过程使用 `Math.random()`，所以每次进入页面生成的目录都不同，也不保证可复现。

## 数据传输

30,000 条记录 × 11 个字段 × 8 字节，缓冲区约为 2.64 MB。Worker 调用 `postMessage(values, [values.buffer])` 转移底层 `ArrayBuffer`，避免结构化克隆逐个复制大量 JavaScript 对象。转移后缓冲区所有权归主线程，页面通过 `FRAGMENT_FIELDS` 读取字段。

## Billboard 批量创建

一次性创建 30,000 个 Cesium Billboard 会长时间占用主线程。页面改为在动画帧中分批创建：

```ts
const endIndex = Math.min(nextFragmentIndex + BATCH_SIZE, FRAGMENT_COUNT);
```

`BATCH_SIZE` 当前为 500。每一帧只处理 `[nextFragmentIndex, endIndex)`，为每条记录计算初始位置并加入 `BillboardCollection`，然后更新 `loadedFragments`。如果还有记录，就通过 `requestAnimationFrame(addNextBatch)` 安排下一批。这样浏览器可在批次之间绘制和响应输入，场景也能先显示地球再逐渐出现碎片。

loading 提示区分两个阶段：Worker 返回数据前显示“正在生成碎片数据”；数据就绪后显示“正在绘制碎片”和 `已创建数量 / 总数量`。进度只统计已经加入 BillboardCollection 的对象。

## 轨道位置与逐帧更新

主线程按轨道参数计算每个碎片在 ECEF 笛卡尔坐标中的轨道基向量：

$$
\mathbf{u} = (a\cos\Omega,\ a\sin\Omega,\ 0)
$$

$$
\mathbf{v} = (-a\sin\Omega\cos i,\ a\cos\Omega\cos i,\ a\sin i)
$$

其中 $a$ 为半长轴，$\Omega$ 为升交点赤经，$i$ 为倾角。初始位置为：

$$
\mathbf{p}_0 = \mathbf{u}\cos(\phi) + \mathbf{v}\sin(\phi)
$$

其中 $\phi$ 为初始相位。页面将该位置、Canvas 纹理、RGBA 和像素尺寸加入 BillboardCollection。

Cesium 每次触发 `scene.preRender` 时，页面遍历目前已经创建的轨道，按当前时间计算角度并更新位置：

$$
\theta(t) = \phi + \omega t \cdot \texttt{SPEED\_SCALE}
$$

$$
\mathbf{p}(t) = \mathbf{u}\cos(\theta(t)) + \mathbf{v}\sin(\theta(t))
$$

`SPEED_SCALE` 当前为 100，只用于让演示运动更明显，不代表真实时间比例。更新过程复用位置向量，并将新位置写回对应 Billboard。总初始化工作量为 $O(N)$，每帧运动更新工作量也为 $O(N)$，其中 $N$ 是已创建碎片数；因此分批解决的是首次同步阻塞，不会消除完整目录的逐帧更新成本。

### `update` 方法说明

`createFragmentRuntime` 返回的 `update` 会注册到 Cesium 的 `scene.preRender` 事件中，因此每次场景绘制前都会运行一次。其核心代码如下：

```ts
const update = () => {
	const t = performance.now() / 1000;
	for (let i = 0; i < orbits.length; i++) {
		const o = orbits[i];
		const ang = o.phase + o.speed * t * SPEED_SCALE;
		const c = Math.cos(ang);
		const s = Math.sin(ang);
		const p = positions[i];
		p.x = o.u.x * c + o.v.x * s;
		p.y = o.u.y * c + o.v.y * s;
		p.z = o.u.z * c + o.v.z * s;
		billboards[i].position = p;
	}
};
```

执行过程：

1. `t` 取页面运行到当前时刻的秒数；它不是系统日期时间。
2. `ang` 根据每颗碎片固定的初始相位和角速度计算当前轨道角。`SPEED_SCALE` 放大运动速度，方便演示观察。
3. `c`、`s` 是当前角度的余弦和正弦，供 ECEF 位置公式的三个分量共用。
4. `positions[i]` 是创建碎片时保存的 `Cartesian3`。方法直接改写它的 `x/y/z`，避免每帧重新分配 30000 个坐标对象。
5. `billboards[i].position = p` 把更新后的坐标写回对应 Billboard。`orbits`、`positions`、`billboards` 在批量创建时按相同顺序同步追加，因此相同下标始终属于同一颗碎片。

该方法不会在每帧重新生成随机参数；随机只发生在 Worker 的数据生成阶段。每帧的工作量与目前已创建的碎片数成正比，所以分批加载期间，更新循环会随着新批次加入而逐渐变长。

### 随机轨迹代码

下面摘录展示关键步骤。第一段在 Worker 中为每个碎片随机生成轨道高度、倾角、轨道平面方向、相位和角速度，再写入传输缓冲区：

```ts
const altitudeRandom = Math.random();
let altitude: number;
if (altitudeRandom < 0.6) altitude = rand(400, 900);
else if (altitudeRandom < 0.85) altitude = rand(900, 1500);
else if (altitudeRandom < 0.95) altitude = rand(1500, 2500);
else altitude = rand(2500, 4500);

const semiMajorAxis = EARTH_RADIUS + altitude * 1000;
const inclination =
	Math.random() < 0.5 ? rand(0, Math.PI / 4) : rand(0, (Math.PI * 3) / 4);
const meanMotion = Math.sqrt(GM / (semiMajorAxis * semiMajorAxis * semiMajorAxis));
const raan = rand(0, Math.PI * 2);
const phase = rand(0, Math.PI * 2);
const speed = meanMotion * rand(0.6, 1.4);

values[offset + FRAGMENT_FIELDS.semiMajorAxis] = semiMajorAxis;
values[offset + FRAGMENT_FIELDS.inclination] = inclination;
values[offset + FRAGMENT_FIELDS.raan] = raan;
values[offset + FRAGMENT_FIELDS.phase] = phase;
values[offset + FRAGMENT_FIELDS.speed] = speed;
```

主线程从缓冲区取出轨道参数后，用 `raan` 和 `inclination` 构造轨道平面基向量 `u`、`v`；随机初相位决定第一帧的位置。后续每次 `preRender` 都用相同的基向量和更新后的角度计算位置：

```ts
const cosR = Math.cos(raan);
const sinR = Math.sin(raan);
const cosI = Math.cos(inclination);
const sinI = Math.sin(inclination);
const u = new Cesium.Cartesian3(cosR * semiMajorAxis, sinR * semiMajorAxis, 0);
const v = new Cesium.Cartesian3(
	-sinR * cosI * semiMajorAxis,
	cosR * cosI * semiMajorAxis,
	sinI * semiMajorAxis,
);

const initialAngle = phase;
const position = new Cesium.Cartesian3(
	u.x * Math.cos(initialAngle) + v.x * Math.sin(initialAngle),
	u.y * Math.cos(initialAngle) + v.y * Math.sin(initialAngle),
	u.z * Math.cos(initialAngle) + v.z * Math.sin(initialAngle),
);

// 在 scene.preRender 中对每个已创建碎片执行
const angle = phase + speed * (performance.now() / 1000) * SPEED_SCALE;
position.x = u.x * Math.cos(angle) + v.x * Math.sin(angle);
position.y = u.y * Math.cos(angle) + v.y * Math.sin(angle);
position.z = u.z * Math.cos(angle) + v.z * Math.sin(angle);
billboard.position = position;
```

因此“漂浮”不是对每帧位置重新随机，而是随机生成一次轨道参数，再沿确定的圆轨道连续推进。不同碎片的半长轴、倾角、轨道平面方向、初始相位和角速度不同，组合后形成分散且持续运动的碎片云。

## 其他场景逻辑

页面还添加北京、三亚、喀什、漠河四个雷达站。每站包括红色地面点、标签和一个 360° 朝上的圆锥覆盖体：圆锥尖端位于观测站，顶部圆口位于高空。它们是固定的演示实体，不由碎片随机数据驱动。

LCP、INP、CLS 通过 `web-vitals` 采集并输出到浏览器控制台。为避免 Vue 路由反复进入时重复注册，页面在 `window` 上记录一次性注册标志。

## 资源清理

组件卸载时终止仍在运行的 Worker，取消下一批 `requestAnimationFrame`，移除 `preRender` / `postRender` 监听器并清除兜底定时器；随后从场景移除 BillboardCollection，最后销毁 Viewer。`PrimitiveCollection.remove` 会自动销毁被移除的集合，因此不再手动对同一集合调用 `destroy()`。
