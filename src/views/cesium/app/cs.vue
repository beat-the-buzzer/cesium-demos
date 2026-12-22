<template>
  <div class="fps-demo">
    <div id="cesiumContainer"></div>

    <!-- 左上角控制面板 -->
    <div class="control-panel">
      <h3 class="panel-title">第一人称漫游</h3>

      <!-- 控制说明 -->
      <div class="section">
        <div class="section-title">操作方式</div>
        <div class="help-grid">
          <div class="help-item"><kbd>W</kbd> 前进</div>
          <div class="help-item"><kbd>S</kbd> 后退</div>
          <div class="help-item"><kbd>A</kbd> 左移</div>
          <div class="help-item"><kbd>D</kbd> 右移</div>
          <div class="help-item"><kbd>Space</kbd> 上升</div>
          <div class="help-item"><kbd>Shift</kbd> 下降</div>
          <div class="help-item"><kbd>↑ ↓</kbd> 俯仰</div>
          <div class="help-item"><kbd>← →</kbd> 偏航</div>
          <div class="help-item"><kbd>鼠标左键拖拽</kbd> 旋转视角</div>
          <div class="help-item"><kbd>滚轮</kbd> 调节飞行高度</div>
          <div class="help-item"><kbd>F1</kbd> 飞行模式</div>
          <div class="help-item"><kbd>F2</kbd> 贴地模式</div>
          <div class="help-item"><kbd>R</kbd> 重置</div>
        </div>
      </div>

      <!-- 模式 -->
      <div class="section">
        <div class="section-title">漫游模式</div>
        <div class="btn-group">
          <button class="btn" :class="{ active: mode === 'ground' }" @click="setMode('ground')">贴地模式</button>
          <button class="btn" :class="{ active: mode === 'fly' }" @click="setMode('fly')">飞行模式</button>
        </div>
      </div>

      <!-- 参数 -->
      <div class="section">
        <div class="section-title">参数</div>

        <div class="slider-row">
          <div class="slider-label">移动速度 <span class="val">{{ speed.toFixed(0) }} m/s</span></div>
          <input type="range" min="5" max="500" v-model.number="speed" />
        </div>

        <div class="slider-row">
          <div class="slider-label">飞行高度 <span class="val">{{ aglHeight.toFixed(1) }} m</span></div>
          <input type="range" min="1" max="5000" :disabled="mode === 'ground'" v-model.number="aglHeight" />
        </div>

        <div class="slider-row">
          <div class="slider-label">旋转灵敏度 <span class="val">{{ sensitivity.toFixed(1) }}</span></div>
          <input type="range" min="0.2" max="3" step="0.1" v-model.number="sensitivity" />
        </div>
      </div>

      <!-- 位置显示 -->
      <div class="section">
        <div class="section-title">实时状态</div>
        <div class="info-row"><span class="k">经度</span><span class="v">{{ status.lng.toFixed(6) }}°</span></div>
        <div class="info-row"><span class="k">纬度</span><span class="v">{{ status.lat.toFixed(6) }}°</span></div>
        <div class="info-row"><span class="k">AGL 离地</span><span class="v">{{ status.agl.toFixed(1) }} m</span></div>
        <div class="info-row"><span class="k">椭球高度</span><span class="v">{{ status.ellipsoid.toFixed(1) }} m</span></div>
        <div class="info-row"><span class="k">地形高程</span><span class="v">{{ status.terrain.toFixed(1) }} m</span></div>
        <div class="info-row"><span class="k">Heading</span><span class="v">{{ status.heading.toFixed(1) }}°</span></div>
        <div class="info-row"><span class="k">Pitch</span><span class="v">{{ status.pitch.toFixed(1) }}°</span></div>
      </div>

      <!-- 快捷定位 -->
      <div class="section">
        <div class="section-title">快速定位</div>
        <div class="btn-group">
          <button class="btn" @click="spawnAt(116.397, 39.908, 100)">北京故宫</button>
          <button class="btn" @click="spawnAt(121.473, 31.230, 100)">上海外滩</button>
          <button class="btn" @click="spawnAt(86.925, 27.988, 1000)">珠峰南坡</button>
          <button class="btn" @click="spawnAt(120.912, 23.564, 800)">阿里山</button>
        </div>
      </div>
    </div>

    <!-- 准星 -->
    <div class="crosshair">
      <div class="cross-h"></div>
      <div class="cross-v"></div>
      <div class="cross-dot"></div>
    </div>

    <!-- 顶部状态栏 -->
    <div class="topbar">
      <span class="status-dot"></span>
      <span class="status-text">{{ mode === 'ground' ? '贴地漫游中' : '飞行漫游中' }}</span>
      <span class="fps-label">FPS {{ fps.toFixed(0) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue';
import * as Cesium from 'cesium';

declare global {
  interface Window {
    Cesium: typeof Cesium;
    viewer: Cesium.Viewer;
  }
}

window.Cesium = Cesium;

const viewer = shallowRef<Cesium.Viewer | null>(null);

// ============ 参数 ============
type Mode = 'ground' | 'fly';
const mode = ref<Mode>('ground');
const speed = ref(80); // m/s（贴地模式自动钳住）
const aglHeight = ref(5); // AGL 离地高度
const sensitivity = ref(1.0);

// ============ 内部状态 ============
const fps = ref(0);
let currentAgl = 5;

// 相机在 ENU 局部空间的姿态
// ENU 坐标系：x=东, y=北, z=上
let yaw = 0; // 绕 up(z) 轴的偏航，0=朝正北
let pitch = -0.15; // 绕 right(x) 轴的俯仰，负值表示俯视地表

// 世界系当前位置 / up
const currentPos = new Cesium.Cartesian3();
const worldUp = new Cesium.Cartesian3();

// 按键状态
const keys: Record<string, boolean> = {};

// 鼠标状态
let mouseDown = false;
let activePointerId: number | null = null;
let lastMouseX = 0;
let lastMouseY = 0;

// 地形采样缓存
let cachedTerrain = 0;

// 主循环
let rafId = 0;
let lastFrameTs = 0;
let frameCount = 0;
let fpsSampleAt = 0;

// ============ 状态展示 ============
const status = reactive({
  lng: 0,
  lat: 0,
  agl: 0,
  ellipsoid: 0,
  terrain: 0,
  heading: 0,
  pitch: 0,
});

function getViewer(): Cesium.Viewer {
  if (!viewer.value) throw new Error('Viewer 尚未初始化');
  return viewer.value;
}

function setMode(m: Mode) {
  mode.value = m;
  if (m === 'ground') currentAgl = aglHeight.value;
  else currentAgl = Math.max(currentAgl, aglHeight.value);
}

/**
 * 在指定经纬度生成相机位置，高度以"椭球绝对高"传入。
 * 若地形可用，会先采样真实高程再加上目标高度。
 */
function spawnAt(lng: number, lat: number, heightAboveEllipsoid = 100) {
  const v = getViewer();
  const carto = Cesium.Cartographic.fromDegrees(lng, lat);
  const sampledHeight = v.scene.sampleHeight(carto);
  const globeHeight = v.scene.globe.getHeight(carto);
  const terrain = Cesium.defined(sampledHeight)
    ? sampledHeight
    : Cesium.defined(globeHeight)
      ? globeHeight
      : 0;

  const targetHeight = terrain + heightAboveEllipsoid;

  Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, targetHeight, Cesium.Ellipsoid.WGS84, currentPos);
  currentAgl = heightAboveEllipsoid;
  aglHeight.value = heightAboveEllipsoid;
  cachedTerrain = terrain;
  yaw = 0;
  pitch = -0.2;
}

/** 采样当前经纬度的地形高程。双通道：sampleHeight → globe.getHeight。 */
function sampleTerrainNow(position = currentPos): number {
  const v = getViewer();
  const carto = v.scene.globe.ellipsoid.cartesianToCartographic(position);
  const h1 = v.scene.sampleHeight(carto);
  if (Cesium.defined(h1)) { cachedTerrain = h1; return h1; }
  const h2 = v.scene.globe.getHeight(carto);
  if (Cesium.defined(h2)) { cachedTerrain = h2; return h2; }
  return cachedTerrain;
}

// ============ 输入监听 ============
function onKeyDown(e: KeyboardEvent) {
  const target = e.target;
  if (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, button, textarea, select'))
  ) {
    return;
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) {
    e.preventDefault();
  }
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'F1') setMode('fly');
  if (e.key === 'F2') setMode('ground');
  if (e.key === 'r' || e.key === 'R') spawnAt(116.397, 39.908, 100);
  if (e.key === 'ArrowUp') pitch = Math.min(pitch + 0.02, Math.PI / 2 - 0.05);
  if (e.key === 'ArrowDown') pitch = Math.max(pitch - 0.02, -Math.PI / 2 + 0.05);
  if (e.key === 'ArrowLeft') yaw -= 0.015;
  if (e.key === 'ArrowRight') yaw += 0.015;
}
function onKeyUp(e: KeyboardEvent) {
  keys[e.key.toLowerCase()] = false;
}
function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return;
  mouseDown = true;
  activePointerId = e.pointerId;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  getViewer().canvas.setPointerCapture(e.pointerId);
  e.preventDefault();
  e.stopImmediatePropagation();
}
function onPointerMove(e: PointerEvent) {
  if (!mouseDown || e.pointerId !== activePointerId) return;
  const dx = e.clientX - lastMouseX;
  const dy = e.clientY - lastMouseY;
  lastMouseX = e.clientX;
  lastMouseY = e.clientY;
  if (dx === 0 && dy === 0) return;
  // yaw 绕 up(z) 轴旋转
  yaw += dx * 0.003 * sensitivity.value;
  // pitch 绕 right(x) 轴旋转
  pitch -= dy * 0.003 * sensitivity.value;
  pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, pitch));
}
function onPointerUp(e: PointerEvent) {
  if (e.pointerId !== activePointerId) return;
  mouseDown = false;
  activePointerId = null;
}
function onWindowBlur() {
  mouseDown = false;
  activePointerId = null;
}
function onWheel(e: WheelEvent) {
  const delta = e.deltaY > 0 ? -2 : 2;
  aglHeight.value = Math.max(1, Math.min(5000, aglHeight.value + delta));
  if (mode.value === 'fly') currentAgl = aglHeight.value;
  // 阻止 Cesium 默认的滚轮缩放
  e.preventDefault();
  e.stopPropagation();
}

