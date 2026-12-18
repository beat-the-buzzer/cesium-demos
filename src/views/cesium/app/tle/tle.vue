<template>
  <div class="tle-demo">
    <div id="cesiumContainer"></div>

    <!-- 左侧控制面板 -->
    <div class="control-panel">
      <h3 class="panel-title">国际空间站 ISS 轨道</h3>

      <!-- 轨道参数 -->
      <div class="section">
        <div class="section-title">轨道参数（由 TLE 解析）</div>
        <div class="info-row"><span>周期</span><span class="val">{{ periodMin.toFixed(1) }} min</span></div>
        <div class="info-row"><span>倾角</span><span class="val">{{ inclinationDeg.toFixed(2) }}°</span></div>
        <div class="info-row"><span>轨迹坐标系</span><span class="val">惯性系 TEME</span></div>
      </div>

      <!-- 卫星当前位置 -->
      <div class="section">
        <div class="section-title">卫星当前位置（ECEF）</div>
        <template v-if="satPos">
          <div class="info-row"><span>经度</span><span class="val">{{ satPos.lon.toFixed(4) }}°</span></div>
          <div class="info-row"><span>纬度</span><span class="val">{{ satPos.lat.toFixed(4) }}°</span></div>
          <div class="info-row"><span>高度</span><span class="val">{{ satPos.alt.toFixed(2) }} km</span></div>
          <div class="info-row">
            <span>X / Y / Z</span>
            <span class="val small">{{ satPos.x.toFixed(1) }} / {{ satPos.y.toFixed(1) }} / {{ satPos.z.toFixed(1) }} km</span>
          </div>
        </template>
        <div v-else class="info-row"><span>坐标</span><span class="val">—</span></div>
      </div>

      <!-- 指定时刻状态 -->
      <div class="section">
        <div class="section-title">指定时刻状态 · 2026-12-10 12:00 UTC</div>
        <template v-if="fixedState">
          <div class="info-row">
            <span>位置 TEME (km)</span>
            <span class="val small">{{ fixedState.px.toFixed(1) }} / {{ fixedState.py.toFixed(1) }} / {{ fixedState.pz.toFixed(1) }}</span>
          </div>
          <div class="info-row">
            <span>位置 ECEF (km)</span>
            <span class="val small">{{ fixedState.x.toFixed(1) }} / {{ fixedState.y.toFixed(1) }} / {{ fixedState.z.toFixed(1) }}</span>
          </div>
          <div class="info-row">
            <span>经度 / 纬度</span>
            <span class="val">{{ fixedState.lon.toFixed(4) }}° / {{ fixedState.lat.toFixed(4) }}°</span>
          </div>
          <div class="info-row"><span>高度</span><span class="val">{{ fixedState.alt.toFixed(2) }} km</span></div>
          <div class="info-row">
            <span>速度 TEME (km/s)</span>
            <span class="val small">{{ fixedState.vx.toFixed(3) }} / {{ fixedState.vy.toFixed(3) }} / {{ fixedState.vz.toFixed(3) }}</span>
          </div>
          <div class="info-row">
            <span>速度 ECEF (km/s)</span>
            <span class="val small">{{ fixedState.evx.toFixed(3) }} / {{ fixedState.evy.toFixed(3) }} / {{ fixedState.evz.toFixed(3) }}</span>
          </div>
        </template>
        <div v-else class="info-row"><span>状态</span><span class="val">传播失败</span></div>
      </div>

      <!-- TLE 原始根数 -->
      <div class="section">
        <div class="section-title">TLE 轨道根数</div>
        <div class="info-row"><span>Epoch (JD)</span><span class="val">{{ issSatrec.jdsatepoch.toFixed(5) }}</span></div>
        <div class="info-row"><span>Epoch UTC</span><span class="val small">{{ formattedEpochDate }}</span></div>
        <div class="info-row"><span>偏心率 e</span><span class="val">{{ issSatrec.ecco.toFixed(6) }}</span></div>
        <div class="info-row"><span>升交点赤经 Ω</span><span class="val">{{ nodeoDeg.toFixed(2) }}°</span></div>
        <div class="info-row"><span>近地点幅角 ω</span><span class="val">{{ argpoDeg.toFixed(2) }}°</span></div>
        <div class="info-row"><span>平近点角 M</span><span class="val">{{ moDeg.toFixed(2) }}°</span></div>
        <div class="info-row"><span>B* 阻力系数</span><span class="val">{{ bstarStr }}</span></div>
      </div>

      <!-- 时间控制 -->
      <div class="section">
        <div class="section-title">时间控制</div>
        <div class="btn-row">
          <button class="btn" @click="toggleTime">
            {{ timePlaying ? '⏸ 暂停' : '▶ 播放' }}
          </button>
          <button class="btn ghost" @click="resetTime">重置</button>
          <button class="btn ghost" @click="realTime">实时</button>
        </div>
        <div class="slider-row">
          <div class="slider-label">时间倍率 <span class="val">{{ timeScale.toFixed(0) }}x</span></div>
          <input v-model.number="timeScale" type="range" min="1" max="10000" step="1" />
        </div>
        <div class="time-display">
          <div class="time-label">模拟时间</div>
          <div class="time-value">{{ formattedSimTime }}</div>
        </div>
      </div>

      <!-- 轨道显示 -->
      <div class="section">
        <div class="section-title">轨道显示</div>
        <div class="slider-row">
          <div class="slider-label">采样点数 <span class="val">{{ orbitSamples }}</span></div>
          <input v-model.number="orbitSamples" type="range" min="120" max="1440" step="30" />
        </div>
        <div class="slider-row">
          <div class="slider-label">轨道长度（周期） <span class="val">{{ orbitPeriods.toFixed(1) }} T</span></div>
          <input v-model.number="orbitPeriods" type="range" min="0.5" max="3" step="0.1" />
        </div>
        <div class="toggle-row">
          <label><input v-model="showLabels" type="checkbox" /> 卫星名称</label>
          <label><input v-model="showGroundTrack" type="checkbox" /> 地面轨迹</label>
        </div>
      </div>
    </div>

    <!-- 顶部状态 -->
    <div class="topbar">
      <span class="fps-label">FPS {{ fps.toFixed(0) }}</span>
      <span class="sat-name">{{ ISS_NAME }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import * as Cesium from 'cesium';
import * as satellite from 'satellite.js';

declare global {
  interface Window {
    Cesium: typeof Cesium;
    viewer: Cesium.Viewer;
  }
}

window.Cesium = Cesium;

const viewer = shallowRef<Cesium.Viewer | null>(null);

// ============ ISS TLE（固定数据，无需手动输入） ============
const ISS_NAME = 'ISS (ZARYA)';
const ISS_LINE1 = '1 25544U 98067A   25250.50000000  .00016717  00000-0  30717-3 0  9993';
const ISS_LINE2 = '2 25544  51.6400  208.9163 0006703 118.3651 241.6834 15.50000000123456';

const issSatrec = satellite.twoline2satrec(ISS_LINE1, ISS_LINE2);
const issColor = Cesium.Color.fromCssColorString('#63b3ff');

// ============ 参数 ============
const timePlaying = ref(true);
const timeScale = ref(50); // 1x = 实际时间，50x = 加速
const simOffsetMs = ref(0); // 模拟时间与真实时间的偏移（毫秒）
const lastRealTime = ref(0);
const orbitSamples = ref(720);
const orbitPeriods = ref(1.0);
const showLabels = ref(true);
const showGroundTrack = ref(false);

const fps = ref(0);
// 面板展示的卫星当前位置（经度/纬度单位度，高度与 ECEF 坐标单位 km）
const satPos = ref<{ lon: number; lat: number; alt: number; x: number; y: number; z: number } | null>(null);
let rafId = 0;
let frameCount = 0;
let fpsSampleAt = 0;
let posSampleAt = 0;

let issEntity: Cesium.Entity | undefined;
let trackEntity: Cesium.Entity | undefined;

const { periodMin, inclinationDeg } = computeSatelliteParams(issSatrec);

// TLE 原始根数的格式化展示值
const formattedEpochDate = (() => {
  // 2440587.5 是 Unix 历元 1970-01-01T00:00:00Z 对应的儒略日，JS Date 的毫秒基准
  const epochDate = new Date((issSatrec.jdsatepoch - 2440587.5) * 86400000);
  console.log('epochDate', epochDate)
  return epochDate.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
})();
const nodeoDeg = Cesium.Math.toDegrees(issSatrec.nodeo);
const argpoDeg = Cesium.Math.toDegrees(issSatrec.argpo);
const moDeg = Cesium.Math.toDegrees(issSatrec.mo);
const bstarStr = issSatrec.bstar.toExponential(5);

/**
 * 指定时刻（2026-12-10 12:00:00 UTC）的卫星状态，静态计算一次。
 * 位置与速度同时给出惯性系 TEME（SGP4 原生坐标系）和地固系 ECEF 两套坐标（km、km/s）。
 */
const FIXED_STATE_DATE = new Date(Date.UTC(2026, 11, 10, 12, 0, 0));
const EARTH_ROTATION_RATE = 7.292115e-5; // 地球自转角速度 rad/s
const fixedState = (() => {
  const pv = satellite.propagate(issSatrec, FIXED_STATE_DATE);
  if (!pv || !pv.position || !pv.velocity) return null;

  const eci = pv.position as satellite.EciVec3<number>;
  const vel = pv.velocity as satellite.EciVec3<number>;
  const gmst = satellite.gstime(FIXED_STATE_DATE);
  const gd = satellite.eciToGeodetic(eci, gmst);
  const ecf = satellite.eciToEcf(eci, gmst);

  // 地固系速度 = 惯性系速度旋转到地固系 + ω×r 的牵连项：
  // v_ecef = R(gmst)·v_eci + (ω·r_y, -ω·r_x, 0)
  const rotVel = satellite.eciToEcf(vel, gmst);
  const evx = rotVel.x + EARTH_ROTATION_RATE * ecf.y;
  const evy = rotVel.y - EARTH_ROTATION_RATE * ecf.x;
  const evz = rotVel.z;

  if (!Number.isFinite(ecf.x) || !Number.isFinite(evx)) return null;

  return {
    px: eci.x,
    py: eci.y,
    pz: eci.z,
    x: ecf.x,
    y: ecf.y,
    z: ecf.z,
    lon: satellite.degreesLong(gd.longitude),
    lat: satellite.degreesLat(gd.latitude),
    alt: gd.height,
    vx: vel.x,
    vy: vel.y,
    vz: vel.z,
    evx,
    evy,
    evz,
  };
})();

const formattedSimTime = computed(() => {
  const t = new Date(Date.now() + simOffsetMs.value);
  return t.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
});

// ============ 工具 ============
function getViewer(): Cesium.Viewer {
  if (!viewer.value) throw new Error('Viewer 尚未初始化');
  return viewer.value;
}

// 获取当前模拟时刻
function currentSimDate(): Date {
  return new Date(Date.now() + simOffsetMs.value);
}

/**
 * 将 satellite.js 输出的 TEME 位置（km）按给定 GMST 转到地固系 ECEF（米）。
 *
 * 关键：对整条轨迹的所有采样点使用【同一个时刻】的 GMST 转换，
 * 得到的才是该时刻惯性系中的固定轨道平面（惯性系轨迹）。
 * 若每个采样点各用自己的 GMST，则是地固系（随地球自转漂移）的轨迹。
 */
function eciKmToFixed(eci: satellite.EciVec3<number>, gmst: number): Cesium.Cartesian3 {
  const ecf = satellite.eciToEcf(eci, gmst); // 惯性系转地固系坐标的关键代码
  // satellite.js 给 km，Cesium 要 m
  return Cesium.Cartesian3.fromElements(ecf.x * 1000, ecf.y * 1000, ecf.z * 1000, new Cesium.Cartesian3()); // 传入新的 Cesium.Cartesian3 实例，避免修改原始数据
}

function computeSatelliteParams(satrec: satellite.SatRec) {
  const periodMin = (2 * Math.PI) / satrec.no; // T = 2π / n (rad/min) → 分钟
  const inclinationDeg = Cesium.Math.toDegrees(satrec.inclo); // satrec 给 rad，面板要 deg
  return { periodMin, inclinationDeg };
}

// ============ 卫星当前位置 ============
// 缓存上一帧的有效位置：传播失败或结果非法时沿用它，避免卫星瞬移到地心
let lastValidIssPosition: Cesium.Cartesian3 | undefined;

function computeIssPosition(): Cesium.Cartesian3 | undefined {
  const date = currentSimDate();
  const pv = satellite.propagate(issSatrec, date);
  if (!pv || !pv.position) return lastValidIssPosition;

  const pos = eciKmToFixed(pv.position as satellite.EciVec3<number>, satellite.gstime(date));
  // 轨道衰变/超出模型有效期时可能返回 NaN 或 Infinity，直接丢弃
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
    return lastValidIssPosition;
  }
  lastValidIssPosition = pos;
  return pos;
}

