<template>
  <div class="tle-demo">
    <div id="cesiumContainer"></div>

    <!-- 左侧控制面板 -->
    <div class="control-panel">
      <h3 class="panel-title">卫星轨道 · 地面观测</h3>

      <!-- 在轨卫星 -->
      <div class="section">
        <div class="section-title">在轨卫星（{{ SATELLITES.length }} 颗）</div>
        <div v-for="s in satelliteStatus" :key="s.id" class="station-row">
          <span class="station-name">
            <i class="dot" :class="{ on: s.visibleCount > 0 }"></i>{{ s.name }}
          </span>
          <span class="val small">{{ s.orbitType }} · {{ s.visibleCount }}/{{ STATIONS.length }} 站</span>
        </div>
      </div>

      <!-- 地面观测站 -->
      <div class="section">
        <div class="section-title">
          地面观测站（{{ visibleStationCount }} / {{ stationStatus.length }} 有目标）
        </div>
        <div v-for="s in stationStatus" :key="s.id" class="station-row">
          <span class="station-name">
            <i class="dot" :class="{ on: s.visibleCount > 0 }"></i>{{ s.name }}
          </span>
          <span class="val small">{{ s.visibleCount }} / {{ SATELLITES.length }} 星</span>
        </div>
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
          <label><input v-model="showLinks" type="checkbox" /> 信号光球</label>
        </div>
      </div>
    </div>

    <!-- 顶部状态 -->
    <div class="topbar">
      <span class="fps-label">FPS {{ fps.toFixed(0) }}</span>
      <span class="sat-name">{{ SATELLITES.length }} 星 · {{ STATIONS.length }} 站</span>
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

// ============ 卫星星座（TLE 固定数据） ============
type OrbitType = 'LEO' | 'MEO' | 'GEO';

interface SatDef {
  id: string;
  name: string;
  orbitType: OrbitType;
  colorCss: string;
  line1: string;
  line2: string;
}

const SATELLITES: SatDef[] = [
  {
    id: 'iss',
    name: 'ISS (ZARYA)',
    orbitType: 'LEO',
    colorCss: '#63b3ff',
    line1: '1 25544U 98067A   25250.50000000  .00016717  00000-0  30717-3 0  9993',
    line2: '2 25544  51.6400  208.9163 0006703 118.3651 241.6834 15.50000000123456',
  },
  {
    id: 'css',
    name: 'CSS (TIANHE)',
    orbitType: 'LEO',
    colorCss: '#22d3ee',
    line1: '1 48274U 21035A   26348.84243346  .00013936  00000+0  17585-3 0  9993',
    line2: '2 48274  41.4708 304.1200 0003560  64.8550 295.2657 15.59305109321384',
  },
  {
    id: 'noaa19',
    name: 'NOAA 19',
    orbitType: 'LEO',
    colorCss: '#a78bfa',
    line1: '1 33591U 09005A   26348.76787941  .00000019  00000+0  33878-4 0  9999',
    line2: '2 33591  98.9340  59.5941 0012968 236.8380 123.1548 14.13498292919999',
  },
  {
    id: 'gps',
    name: 'NAVSTAR 43 (GPS)',
    orbitType: 'MEO',
    colorCss: '#34d399',
    line1: '1 24876U 97035A   26348.18869997  .00000008  00000+0  00000+0 0  9997',
    line2: '2 24876  56.1034  91.5395 0106918  59.4945 301.5595  2.00565023215561',
  },
  {
    id: 'fy4a',
    name: 'FENGYUN 4A',
    orbitType: 'GEO',
    colorCss: '#fbbf24',
    line1: '1 41882U 16077A   26348.08615148 -.00000335  00000+0  00000+0 0  9990',
    line2: '2 41882   2.7754  78.0387 0008609 175.6522 344.8909  1.00275294 36730',
  },
];

const satrecs = new Map<string, satellite.SatRec>();
SATELLITES.forEach((s) => satrecs.set(s.id, satellite.twoline2satrec(s.line1, s.line2)));

// ============ 地面观测站 ============
interface GroundStation {
  id: string;
  name: string;
  lon: number;
  lat: number;
  alt: number; // 海拔（米）
}

// 4 个观测站：经度分散，便于在不同时刻覆盖到过境弧段
const STATIONS: GroundStation[] = [
  { id: 'BJ', name: '北京站', lon: 116.4074, lat: 39.9042, alt: 50 },
  { id: 'SY', name: '三亚站', lon: 109.5119, lat: 18.2528, alt: 30 },
  { id: 'KS', name: '喀什站', lon: 75.9898, lat: 39.4704, alt: 1290 },
  { id: 'MO', name: '漠河站', lon: 122.5388, lat: 52.9722, alt: 300 },
];