// ============ 主循环 ============
function tick(now: number) {
  rafId = requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - lastFrameTs) / 1000);
  lastFrameTs = now;
  frameCount++;
  if (now - fpsSampleAt > 500) {
    fps.value = (frameCount * 1000) / (now - fpsSampleAt);
    frameCount = 0;
    fpsSampleAt = now;
  }
  update(dt);
}

/**
 * 核心更新流程：
 *   1) 根据当前 yaw/pitch 在 ENU 局部空间算出 forward / right / up
 *   2) WASD 累积位移（世界系）
 *   3) 贴地模式下强制 AGL 高度
 *   4) 用 camera.setView({destination, orientation: {direction, up}}) 把相机放到新位置
 */
function update(dt: number) {
  const v = getViewer();

  // ---- 1. ENU 变换矩阵 ----
  const enu = Cesium.Transforms.eastNorthUpToFixedFrame(currentPos);

  // Matrix4.getColumn 返回 Cartesian4，w=0 表示方向向量
  const tmp4x = new Cesium.Cartesian4();
  const tmp4y = new Cesium.Cartesian4();
  const tmp4z = new Cesium.Cartesian4();
  Cesium.Matrix4.getColumn(enu, 0, tmp4x);
  Cesium.Matrix4.getColumn(enu, 1, tmp4y);
  Cesium.Matrix4.getColumn(enu, 2, tmp4z);

  const enuX = new Cesium.Cartesian3(tmp4x.x, tmp4x.y, tmp4x.z); // 东
  const enuY = new Cesium.Cartesian3(tmp4y.x, tmp4y.y, tmp4y.z); // 北
  const enuZ = new Cesium.Cartesian3(tmp4z.x, tmp4z.y, tmp4z.z); // 上

  Cesium.Cartesian3.normalize(enuX, enuX);
  Cesium.Cartesian3.normalize(enuY, enuY);
  Cesium.Cartesian3.normalize(enuZ, enuZ);
  worldUp.x = enuZ.x; worldUp.y = enuZ.y; worldUp.z = enuZ.z;

  // ---- 2. 局部空间里的 forward ----
  // ENU 局部：x=东, y=北, z=上
  // 相机初始朝正北方 → (0, 1, 0)
  // 先 pitch（绕 x 轴），再 yaw（绕 z 轴）
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // pitch 绕 x：y' = y*cosP - z*sinP, z' = y*sinP + z*cosP
  let fx = 0, fy = 1, fz = 0;
  const fy1 = fy * cosP - fz * sinP;
  const fz1 = fy * sinP + fz * cosP;
  fy = fy1; fz = fz1;
  // yaw 绕 z：x' = x*cosY + y*sinY, y' = -x*sinY + y*cosY
  const fx2 = fx * cosY + fy * sinY;
  const fy2 = -fx * sinY + fy * cosY;
  fx = fx2; fy = fy2;

  // ---- 3. 转到世界系 ----
  // forward_world = fx*enuX + fy*enuY + fz*enuZ
  const wx = enuX.x * fx + enuY.x * fy + enuZ.x * fz;
  const wy = enuX.y * fx + enuY.y * fy + enuZ.y * fz;
  const wz = enuX.z * fx + enuY.z * fy + enuZ.z * fz;
  const worldForward = new Cesium.Cartesian3(wx, wy, wz);

  // right 始终朝东（相机右看 = ENU 的 x 方向）
  const worldRight = new Cesium.Cartesian3(
    enuX.x * cosY - enuY.x * sinY,
    enuX.y * cosY - enuY.y * sinY,
    enuX.z * cosY - enuY.z * sinY,
  );

  // ---- 4. WASD 累积位移 ----
  const newPos = new Cesium.Cartesian3();
  const step = speed.value * dt;
  let dx = 0, dy = 0, dz = 0;
  if (keys['w']) { dx += wx * step; dy += wy * step; dz += wz * step; }
  if (keys['s']) { dx -= wx * step; dy -= wy * step; dz -= wz * step; }
  if (keys['d']) { dx += worldRight.x * step; dy += worldRight.y * step; dz += worldRight.z * step; }
  if (keys['a']) { dx -= worldRight.x * step; dy -= worldRight.y * step; dz -= worldRight.z * step; }
  // 上/下 用世界 up 方向（避免低头时变成"往前爬"）
  let verticalStep = 0;
  if (keys[' ']) verticalStep += step * 0.6;
  if (keys['shift']) verticalStep -= step * 0.6;
  dx += worldUp.x * verticalStep;
  dy += worldUp.y * verticalStep;
  dz += worldUp.z * verticalStep;

  newPos.x = currentPos.x + dx;
  newPos.y = currentPos.y + dy;
  newPos.z = currentPos.z + dz;

  // ---- 5. 贴地模式 ----
  if (mode.value === 'ground') {
    const carto = v.scene.globe.ellipsoid.cartesianToCartographic(newPos);
    const terrain = sampleTerrainNow(newPos);
    const fixedHeight = terrain + aglHeight.value;
    Cesium.Cartesian3.fromRadians(carto.longitude, carto.latitude, fixedHeight, Cesium.Ellipsoid.WGS84, newPos);
    currentAgl = aglHeight.value;
  } else {
    // 飞行模式也顺便算 AGL 显示
    const carto = v.scene.globe.ellipsoid.cartesianToCartographic(newPos);
    const terrain = sampleTerrainNow();
    currentAgl = carto.height - terrain;
  }

  currentPos.x = newPos.x;
  currentPos.y = newPos.y;
  currentPos.z = newPos.z;

  // ---- 6. 应用到 Cesium Camera ----
  // setView 支持 {destination, orientation: {direction, up}}
  v.camera.setView({
    destination: currentPos,
    orientation: {
      direction: worldForward,
      up: worldUp,
    },
  });

  // ---- 7. 状态显示 ----
  const carto = v.scene.globe.ellipsoid.cartesianToCartographic(currentPos);
  const terrain = sampleTerrainNow();
  status.lng = Cesium.Math.toDegrees(carto.longitude);
  status.lat = Cesium.Math.toDegrees(carto.latitude);
  status.ellipsoid = carto.height;
  status.agl = currentAgl;
  status.terrain = terrain;
  // Cesium heading 东为正，我们 yaw 北为正 → 差一个符号
  status.heading = Cesium.Math.toDegrees(-yaw);
  status.pitch = Cesium.Math.toDegrees(-pitch);
}