/**
 * 计算卫星当前位置（经纬高 + ECEF 坐标）供面板展示。
 * 传播失败或结果非法时直接返回，保留上一次的有效值。
 */
function updateSatPosition() {
  const date = currentSimDate();
  const pv = satellite.propagate(issSatrec, date);
  if (!pv || !pv.position) return;

  const eci = pv.position as satellite.EciVec3<number>;
  const gmst = satellite.gstime(date);
  const gd = satellite.eciToGeodetic(eci, gmst);
  if (!Number.isFinite(gd.longitude) || !Number.isFinite(gd.latitude) || !Number.isFinite(gd.height)) return;

  const ecf = satellite.eciToEcf(eci, gmst);
  satPos.value = {
    lon: satellite.degreesLong(gd.longitude), // 弧度 → 度，-180~180
    lat: satellite.degreesLat(gd.latitude),   // 弧度 → 度，-90~90
    alt: gd.height,                           // km（星下点椭球高度）
    x: ecf.x,
    y: ecf.y,
    z: ecf.z,
  };
}

// ============ 轨道计算 ============
function computeOrbitPoints(): Cesium.Cartesian3[] {
  const now = currentSimDate(); // 当前模拟时刻，是当前时间加上模拟的偏移量

  // 整条轨迹统一用当前时刻的 GMST → 轨迹固定在惯性系中，地球在其下方自转
  const gmstNow = satellite.gstime(now); // 当前时刻的 GMST，单位：弧度，表示现在地球自转到了什么角度
  const totalMs = periodMin * 60 * 1000 * orbitPeriods.value; // 轨道总时间，单位：毫秒  periodMin是分钟单位 orbitPeriods 是周期数，这个值如果是2 表示绘制两圈
  const samples = orbitSamples.value; // 采样点数量
  const stepMs = totalMs / samples; // 每个采样点的时间间隔，单位：毫秒

  const result: Cesium.Cartesian3[] = [];
  for (let i = 0; i <= samples; i++) { // 输入采样点数量是721
    const t = new Date(now.getTime() - totalMs / 2 + i * stepMs); // 计算当前采样点的时间，单位：毫秒 让当前采样点的时间在轨道中心位置
    const pv = satellite.propagate(issSatrec, t); // 计算当前采样点的位置和速度，都是三维矢量
    if (!pv || !pv.position) continue;
    result.push(eciKmToFixed(pv.position as satellite.EciVec3<number>, gmstNow));
  }
  return result;
}

