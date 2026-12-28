# 卫星交汇预警 Demo（risk.vue）

基于 Vue 3、CesiumJS 和 satellite.js 的双星交会过程可视化页面。页面从两组 TLE 推演卫星位置，围绕指定 UTC 测试时刻绘制短轨迹弧，展示两星间距、高度差与随模拟时钟变化的实时遥测。

- 源文件：[risk.vue](./risk.vue)
- 技术栈：Vue 3 `<script setup>` + TypeScript、CesiumJS、satellite.js 7.x

---

## 1. 页面与业务流程

1. 使用 `satellite.twoline2satrec()` 将两组 TLE 解析为 SGP4 卫星记录。
2. 读取 `closestApproachTimeUtc` 中配置的 UTC 测试时间，并分别传播两颗卫星到该时刻。
3. 使用两颗卫星在该时刻的位置计算星间距离、高度差，并以该时刻作为交会锚点。
4. 在锚点前后各 12 分钟内，每 5 秒采样一次两颗卫星的位置，绘制短弧并创建动态卫星实体。
5. Cesium 时钟沿短弧播放或循环；遥测面板根据当前模拟时刻更新经纬度和星间距离。

> 当前页面把输入的 UTC 时间作为测试交会时刻，不会自动从 TLE 中搜索或验证最近接近时刻。界面上的“最小距离”是该输入时刻的两星间距；只有输入时间本身来自可信的最近接近分析结果时，才可解释为真实最小距离。

---

## 2. 输入数据

### 两颗卫星

卫星数据定义在 `satellites` 数组，字段为 `id`、`name`、`color`、`line1`、`line2`。当前数据为两颗 Starlink 卫星的静态 TLE 测试样本。更换卫星时，需同步替换对应的 TLE 两行及展示名称。

### 交会时刻

`closestApproachTimeUtc` 是 ISO 8601 UTC 字符串，例如：

```ts
const closestApproachTimeUtc = ref('2027-01-02T06:14:54.721715Z');
```

末尾 `Z` 表示 UTC。修改这个值会改变两星锚点位置、短弧采样窗口、进入交会时钟位置以及初始分析读数。请确保时间字符串能被 `Date` 正确解析。

---

## 3. 坐标与轨道传播

`satellitePosition(satrec, date)` 负责从 TLE 得到 Cesium 地固位置：

```text
TLE → twoline2satrec → propagate(satrec, date)
    → TEME 位置（km）→ eciToEcf(位置, gstime(date))
    → ECEF 位置（m）→ Cesium.Cartesian3
```

`satellite.js` 的 `propagate()` 返回 TEME 坐标位置，单位为 km。页面使用该采样时刻对应的 GMST 调用 `eciToEcf()` 转换到地固坐标，并乘以 1000 转为 Cesium 所需的米。坐标非有限值或传播失败时，位置函数返回 `undefined`。

实时经纬度由 `Cesium.Cartographic.fromCartesian()` 从 ECEF 位置换算得到，再将弧度转成角度显示。高度差从两颗卫星在锚点时刻的 WGS84 椭球高计算：

```text
高度差（m） = abs(卫星 A 椭球高 - 卫星 B 椭球高)
```

---

## 4. 交会指标与图形

| 展示项 | 计算方式 | 显示精度 |
|---|---|---|
| 最小距离 | 锚点时刻两卫星 ECEF 位置的 `Cartesian3.distance`，米换算为千米 | 0.001 km |
| 高度差 | 锚点时刻两卫星 WGS84 椭球高的绝对差 | 0.1 m |
| 实时经度、纬度 | 当前模拟时刻卫星 ECEF 位置转 WGS84 大地坐标 | 0.00001° |
| 实时星间距离 | 当前模拟时刻两卫星 ECEF 位置距离，米换算为千米 | 0.001 km |

交会标记使用两颗卫星锚点位置的中点；红色发光线连接两颗卫星在锚点时刻的位置。两条卫星轨迹使用各自颜色绘制。相机根据两条短弧的采样点生成包围球，并飞行至能覆盖轨迹的取景范围。

---

## 5. 时间与交互

短弧采样范围由 `ENCOUNTER_WINDOW_HALF_SECONDS` 控制，当前为 12 分钟；`ARC_SAMPLE_STEP_SECONDS` 当前为 5 秒。每个采样点既用于绘制固定轨迹线，也加入 `Cesium.SampledPositionProperty`，供卫星实体按 Cesium 时钟移动。

| 控件 | 行为 |
|---|---|
| 播放 / 暂停 | 切换 Cesium 时钟的 `shouldAnimate` |
| 播放速度滑块 | 设置时钟 `multiplier`，范围 1x–300x，默认 60x |
| 重新播放 | 将时钟回到短弧起点并恢复播放 |
| 进入交会 | 将时钟跳到 `closestApproachTimeUtc` 并暂停，两颗卫星停在锚点位置 |

时钟范围设置为 `Cesium.ClockRange.LOOP_STOP`。抵达短弧终点后循环回短弧起点。交会按钮只在交会时间和两颗卫星位置都有效时启用。

---

## 6. 实时遥测面板

右下角遥测面板由 Cesium `clock.onTick` 更新。为避免 Vue 在每一帧重复更新界面，逻辑只在模拟时间跨越整数秒时刷新：

- 分别传播两颗卫星到当前模拟时间；
- 显示每颗卫星的 WGS84 经度、纬度；
- 使用同一时刻的两组 ECEF 位置计算实时星间距离。

因此该面板展示的是模拟时间对应的实时位置，而不是墙上时钟的当前时刻。暂停时遥测保持不变，调整模拟速度后刷新频率随模拟时间推进速度变化。

---

## 7. 生命周期与错误状态

- `onMounted`：创建 Cesium Viewer、解析 TLE、传播交会锚点状态、设置模拟时钟、生成轨迹及交会图形，并飞行相机到轨迹范围。
- 若 UTC 字符串无效或任一卫星无法传播到该时刻，页面不创建交会动画，并显示“当前 TLE 无法生成有效预测”。
- `onBeforeUnmount`：销毁 Viewer，释放 Cesium 场景资源。

---

## 8. 已知限制与业务边界

1. **测试时刻由外部给定**：页面不计算两星的全局最近接近时刻，也不校验输入时刻是否确为最近点。
2. **TLE 为静态样本**：TLE 适用于其历元附近的轨道推演；随着时间远离历元，轨道误差会增加。用于真实运营前应接入更新的轨道数据。
3. **演示不等同碰撞预警服务**：页面没有考虑卫星尺寸、位置协方差、误差椭球、碰撞概率或运营方风险阈值。距离与红色标记仅用于可视化，不应据此做规避决策。
4. **坐标转换为演示精度**：TEME 至 ECEF 使用 GMST 旋转，未建模极移、UT1-UTC 差异等高精度测地因素。