// ============ 生命周期 ============
let stopPreRender: (() => void) | null = null;

onMounted(() => {
  Cesium.Camera.DEFAULT_VIEW_RECTANGLE = Cesium.Rectangle.fromDegrees(75.0, 0.0, 140.0, 60.0);

  const ionAccessToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
  if (ionAccessToken) Cesium.Ion.defaultAccessToken = ionAccessToken;

  const imageryProvider = Cesium.ArcGisMapServerImageryProvider.fromUrl(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer',
  ).catch((error) => {
    console.error('高清影像加载失败，回退到 Cesium Natural Earth 底图', error);
    return Cesium.TileMapServiceImageryProvider.fromUrl(
      Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII'),
    );
  });
  const worldTerrain = Cesium.Terrain.fromWorldTerrain();
  worldTerrain.errorEvent.addEventListener((error) => {
    console.error('Cesium World Terrain 加载失败，请检查 Cesium ion token', error);
  });
  const currentViewer = new Cesium.Viewer('cesiumContainer', {
    baseLayerPicker: false,
    baseLayer: Cesium.ImageryLayer.fromProviderAsync(imageryProvider),
    terrain: worldTerrain,
    animation: false,
    timeline: false,
    fullscreenButton: false,
    homeButton: false,
    geocoder: false,
    navigationHelpButton: false,
    sceneModePicker: false,
  });

  viewer.value = currentViewer;
  window.viewer = currentViewer;
  currentViewer.scene.debugShowFramesPerSecond = true;
  currentViewer.scene.screenSpaceCameraController.enableInputs = false;
  currentViewer.scene.globe.enableLighting = true;
  currentViewer.scene.globe.maximumScreenSpaceError = 3;
  currentViewer.scene.globe.depthTestAgainstTerrain = true;

  const initialPosition = Cesium.Cartesian3.fromDegrees(116.397, 39.908, 50);
  Cesium.Cartesian3.clone(initialPosition, currentPos);
  currentViewer.camera.setView({
    destination: initialPosition,
    orientation: {
      heading: 0,
      pitch: Cesium.Math.toRadians(-35),
      roll: 0,
    },
  });

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onWindowBlur);
  currentViewer.canvas.addEventListener('pointerdown', onPointerDown, true);
  currentViewer.canvas.addEventListener('pointermove', onPointerMove, true);
  currentViewer.canvas.addEventListener('pointerup', onPointerUp, true);
  currentViewer.canvas.addEventListener('pointercancel', onPointerUp, true);
  currentViewer.canvas.addEventListener('wheel', onWheel, { passive: false, capture: true });

  // 启动主循环
  lastFrameTs = performance.now();
  fpsSampleAt = lastFrameTs;
  rafId = requestAnimationFrame(tick);

});

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  stopPreRender?.();
  stopPreRender = null;
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('blur', onWindowBlur);
  if (viewer.value) {
    viewer.value.canvas.removeEventListener('pointerdown', onPointerDown, true);
    viewer.value.canvas.removeEventListener('pointermove', onPointerMove, true);
    viewer.value.canvas.removeEventListener('pointerup', onPointerUp, true);
    viewer.value.canvas.removeEventListener('pointercancel', onPointerUp, true);
    viewer.value.canvas.removeEventListener('wheel', onWheel, true);
    if (!viewer.value.isDestroyed()) viewer.value.destroy();
  }
});
</script>

