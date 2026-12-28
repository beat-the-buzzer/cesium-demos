<template>
  <div class="risk-view">
    <div id="cesiumContainer"></div>

    <aside class="risk-panel">
      <div class="panel-kicker">ORBITAL SAFETY · ENCOUNTER WINDOW</div>
      <h1>卫星交汇预警</h1>
      <div class="satellite-list">
        <div v-for="item in satellites" :key="item.id" class="satellite-row">
          <span class="satellite-dot" :style="{ backgroundColor: item.color }"></span>
          <span>{{ item.name }}</span>
        </div>
      </div>
      <div class="risk-readout">
        <div class="readout-label">最小距离</div>
        <div class="readout-distance">
          <strong>{{ closestDistanceKm }}</strong>
          <span>km</span>
        </div>
        <div class="readout-time">{{ closestTime }}</div>
      </div>
      <div class="height-readout">
        <div class="readout-label">高度差</div>
        <div class="readout-height">
          <strong>{{ heightDifferenceMeters }}</strong>
          <span>m</span>
        </div>
      </div>
      <div class="playback-controls">
        <button class="playback-button" type="button" @click="togglePlayback">
          {{ isPlaying ? '暂停' : '播放' }}
        </button>
        <div class="speed-control">
          <label for="speedSlider">播放速度 <strong>{{ speedMultiplier }}x</strong></label>
          <input
            id="speedSlider"
            v-model.number="speedMultiplier"
            type="range"
            min="1"
            max="300"
            step="1"
            @input="updatePlaybackSpeed"
          />
        </div>
      </div>
      <div class="action-controls">
        <button class="action-button" type="button" :disabled="!hasEncounter" @click="replayEncounter">
          重新播放
        </button>
        <button
          class="action-button action-button-primary"
          type="button"
          :disabled="!hasEncounter"
          @click="enterEncounter"
        >
          进入交会
        </button>
      </div>
      <div class="simulation-time">模拟时间 <span>{{ simulationTime }}</span></div>
      <p class="panel-note">红色标记为两星同步预测的最近接近点。示例 TLE 与距离仅用于演示，不构成真实碰撞判定。</p>
    </aside>

    <aside class="telemetry-panel">
      <div class="telemetry-heading">
        <span class="telemetry-live-dot"></span>
        <h2>实时遥测</h2>
        <span class="telemetry-unit">WGS84</span>
      </div>
      <div v-for="item in satelliteTelemetry" :key="item.id" class="telemetry-satellite">
        <div class="telemetry-name">
          <span class="satellite-dot" :style="{ backgroundColor: item.color }"></span>
          {{ item.name }}
        </div>
        <div class="telemetry-coordinates">
          <span>经度 <strong>{{ item.longitude }}°</strong></span>
          <span>纬度 <strong>{{ item.latitude }}°</strong></span>
        </div>
      </div>
      <div class="telemetry-distance">
        <span>实时星间距离</span>
        <strong>{{ realtimeDistanceKm }} <small>km</small></strong>
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import * as Cesium from 'cesium';
import * as satellite from 'satellite.js';

window.Cesium = Cesium;

interface SatelliteDefinition {
  id: string;
  name: string;
  color: string;
  line1: string;
  line2: string;
}

interface SatelliteTelemetry {
  id: string;
  name: string;
  color: string;
  longitude: string;
  latitude: string;
}

const satellites: SatelliteDefinition[] = [
  {
    id: 'starlink-32022',
    name: 'starlink-32022',
    color: '#58d5c9',
    // line1: '1 48274U 21035A   26348.84243346  .00013936  00000+0  17585-3 0  9993',
    // line2: '2 48274  41.4708 304.1200 0003560  64.8550 295.2657 15.59305109321384',
    line1: '1 60149U 24120Q   26361.81891775  .00000848  00000-0  36252-4 0  9995',
    line2: '2 60149  53.1603  32.1234 0001395  96.9791 263.1371 15.34380946141422',
  },
  {
    id: 'starlink-32515',
    name: 'starlink-32515',
    color: '#f4bd63',
    // line1: '1 33591U 09005A   26348.76787941  .00000019  00000+0  33878-4 0  9999',
    // line2: '2 33591  98.9340  59.5941 0012968 236.8380 123.1548 14.13498292919999',
    line1: '1 61705U 24195U   26361.92220526  .00016620  00000-0  50187-3 0  9995',
    line2: '2 61705  53.1556 229.2833 0001712  99.8747 260.2449 15.34404968122130',
  },
];

const closestApproachTimeUtc = ref("2027-01-02T06:14:54.721715Z");