function computeGroundTrackPoints(): Cesium.Cartesian3[] {
  const now = currentSimDate();
  const totalMs = periodMin * 60 * 1000 * orbitPeriods.value;
  const samples = orbitSamples.value;
  const stepMs = totalMs / samples;

  const result: Cesium.Cartesian3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = new Date(now.getTime() - totalMs / 2 + i * stepMs);
    const pv = satellite.propagate(issSatrec, t);
    if (!pv || !pv.position) continue;
    const gmst = satellite.gstime(t);
    const gd = satellite.eciToGeodetic(pv.position as satellite.EciVec3<number>, gmst);
    // gd.longitude / gd.latitude 是 RADIANS；地面轨迹高度设为 0（贴地）
    result.push(Cesium.Cartesian3.fromRadians(gd.longitude, gd.latitude, 0));
  }
  return result;
}

// ============ 实体构建 ============
function buildIssEntities(v: Cesium.Viewer) {
  // ISS 当前位置（与轨迹使用同一时刻 GMST，保证卫星始终落在惯性系轨迹上）
  issEntity = v.entities.add({
    id: 'iss',
    name: ISS_NAME,
    position: new Cesium.CallbackProperty(
      () => computeIssPosition(),
      false,
    ) as unknown as Cesium.PositionProperty,
    point: {
      pixelSize: 9,
      color: issColor,
      outlineColor: Cesium.Color.WHITE,
      outlineWidth: 1,
    },
    label: {
      text: ISS_NAME,
      font: '12px "SF Mono", Menlo, monospace',
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.BLACK,
      outlineWidth: 2,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      pixelOffset: new Cesium.Cartesian2(0, -18),
      show: showLabels.value,
    },
  });

  // 轨道线（每帧重算）
  v.entities.add({
    id: 'iss-orbit',
    polyline: {
      positions: new Cesium.CallbackProperty(() => computeOrbitPoints(), false) as unknown as Cesium.Property,
      width: 1,
      material: Cesium.Color.WHITE.withAlpha(0.35),
      clampToGround: false,
    },
  });

  if (showGroundTrack.value) attachGroundTrack(v);
}