// 最低可观测仰角：低于该角度认为被地平线遮挡
const MIN_ELEVATION_DEG = 5;

const stationCartesians = new Map<string, Cesium.Cartesian3>();
STATIONS.forEach((s) => {
  stationCartesians.set(s.id, Cesium.Cartesian3.fromDegrees(s.lon, s.lat, s.alt));
});

const STATION_COLOR = Cesium.Color.fromCssColorString('#ffb020');
const PULSE_PERIOD_MS = 2000;

// 面板展示的可见性统计
const stationStatus = ref<Array<{ id: string; name: string; visibleCount: number }>>(
  STATIONS.map((s) => ({ id: s.id, name: s.name, visibleCount: 0 })),
);
const satelliteStatus = ref<Array<{ id: string; name: string; orbitType: OrbitType; visibleCount: number }>>(
  SATELLITES.map((s) => ({ id: s.id, name: s.name, orbitType: s.orbitType, visibleCount: 0 })),
);
const visibleStationCount = computed(() => stationStatus.value.filter((s) => s.visibleCount > 0).length);

/**
 * 站点到卫星的仰角（度）。
 * 站点本地天顶 = 椭球面法线；用「站点→卫星」单位向量与天顶的夹角算仰角，
 * 仰角 > 0 表示卫星在地平线以上，> MIN_ELEVATION_DEG 认为可有效观测。
 */
function elevationAngleDeg(stationPos: Cesium.Cartesian3, satPos: Cesium.Cartesian3): number {
  const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(stationPos, new Cesium.Cartesian3());
  const toSat = Cesium.Cartesian3.subtract(satPos, stationPos, new Cesium.Cartesian3());
  Cesium.Cartesian3.normalize(toSat, toSat);
  const sinElevation = Cesium.Cartesian3.dot(toSat, up);
  return Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sinElevation, -1, 1)));
}

function updateStationStatuses() {
  // 每个站点当前能看到几颗卫星
  stationStatus.value = STATIONS.map((s) => {
    const sp = stationCartesians.get(s.id)!;
    const visibleCount = satRuntimes.filter(
      (rt) => !!rt.lastValidPos && elevationAngleDeg(sp, rt.lastValidPos) >= MIN_ELEVATION_DEG,
    ).length;
    return { id: s.id, name: s.name, visibleCount };
  });

  // 每颗卫星当前被几个站点看到
  satelliteStatus.value = satRuntimes.map((rt) => {
    const visibleCount = STATIONS.filter((s) => {
      const sp = stationCartesians.get(s.id)!;
      return !!rt.lastValidPos && elevationAngleDeg(sp, rt.lastValidPos) >= MIN_ELEVATION_DEG;
    }).length;
    return { id: rt.def.id, name: rt.def.name, orbitType: rt.def.orbitType, visibleCount };
  });
}

// ============ 参数 ============
const timePlaying = ref(true);
const timeScale = ref(50); // 1x = 实际时间，50x = 加速
const simOffsetMs = ref(0); // 模拟时间与真实时间的偏移（毫秒）
const lastRealTime = ref(0);
const orbitSamples = ref(720);
const orbitPeriods = ref(1.0);
const showLabels = ref(true);
const showGroundTrack = ref(false);
const showLinks = ref(true);

const fps = ref(0);
let rafId = 0;
let frameCount = 0;
let fpsSampleAt = 0;
let posSampleAt = 0;
let orbitSampleAt = 0;

// 卫星运行时状态：位置缓存 + 实体引用
interface SatRuntime {
  def: SatDef;
  satrec: satellite.SatRec;
  color: Cesium.Color;
  lastValidPos?: Cesium.Cartesian3;
}

const satRuntimes: SatRuntime[] = [];
SATELLITES.forEach((def) => {
  const satrec = satrecs.get(def.id);
  if (!satrec) return;
  satRuntimes.push({ def, satrec, color: Cesium.Color.fromCssColorString(def.colorCss) });
});

const satEntities = new Map<string, Cesium.Entity>();
const orbitEntities = new Map<string, Cesium.Entity>();
const trackEntities = new Map<string, Cesium.Entity>();

const formattedSimTime = computed(() => {
  const t = new Date(Date.now() + simOffsetMs.value);
  return t.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
});

// ============ 工具 ============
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

/** 轨道周期（分钟）：T = 2π / n (rad/min) */
function satellitePeriodMin(satrec: satellite.SatRec): number {
  return (2 * Math.PI) / satrec.no;
}