const viewer = shallowRef<Cesium.Viewer | null>(null);
const closestDistanceKm = ref('--');
const heightDifferenceMeters = ref('--');
const closestTime = ref('正在计算预测轨迹…');
const satelliteTelemetry = ref<SatelliteTelemetry[]>(
  satellites.map(({ id, name, color }) => ({ id, name, color, longitude: '--', latitude: '--' })),
);
const realtimeDistanceKm = ref('--');
const simulationTime = ref('--');
const speedMultiplier = ref(60);
const isPlaying = ref(true);
const hasEncounter = ref(false);
const ENCOUNTER_WINDOW_HALF_SECONDS = 12 * 60;
const ARC_SAMPLE_STEP_SECONDS = 5;
let encounterTime: Cesium.JulianDate | undefined;

function replayEncounter() {
  const clock = viewer.value?.clock;
  if (!clock || !encounterTime) return;

  clock.currentTime = clock.startTime.clone();
  clock.shouldAnimate = true;
  isPlaying.value = true;
}

function enterEncounter() {
  const clock = viewer.value?.clock;
  if (!clock || !encounterTime) return;

  clock.currentTime = encounterTime.clone();
  clock.shouldAnimate = false;
  isPlaying.value = false;
}

function updatePlaybackSpeed() {
  if (viewer.value) viewer.value.clock.multiplier = speedMultiplier.value;
}

function togglePlayback() {
  isPlaying.value = !isPlaying.value;
  if (viewer.value) viewer.value.clock.shouldAnimate = isPlaying.value;
}

function satellitePosition(satrec: satellite.SatRec, date: Date): Cesium.Cartesian3 | undefined {
  const state = satellite.propagate(satrec, date);
  if (!state || !state.position) return undefined;

  const ecf = satellite.eciToEcf(state.position as satellite.EciVec3<number>, satellite.gstime(date));
  const position = Cesium.Cartesian3.fromElements(ecf.x * 1000, ecf.y * 1000, ecf.z * 1000);
  return Number.isFinite(position.x) && Number.isFinite(position.y) && Number.isFinite(position.z)
    ? position
    : undefined;
}