function attachGroundTrack(v: Cesium.Viewer) {
  trackEntity = v.entities.add({
    id: 'iss-track',
    polyline: {
      positions: new Cesium.CallbackProperty(() => computeGroundTrackPoints(), false) as unknown as Cesium.Property,
      width: 1,
      material: issColor.withAlpha(0.45),
      clampToGround: true,
      arcType: Cesium.ArcType.GEODESIC,
    },
  });
}

// ============ 时间控制 ============
function toggleTime() {
  timePlaying.value = !timePlaying.value;
}
function resetTime() {
  simOffsetMs.value = 0;
}
function realTime() {
  timeScale.value = 1;
  simOffsetMs.value = 0;
}

// ============ 主循环 ============
function tick(now: number) {
  rafId = requestAnimationFrame(tick);

  const dt = now - lastRealTime.value;
  lastRealTime.value = now;

  if (timePlaying.value) {
    // 时间推进：乘以倍率
    simOffsetMs.value += dt * (timeScale.value - 1);
  }

  // 面板坐标不需要每帧刷新，200ms 更新一次即可
  if (now - posSampleAt > 200) {
    updateSatPosition();
    posSampleAt = now;
  }

  frameCount++;
  if (now - fpsSampleAt > 500) {
    fps.value = (frameCount * 1000) / (now - fpsSampleAt);
    frameCount = 0;
    fpsSampleAt = now;
  }
}