// ============ 卫星当前位置 ============
/** 计算某颗卫星当前时刻的地固系位置（米）；传播失败时沿用上一次有效值 */
function computeSatPosition(rt: SatRuntime): Cesium.Cartesian3 | undefined {
  const date = currentSimDate();
  const pv = satellite.propagate(rt.satrec, date);
  if (!pv || !pv.position) return rt.lastValidPos;

  const pos = eciKmToFixed(pv.position as satellite.EciVec3<number>, satellite.gstime(date));
  // 轨道衰变/超出模型有效期时可能返回 NaN 或 Infinity，直接丢弃
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) {
    return rt.lastValidPos;
  }
  rt.lastValidPos = pos;
  return pos;
}

// ============ 轨道计算 ============
function computeOrbitPoints(rt: SatRuntime): Cesium.Cartesian3[] {
  const now = currentSimDate(); // 当前模拟时刻，是当前时间加上模拟的偏移量

  // 整条轨迹统一用当前时刻的 GMST → 轨迹固定在惯性系中，地球在其下方自转
  const gmstNow = satellite.gstime(now); // 当前时刻的 GMST，单位：弧度
  const totalMs = satellitePeriodMin(rt.satrec) * 60 * 1000 * orbitPeriods.value; // 轨道总时间（毫秒）
  const samples = orbitSamples.value; // 采样点数量
  const stepMs = totalMs / samples; // 每个采样点的时间间隔（毫秒）

  const result: Cesium.Cartesian3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = new Date(now.getTime() - totalMs / 2 + i * stepMs); // 当前采样点的时间，让轨道中心落在当前时刻
    const pv = satellite.propagate(rt.satrec, t);
    if (!pv || !pv.position) continue;
    result.push(eciKmToFixed(pv.position as satellite.EciVec3<number>, gmstNow));
  }
  return result;
}

function computeGroundTrackPoints(rt: SatRuntime): Cesium.Cartesian3[] {
  const now = currentSimDate();
  const totalMs = satellitePeriodMin(rt.satrec) * 60 * 1000 * orbitPeriods.value;
  const samples = orbitSamples.value;
  const stepMs = totalMs / samples;

  const result: Cesium.Cartesian3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = new Date(now.getTime() - totalMs / 2 + i * stepMs);
    const pv = satellite.propagate(rt.satrec, t);
    if (!pv || !pv.position) continue;
    const gmst = satellite.gstime(t);
    const gd = satellite.eciToGeodetic(pv.position as satellite.EciVec3<number>, gmst);
    // gd.longitude / gd.latitude 是 RADIANS；地面轨迹高度设为 0（贴地）
    result.push(Cesium.Cartesian3.fromRadians(gd.longitude, gd.latitude, 0));
  }
  return result;
}

// ============ 卫星与轨道实体 ============
function buildSatelliteEntities(v: Cesium.Viewer) {
  satRuntimes.forEach((rt) => {
    // 卫星本体：位置每帧由 SGP4 传播（点几何，开销很小）
    satEntities.set(
      rt.def.id,
      v.entities.add({
        id: `sat-${rt.def.id}`,
        name: rt.def.name,
        position: new Cesium.CallbackProperty(
          () => computeSatPosition(rt),
          false,
        ) as unknown as Cesium.PositionProperty,
        point: {
          pixelSize: 9,
          color: rt.color,
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 1,
        },
        label: {
          text: rt.def.name,
          font: '12px "SF Mono", Menlo, monospace',
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cesium.Cartesian2(0, -18),
          show: showLabels.value,
        },
      }),
    );

    // 轨道线：几何由 refreshOrbits() 定时整体替换（多颗卫星逐帧重建太贵）
    orbitEntities.set(
      rt.def.id,
      v.entities.add({
        id: `orbit-${rt.def.id}`,
        polyline: {
          positions: new Cesium.ConstantProperty([]),
          width: 1,
          material: rt.color.withAlpha(0.35),
          clampToGround: false,
        },
      }),
    );

    // 地面轨迹：默认隐藏，由「地面轨迹」开关控制
    trackEntities.set(
      rt.def.id,
      v.entities.add({
        id: `track-${rt.def.id}`,
        show: showGroundTrack.value,
        polyline: {
          positions: new Cesium.ConstantProperty([]),
          width: 1,
          material: rt.color.withAlpha(0.45),
          clampToGround: true,
          arcType: Cesium.ArcType.GEODESIC,
        },
      }),
    );
  });
}

/** 重新计算所有卫星的轨道线与地面轨迹（低频刷新） */
function refreshOrbits() {
  satRuntimes.forEach((rt) => {
    const orbitEntity = orbitEntities.get(rt.def.id);
    if (orbitEntity?.polyline) {
      orbitEntity.polyline.positions = new Cesium.ConstantProperty(computeOrbitPoints(rt));
    }
    if (!showGroundTrack.value) return;
    const trackEntity = trackEntities.get(rt.def.id);
    if (trackEntity?.polyline) {
      trackEntity.polyline.positions = new Cesium.ConstantProperty(computeGroundTrackPoints(rt));
    }
  });
}