onMounted(() => {
  const currentViewer = new Cesium.Viewer('cesiumContainer', {
    animation: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    timeline: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    shouldAnimate: false,
  });
  viewer.value = currentViewer;
  currentViewer.scene.globe.enableLighting = true;
  currentViewer.camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(15, 15, 25_000_000),
  });

  const satrecs = satellites.map((item) => satellite.twoline2satrec(item.line1, item.line2));
  const encounterDate = new Date(closestApproachTimeUtc.value);
  const firstPosition = satellitePosition(satrecs[0], encounterDate);
  const secondPosition = satellitePosition(satrecs[1], encounterDate);
  const encounter =
    Number.isFinite(encounterDate.getTime()) && firstPosition && secondPosition
      ? {
          first: firstPosition,
          second: secondPosition,
          date: encounterDate,
          distance: Cesium.Cartesian3.distance(firstPosition, secondPosition),
        }
      : undefined;

  if (encounter) {
    const windowStart = new Date(encounter.date.getTime() - ENCOUNTER_WINDOW_HALF_SECONDS * 1000);
    const windowEnd = new Date(encounter.date.getTime() + ENCOUNTER_WINDOW_HALF_SECONDS * 1000);
    encounterTime = Cesium.JulianDate.fromDate(encounter.date);
    hasEncounter.value = true;

    currentViewer.clock.startTime = Cesium.JulianDate.fromDate(windowStart);
    currentViewer.clock.stopTime = Cesium.JulianDate.fromDate(windowEnd);
    currentViewer.clock.currentTime = currentViewer.clock.startTime.clone();
    currentViewer.clock.clockRange = Cesium.ClockRange.LOOP_STOP;
    currentViewer.clock.multiplier = speedMultiplier.value;
    currentViewer.clock.shouldAnimate = isPlaying.value;

    let displayedSecond = -1;
    currentViewer.clock.onTick.addEventListener((clock) => {
      const currentDate = Cesium.JulianDate.toDate(clock.currentTime);
      const currentSecond = Math.floor(currentDate.getTime() / 1000);
      if (currentSecond === displayedSecond) return;
      displayedSecond = currentSecond;
      simulationTime.value = `${currentDate.toISOString().replace('T', ' ').slice(0, 19)} UTC`;

      const livePositions = satrecs.map((satrec) => satellitePosition(satrec, currentDate));
      satelliteTelemetry.value = satellites.map((item, index) => {
        const position = livePositions[index];
        if (!position) return { ...item, longitude: '--', latitude: '--' };

        const coordinates = Cesium.Cartographic.fromCartesian(position);
        return {
          ...item,
          longitude: Cesium.Math.toDegrees(coordinates.longitude).toFixed(5),
          latitude: Cesium.Math.toDegrees(coordinates.latitude).toFixed(5),
        };
      });
      const [firstLivePosition, secondLivePosition] = livePositions;
      if (firstLivePosition && secondLivePosition) {
        realtimeDistanceKm.value = (
          Cesium.Cartesian3.distance(firstLivePosition, secondLivePosition) / 1000
        ).toFixed(3);
      }
    });

    const arcPositions: Cesium.Cartesian3[] = [];
    satellites.forEach((item, index) => {
      const positions: Cesium.Cartesian3[] = [];
      const sampledPosition = new Cesium.SampledPositionProperty();

      for (
        let seconds = -ENCOUNTER_WINDOW_HALF_SECONDS;
        seconds <= ENCOUNTER_WINDOW_HALF_SECONDS;
        seconds += ARC_SAMPLE_STEP_SECONDS
      ) {
        const sampleDate = new Date(encounter.date.getTime() + seconds * 1000);
        const position = satellitePosition(satrecs[index], sampleDate);
        if (!position) continue;

        sampledPosition.addSample(Cesium.JulianDate.fromDate(sampleDate), position);
        positions.push(position);
        arcPositions.push(position);
      }

      currentViewer.entities.add({
        id: `${item.id}-orbit`,
        polyline: {
          positions,
          width: 2.5,
          material: Cesium.Color.fromCssColorString(item.color).withAlpha(0.9),
        },
      });
      currentViewer.entities.add({
        id: `${item.id}-satellite`,
        position: sampledPosition,
        point: {
          pixelSize: 9,
          color: Cesium.Color.fromCssColorString(item.color),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
        label: {
          text: item.name,
          font: '13px sans-serif',
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cesium.Cartesian2(0, -18),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 18_000_000),
        },
      });
    });

    const midpoint = Cesium.Cartesian3.midpoint(
      encounter.first,
      encounter.second,
      new Cesium.Cartesian3(),
    );
    const distanceKm = encounter.distance / 1000;
    closestDistanceKm.value = distanceKm.toFixed(3);
    const firstHeight = Cesium.Cartographic.fromCartesian(encounter.first).height;
    const secondHeight = Cesium.Cartographic.fromCartesian(encounter.second).height;
    heightDifferenceMeters.value = Math.abs(firstHeight - secondHeight).toFixed(1);
    closestTime.value = closestApproachTimeUtc.value;

    currentViewer.entities.add({
      id: 'closest-approach-line',
      polyline: {
        positions: [encounter.first, encounter.second],
        width: 3,
        material: new Cesium.PolylineGlowMaterialProperty({
          color: Cesium.Color.fromCssColorString('#ff5f57'),
          glowPower: 0.3,
        }),
      },
    });
    currentViewer.entities.add({
      id: 'closest-approach-marker',
      position: midpoint,
      point: {
        pixelSize: 15,
        color: Cesium.Color.fromCssColorString('#ff5f57'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        text: `最小距离 · ${distanceKm.toFixed(3)} km`,
        font: 'bold 14px sans-serif',
        fillColor: Cesium.Color.WHITE,
        outlineColor: Cesium.Color.fromCssColorString('#9f2d2a'),
        outlineWidth: 4,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new Cesium.Cartesian2(0, -24),
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('#9f2d2a').withAlpha(0.85),
        backgroundPadding: new Cesium.Cartesian2(10, 6),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    arcPositions.push(encounter.first, encounter.second);
    const arcBounds = Cesium.BoundingSphere.fromPoints(arcPositions);
    const cameraRange = Math.max(arcBounds.radius * 3.2, 4_000_000);
    currentViewer.camera.flyToBoundingSphere(
      arcBounds,
      {
        duration: 2,
        offset: new Cesium.HeadingPitchRange(0, -Cesium.Math.PI_OVER_FOUR, cameraRange),
      },
    );
  } else {
    closestTime.value = '当前 TLE 无法生成有效预测';
  }
});

onBeforeUnmount(() => {
  viewer.value?.destroy();
  viewer.value = null;
});
</script>

<style scoped>
.risk-view {
  position: relative;
  width: 100%;
  height: calc(100vh - 80px);
  overflow: hidden;
  background: #071419;
}

#cesiumContainer {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
}

.risk-panel {
  position: absolute;
  z-index: 2;
  top: 24px;
  left: 24px;
  width: min(340px, calc(100vw - 48px));
  box-sizing: border-box;
  padding: 22px 24px 20px;
  border: 1px solid rgb(155 205 197 / 24%);
  border-radius: 6px;
  color: #e8f1ef;
  background: rgb(7 20 25 / 90%);
  box-shadow: 0 16px 48px rgb(0 0 0 / 28%);
  backdrop-filter: blur(12px);
}

.panel-kicker {
  color: #69c9bd;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.2px;
}

.risk-panel h1 {
  margin: 8px 0 18px;
  color: #f4f7f5;
  font-size: 22px;
  font-weight: 600;
}

.satellite-list {
  display: grid;
  gap: 12px;
  padding-bottom: 18px;
  border-bottom: 1px solid rgb(195 219 214 / 14%);
}

.satellite-row {
  display: flex;
  align-items: center;
  gap: 10px;
  color: #d3e1de;
  font-size: 13px;
}

.satellite-dot {
  width: 9px;
  height: 9px;
  flex: 0 0 9px;
  border-radius: 50%;
  box-shadow: 0 0 12px currentcolor;
}

.risk-readout {
  padding: 17px 0 10px;
}

.readout-label {
  color: #9fb6b2;
  font-size: 12px;
}

.readout-distance {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin-top: 3px;
  color: #ff7468;
}

.readout-distance strong {
  font-size: 34px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.readout-distance span {
  color: #d5dfdd;
  font-size: 13px;
}

.readout-time {
  margin-top: 3px;
  color: #bdceca;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.height-readout {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 8px 0 14px;
}

.readout-height {
  display: flex;
  align-items: baseline;
  gap: 6px;
  color: #e8f1ef;
  font-variant-numeric: tabular-nums;
}

.readout-height strong {
  font-size: 16px;
  font-weight: 600;
}

.readout-height span {
  color: #9fb6b2;
  font-size: 11px;
}

.playback-controls {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 0 10px;
  border-top: 1px solid rgb(195 219 214 / 14%);
}

.playback-button {
  min-width: 62px;
  padding: 8px 12px;
  border: 1px solid rgb(105 201 189 / 45%);
  border-radius: 4px;
  color: #dff8f3;
  background: rgb(51 137 127 / 25%);
  cursor: pointer;
}

.action-controls {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 0 0 12px;
}

.action-button {
  min-height: 34px;
  padding: 7px 10px;
  border: 1px solid rgb(155 205 197 / 25%);
  border-radius: 4px;
  color: #d3e1de;
  background: rgb(195 219 214 / 7%);
  cursor: pointer;
}

.action-button-primary {
  border-color: rgb(255 116 104 / 45%);
  color: #ffd5d1;
  background: rgb(159 45 42 / 25%);
}

.action-button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

.speed-control {
  flex: 1;
  min-width: 0;
}

.speed-control label {
  display: flex;
  justify-content: space-between;
  color: #9fb6b2;
  font-size: 11px;
}

.speed-control strong {
  color: #69c9bd;
  font-variant-numeric: tabular-nums;
}

.speed-control input {
  display: block;
  width: 100%;
  margin: 8px 0 0;
  accent-color: #69c9bd;
}

.simulation-time {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: #91a6a2;
  font-size: 11px;
}

.simulation-time span {
  color: #bdceca;
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.panel-note {
  margin: 14px 0 0;
  color: #91a6a2;
  font-size: 11px;
  line-height: 1.6;
}

.telemetry-panel {
  position: absolute;
  z-index: 2;
  right: 24px;
  bottom: 24px;
  width: min(360px, calc(100vw - 48px));
  box-sizing: border-box;
  padding: 16px 18px 14px;
  border: 1px solid rgb(155 205 197 / 24%);
  border-radius: 6px;
  color: #e8f1ef;
  background: rgb(7 20 25 / 90%);
  box-shadow: 0 16px 48px rgb(0 0 0 / 28%);
  backdrop-filter: blur(12px);
}

.telemetry-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-bottom: 10px;
}

.telemetry-heading h2 {
  margin: 0;
  color: #f4f7f5;
  font-size: 14px;
  font-weight: 600;
}

.telemetry-live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #69c9bd;
  box-shadow: 0 0 10px rgb(105 201 189 / 75%);
}

.telemetry-unit {
  margin-left: auto;
  color: #91a6a2;
  font-size: 10px;
}

.telemetry-satellite {
  padding: 10px 0;
  border-top: 1px solid rgb(195 219 214 / 12%);
}

.telemetry-name {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: #d3e1de;
  font-size: 12px;
}

.telemetry-coordinates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  color: #91a6a2;
  font-size: 11px;
}

.telemetry-coordinates strong {
  color: #e8f1ef;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}

.telemetry-distance {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-top: 10px;
  border-top: 1px solid rgb(195 219 214 / 16%);
  color: #9fb6b2;
  font-size: 11px;
}

.telemetry-distance strong {
  color: #ff9a8d;
  font-size: 16px;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.telemetry-distance small {
  color: #d5dfdd;
  font-size: 10px;
  font-weight: 400;
}

@media (max-width: 600px) {
  .risk-panel {
    top: 12px;
    left: 12px;
    width: min(320px, calc(100vw - 24px));
    padding: 17px 18px 15px;
  }

  .risk-panel h1 {
    margin-bottom: 14px;
    font-size: 19px;
  }

  .telemetry-panel {
    right: 12px;
    bottom: 12px;
    width: min(340px, calc(100vw - 24px));
  }
}
</style>