// ============ watch 交互控制 ============
watch(showLabels, (v) => {
  if (issEntity?.label) issEntity.label.show = new Cesium.ConstantProperty(v);
});

watch(showGroundTrack, (v) => {
  const vw = getViewer();
  if (v) {
    if (!trackEntity) attachGroundTrack(vw);
  } else if (trackEntity) {
    vw.entities.remove(trackEntity);
    trackEntity = undefined;
  }
});

// ============ 生命周期 ============
onMounted(() => {
  Cesium.Camera.DEFAULT_VIEW_RECTANGLE = Cesium.Rectangle.fromDegrees(-180, -70, 180, 70);

  const v = new Cesium.Viewer('cesiumContainer', {
    baseLayerPicker: false,
    baseLayer: Cesium.ImageryLayer.fromProviderAsync(
      Cesium.TileMapServiceImageryProvider.fromUrl(Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII')),
    ),
  });

  viewer.value = v;
  window.viewer = v;
  (v.cesiumWidget.creditContainer as HTMLElement).style.display = 'none';
  v.scene.debugShowFramesPerSecond = true;

  // 全局视角：从北极点正上方俯视整个地球
  // 不能让相机精确落在 Z 轴上（x=0,y=0），否则 DepthPlane.computeDepthQuad
  // 内部 cross(UNIT_Z, cameraPosition) = (0,0,0) 零向量，normalize 后 NaN。
  // 所以把 x 偏移 1 米绕开奇异性，视觉上几乎看不出差别。
  // const earthRadius = Cesium.Ellipsoid.WGS84.maximumRadius;
  // const camPos = Cesium.Cartesian3.fromElements(1, 0, earthRadius * 1.5);
  // v.camera.setView({
  //   destination: camPos,
  //   orientation: {
  //     direction: Cesium.Cartesian3.fromElements(-1, 0, -earthRadius * 1.5),
  //     up: Cesium.Cartesian3.fromElements(0, 1, 0),
  //   },
  // });

  buildIssEntities(v);

  // 启动主循环
  lastRealTime.value = performance.now();
  fpsSampleAt = lastRealTime.value;
  posSampleAt = lastRealTime.value;
  updateSatPosition(); // 首帧立即填充面板坐标
  rafId = requestAnimationFrame(tick);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  if (viewer.value && !viewer.value.isDestroyed()) viewer.value.destroy();
});
</script>

<style scoped>
.tle-demo {
  position: relative;
  width: 100%;
  height: 100%;
}

#cesiumContainer {
  width: 100%;
  height: calc(100vh - 80px);
  margin: 0;
  padding: 0;
  overflow: hidden;
}