<style scoped>


@keyframes pulse {
  0%, 100% { opacity: 1; }

  50% { opacity: 0.4; }
}

.fps-demo {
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

/* 左侧面板 */
.control-panel {
  position: absolute;
  z-index: 10;
  top: 12px;
  left: 12px;
  width: 310px;
  max-height: calc(100vh - 110px);
  padding: 14px 16px;
  overflow-y: auto;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 10px;
  background: rgb(18 22 32 / 93%);
  box-shadow: 0 4px 20px rgb(0 0 0 / 45%);
  color: #e8edf5;
  font-size: 13px;
}

.control-panel::-webkit-scrollbar {
  width: 6px;
}

.control-panel::-webkit-scrollbar-thumb {
  border-radius: 3px;
  background: rgb(120 160 220 / 40%);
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

.help-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 8px;
  margin-bottom: 4px;
  color: #b0c4de;
  font-size: 12px;
}

.help-item {
  display: flex;
  align-items: center;
  gap: 6px;
}

kbd {
  padding: 1px 6px;
  border: 1px solid rgb(255 255 255 / 15%);
  border-radius: 3px;
  background: rgb(255 255 255 / 10%);
  font-family: 'SF Mono', Menlo, Consolas, monospace;
  font-size: 11px;
}

.btn-group {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.btn {
  flex: 1 1 calc(50% - 6px);
  min-width: 120px;
  padding: 7px 10px;
  transition: all 0.2s;
  border: 1px solid rgb(120 160 220 / 40%);
  border-radius: 6px;
  background: rgb(80 120 180 / 25%);
  color: #e8edf5;
  font-size: 12px;
  cursor: pointer;
}

.btn:hover {
  border-color: rgb(150 200 255 / 70%);
  background: rgb(100 150 220 / 50%);
}

.btn.active {
  border-color: #63b3ff;
  background: rgb(60 150 255 / 55%);
  box-shadow: 0 0 8px rgb(80 160 255 / 60%);
}

/* 滑块 */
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

input[type='range']:disabled {
  opacity: 0.45;
}

/* 状态行 */
.info-row {
  display: flex;
  justify-content: space-between;
  padding: 2px 0;
}

.info-row .k {
  color: #89a;
}

.info-row .v {
  color: #dfe6f0;
  font-family: 'SF Mono', Menlo, Consolas, monospace;
  font-size: 12px;
}

/* 准星 */
.crosshair {
  position: absolute;
  z-index: 5;
  top: 50%;
  left: 50%;
  width: 32px;
  height: 32px;
  transform: translate(-50%, -50%);
  opacity: 0.85;
  pointer-events: none;
}

.cross-h,
.cross-v {
  position: absolute;
  background: rgb(255 255 255 / 80%);
  box-shadow: 0 0 2px rgb(0 0 0 / 50%);
}

.cross-h {
  top: 50%;
  left: 0;
  width: 100%;
  height: 1px;
  transform: translateY(-50%);
}

.cross-v {
  top: 0;
  left: 50%;
  width: 1px;
  height: 100%;
  transform: translateX(-50%);
}

.cross-dot {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 3px;
  height: 3px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: #ff5a5f;
  box-shadow: 0 0 2px #000;
}

/* 顶部状态栏 */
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
  gap: 8px;
}

.status-dot {
  width: 8px;
  height: 8px;
  animation: pulse 1.5s infinite;
  border-radius: 50%;
  background: #4ade80;
  box-shadow: 0 0 6px #4ade80;
}

.status-text {
  color: #b0c4de;
}

.fps-label {
  margin-left: 6px;
  color: #ffd666;
}
</style>