// ============ 地面观测站实体 + 信号脉冲 ============
interface LinkRuntime {
  rt: SatRuntime;
  stationPos: Cesium.Cartesian3;
  pulses: Cesium.Entity[];
}

const stationEntities: Cesium.Entity[] = [];
const linkRuntimes: LinkRuntime[] = [];

function buildStationEntities(v: Cesium.Viewer) {
  STATIONS.forEach((s) => {
    const sp = stationCartesians.get(s.id)!;

    const stationEntity = v.entities.add({
      id: `station-${s.id}`,
      name: s.name,
      position: sp,
      point: {
        pixelSize: 9,
        color: STATION_COLOR,
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 1,
      },
      label: {
        text: s.name,
        font: '12px "SF Mono", Menlo, monospace',
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 2,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, 16),
        show: showLabels.value,
      },
    });
    stationEntities.push(stationEntity);

    // 每颗卫星 × 每个站点 生成一组信号脉冲
    satRuntimes.forEach((rt) => {
      // 沿站点→卫星的直线从站点飞向卫星（两条错开半个周期，形成连续发送感）
      const pulses = [0, 0.5].map((offset, index) =>
        v.entities.add({
          id: `pulse-${rt.def.id}-${s.id}-${index}`, // 卫星数组、站点数组二重循环
          show: false,
          position: new Cesium.CallbackProperty(() => {
            const sat = rt.lastValidPos;
            if (!sat) return sp;
            const phase = (performance.now() / PULSE_PERIOD_MS + offset) % 1;
            return Cesium.Cartesian3.lerp(sp, sat, phase, new Cesium.Cartesian3());
          }, false) as unknown as Cesium.PositionProperty,
          point: {
            pixelSize: 5,
            color: Cesium.Color.WHITE,
            outlineColor: rt.color,
            outlineWidth: 2,
          },
        }),
      );

      linkRuntimes.push({ rt, stationPos: sp, pulses });
    });
  });
}

/** 每帧按仰角切换信号脉冲的显隐 */
function updateLinkVisibility() {
  linkRuntimes.forEach((link) => {
    const sat = link.rt.lastValidPos;
    const visible = showLinks.value && !!sat && elevationAngleDeg(link.stationPos, sat) >= MIN_ELEVATION_DEG;
    link.pulses.forEach((p) => {
      if (p.show !== visible) p.show = visible;
    });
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

  // 卫星位置与面板统计 200ms 刷新一次
  if (now - posSampleAt > 200) {
    satRuntimes.forEach((rt) => computeSatPosition(rt));
    updateStationStatuses();
    posSampleAt = now;
  }

  // 轨道/地面轨迹几何 100ms 重建一次（逐帧重建对多颗卫星太贵）
  if (now - orbitSampleAt > 100) {
    refreshOrbits();
    orbitSampleAt = now;
  }

  // 观测链路显隐随卫星位置每帧更新
  updateLinkVisibility();

  frameCount++;
  if (now - fpsSampleAt > 500) {
    fps.value = (frameCount * 1000) / (now - fpsSampleAt);
    frameCount = 0;
    fpsSampleAt = now;
  }
}

// ============ watch 交互控制 ============
watch(showLabels, (v) => {
  const setLabelShow = (e: Cesium.Entity) => {
    if (e.label) e.label.show = new Cesium.ConstantProperty(v);
  };
  satEntities.forEach(setLabelShow);
  stationEntities.forEach(setLabelShow);
});

watch(showGroundTrack, (v) => {
  trackEntities.forEach((e) => {
    e.show = v;
  });
  if (v) refreshOrbits();
});

// 采样点数 / 轨道长度变化后立即重算轨迹
watch([orbitSamples, orbitPeriods], () => {
  refreshOrbits();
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

  buildSatelliteEntities(v);
  buildStationEntities(v);
  refreshOrbits();

  // 启动主循环
  lastRealTime.value = performance.now();
  fpsSampleAt = lastRealTime.value;
  posSampleAt = lastRealTime.value;
  orbitSampleAt = lastRealTime.value;
  satRuntimes.forEach((rt) => computeSatPosition(rt));
  updateStationStatuses();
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

.station-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 0;
  color: #b0c4de;
  font-size: 12px;
}

.station-name {
  display: flex;
  align-items: center;
}

.dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 6px;
  border-radius: 50%;
  background: #55607a;
}

.dot.on {
  background: #22c55e;
  box-shadow: 0 0 6px #22c55e;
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
  right: 50%;
  align-items: center;
  padding: 6px 14px;
  transform: translateX(50%);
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