.control-panel {
  position: absolute;
  z-index: 10;
  top: 12px;
  left: 12px;
  width: 300px;
  padding: 14px 16px;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 10px;
  background: rgb(18 22 32 / 93%);
  box-shadow: 0 4px 20px rgb(0 0 0 / 45%);
  color: #e8edf5;
  font-size: 13px;
}

.panel-title {
  margin: 0 0 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgb(127 180 255 / 25%);
  color: #7fb4ff;
  font-size: 15px;
  font-weight: 600;
}

.section {
  margin-bottom: 14px;
}

.section-title {
  margin-bottom: 6px;
  color: #9ec8ff;
  font-size: 12px;
  font-weight: 600;
}

.info-row {
  display: flex;
  justify-content: space-between;
  padding: 3px 0;
  color: #b0c4de;
  font-size: 12px;
}

.info-row .val {
  color: #ffd666;
  font-family: 'SF Mono', Menlo, Consolas, monospace;
}

.info-row .val.small {
  font-size: 10px;
}

.btn-row {
  display: flex;
  gap: 6px;
}

.btn {
  flex: 1;
  padding: 7px 10px;
  transition: all 0.2s;
  border: 1px solid rgb(120 160 220 / 40%);
  border-radius: 6px;
  background: rgb(60 150 255 / 40%);
  color: #e8edf5;
  font-size: 12px;
  cursor: pointer;
}

.btn:hover {
  border-color: rgb(150 200 255 / 70%);
  background: rgb(80 170 255 / 60%);
}

.btn.ghost {
  border-color: rgb(120 160 220 / 40%);
  background: rgb(80 120 180 / 25%);
}

.btn.ghost:hover {
  background: rgb(100 150 220 / 50%);
}

.slider-row {
  margin-bottom: 8px;
}

.slider-label {
  display: flex;
  justify-content: space-between;
  margin-bottom: 3px;
  color: #b0c4de;
  font-size: 11px;
}

.slider-label .val {
  color: #ffd666;
  font-family: 'SF Mono', Menlo, Consolas, monospace;
}

input[type='range'] {
  width: 100%;
  accent-color: #63b3ff;
}

.time-display {
  margin-top: 6px;
  padding: 6px 8px;
  border: 1px dashed rgb(120 160 220 / 30%);
  border-radius: 6px;
  background: rgb(255 255 255 / 5%);
}

.time-label {
  color: #89a;
  font-size: 10px;
}

.time-value {
  color: #ffd666;
  font-family: 'SF Mono', Menlo, Consolas, monospace;
  font-size: 12px;
}

.toggle-row {
  display: flex;
  gap: 12px;
  margin-top: 4px;
  color: #b0c4de;
  font-size: 12px;
}

.toggle-row label {
  display: flex;
  align-items: center;
  gap: 4px;
  cursor: pointer;
}

.topbar {
  display: flex;
  position: absolute;
  z-index: 5;
  top: 12px;
  right: 12px;
  align-items: center;
  padding: 6px 14px;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 20px;
  background: rgb(18 22 32 / 85%);
  box-shadow: 0 2px 10px rgb(0 0 0 / 30%);
  color: #e8edf5;
  font-family: 'SF Mono', Menlo, Consolas, monospace;
  font-size: 12px;
  gap: 14px;
}

.fps-label {
  color: #ffd666;
}

.topbar .sat-name {
  color: #b0c4de;
}
</style>
