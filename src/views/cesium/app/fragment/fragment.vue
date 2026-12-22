<template>
  <div class="fragment-page">
    <div id="cesium-container"></div>
    <transition name="fade">
      <div v-show="loading" class="loading">
        <div class="spinner"></div>
        <div class="loading-text">
          {{ dataReady ? '正在绘制碎片' : '正在生成碎片数据' }}
          <template v-if="dataReady">
            {{ loadedFragments.toLocaleString() }} / {{ totalFragments.toLocaleString() }}
          </template>
        </div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, ref, shallowRef } from 'vue';
  import * as Cesium from 'cesium';
  import { onCLS, onINP, onLCP, type Metric } from 'web-vitals';

  import { FRAGMENT_COUNT, FRAGMENT_FIELDS, FRAGMENT_STRIDE } from './fragmentData';
  import FragmentDataWorker from './fragmentData.worker?worker';

  window.Cesium = Cesium; // 将 Cesium 挂载到全局，方便调试
  const webVitalsWindow = window as Window & { __fragmentWebVitalsRegistered?: boolean };
  const viewer = shallowRef<Cesium.Viewer | null>(null);
  const loading = ref(true);
  const dataReady = ref(false);
  const loadedFragments = ref(0);
  const totalFragments = FRAGMENT_COUNT;
  const BATCH_SIZE = 500;

  let collection: Cesium.BillboardCollection | null = null;
  let fragmentWorker: Worker | null = null;
  let fragmentValues: Float64Array | null = null;
  let removePreRender: (() => void) | null = null;
  let removePostRender: (() => void) | null = null;
  let fallbackTimer: number | null = null;
  let batchFrame: number | null = null;

  function reportWebVital(metric: Metric) {
    console.info(`[web-vitals] ${metric.name}`, {
      value: metric.value,
      rating: metric.rating,
      id: metric.id,
    });
  }

  // 碎片运动速度倍率：真实轨道一圈约 90 分钟，乘以该系数后在数秒到数十秒内完成一圈，
  // 保持连续平滑的同时让运动清晰可见。仅作用于展示层，不影响 fragmentData 的物理含义。
  const SPEED_SCALE = 100;

  // 预计算每块碎片在 ECEF 下的轨道基向量 u / v（已乘半长轴）
  interface Orbit {
    u: Cesium.Cartesian3;
    v: Cesium.Cartesian3;
    phase: number;
    speed: number;
  }

  const RADAR_RANGE = 3_000_000;
  const RADAR_HEIGHT = 2_400_000;
  const RADAR_STATIONS = [
    { name: '北京雷达站', longitude: 116.4074, latitude: 39.9042 },
    { name: '三亚雷达站', longitude: 109.5119, latitude: 18.2528 },
    { name: '喀什雷达站', longitude: 75.9898, latitude: 39.4704 },
    { name: '漠河雷达站', longitude: 122.5388, latitude: 52.9722 },
  ];

  function registerWebVitals() {
    if (!webVitalsWindow.__fragmentWebVitalsRegistered) {
      onLCP(reportWebVital);
      onINP(reportWebVital);
      onCLS(reportWebVital);
      webVitalsWindow.__fragmentWebVitalsRegistered = true;
    }
  }

  function createViewer(): Cesium.Viewer {
    const currentViewer = new Cesium.Viewer('cesium-container', {
      baseLayerPicker: false,
      baseLayer: Cesium.ImageryLayer.fromProviderAsync(
        Cesium.TileMapServiceImageryProvider.fromUrl(
          Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII'),
        ),
      ),
    });

    viewer.value = currentViewer;
    window.viewer = currentViewer; // 将 Cesium Viewer 实例挂载到全局，方便调试
    currentViewer.scene.debugShowFramesPerSecond = true; // 展示 fps
    (currentViewer.cesiumWidget.creditContainer as HTMLElement).style.display = 'none'; // 隐藏底部版权

    // 拉远视角，便于看到整个碎片壳
    currentViewer.camera.setView({
      destination: Cesium.Cartesian3.fromDegrees(105, 20, 22_000_000),
    });

    return currentViewer;
  }

  function addRadarStations(currentViewer: Cesium.Viewer) {
    const radarColor = new Cesium.Color(1, 0.12, 0.1, 1);
    RADAR_STATIONS.forEach((station) => {
      const stationPosition = Cesium.Cartesian3.fromDegrees(station.longitude, station.latitude);
      const coneCenter = Cesium.Cartesian3.fromDegrees(
        station.longitude,
        station.latitude,
        RADAR_HEIGHT / 2,
      );
      const orientation = Cesium.Transforms.headingPitchRollQuaternion(
        coneCenter,
        new Cesium.HeadingPitchRoll(0, 0, 0),
      );

      currentViewer.entities.add({
        name: `${station.name}空域覆盖`,
        position: coneCenter,
        orientation,
        cylinder: {
          length: RADAR_HEIGHT,
          topRadius: RADAR_RANGE,
          bottomRadius: 0,
          material: radarColor.withAlpha(0.17),
          outline: true,
          outlineColor: radarColor.withAlpha(0.7),
          numberOfVerticalLines: 32,
          slices: 128,
        },
      });

      currentViewer.entities.add({
        name: station.name,
        position: stationPosition,
        point: {
          pixelSize: 10,
          color: radarColor,
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
        label: {
          text: station.name,
          font: '13px sans-serif',
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          showBackground: true,
          backgroundColor: radarColor.withAlpha(0.72),
          pixelOffset: new Cesium.Cartesian2(0, -18),
        },
      });
    });
  }

  function createFragmentTexture(): HTMLCanvasElement {
    // 白色方块纹理：本身纯白，由 billboard 的 color 上色，得到彩色小方块
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 4, 4);

    return canvas;
  }

  interface FragmentRuntime {
    addNextBatch: () => void;
    update: () => void;
  }

  function createFragmentRuntime(
    currentViewer: Cesium.Viewer,
    image: HTMLCanvasElement,
  ): FragmentRuntime {
    collection = currentViewer.scene.primitives.add(new Cesium.BillboardCollection());

    const orbits: Orbit[] = [];
    const positions: Cesium.Cartesian3[] = [];
    const billboards: Cesium.Billboard[] = [];

    let nextFragmentIndex = 0;
    const addNextBatch = () => {
      const values = fragmentValues;
      if (!values) return;

      const endIndex = Math.min(nextFragmentIndex + BATCH_SIZE, FRAGMENT_COUNT);
      for (let i = nextFragmentIndex; i < endIndex; i++) {
        const offset = i * FRAGMENT_STRIDE;
        const semiMajorAxis = values[offset + FRAGMENT_FIELDS.semiMajorAxis];
        const inclination = values[offset + FRAGMENT_FIELDS.inclination];
        const raan = values[offset + FRAGMENT_FIELDS.raan];
        const phase = values[offset + FRAGMENT_FIELDS.phase];
        const speed = values[offset + FRAGMENT_FIELDS.speed];
        const cosR = Math.cos(raan);
        const sinR = Math.sin(raan);
        const cosI = Math.cos(inclination);
        const sinI = Math.sin(inclination);

        // u = Rz(Ω)·(1,0,0) ； v = Rz(Ω)·(0, cos i, sin i) ，二者正交且已乘半长轴
        const u = new Cesium.Cartesian3(cosR * semiMajorAxis, sinR * semiMajorAxis, 0);
        const v = new Cesium.Cartesian3(
          -sinR * cosI * semiMajorAxis,
          cosR * cosI * semiMajorAxis,
          sinI * semiMajorAxis,
        );
        orbits.push({ u, v, phase, speed });

        // 初始位置（t=0）： pos = u·cos(phase) + v·sin(phase)
        const c0 = Math.cos(phase);
        const s0 = Math.sin(phase);
        const pos = new Cesium.Cartesian3(
          u.x * c0 + v.x * s0,
          u.y * c0 + v.y * s0,
          u.z * c0 + v.z * s0,
        );
        positions.push(pos);

        billboards.push(
          collection!.add({
            position: pos,
            image,
            width: values[offset + FRAGMENT_FIELDS.width],
            height: values[offset + FRAGMENT_FIELDS.height],
            color: new Cesium.Color(
              values[offset + FRAGMENT_FIELDS.red],
              values[offset + FRAGMENT_FIELDS.green],
              values[offset + FRAGMENT_FIELDS.blue],
              values[offset + FRAGMENT_FIELDS.alpha],
            ),
            sizeInMeters: false,
          }),
        );
      }

      nextFragmentIndex = endIndex;
      loadedFragments.value = endIndex;

      if (nextFragmentIndex < FRAGMENT_COUNT) {
        batchFrame = window.requestAnimationFrame(addNextBatch);
      } else {
        loading.value = false;
        fragmentWorker?.terminate();
        fragmentWorker = null;
        if (fallbackTimer !== null) {
          clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      }
    };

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

    return { addNextBatch, update };
  }

  function loadFragmentData(currentViewer: Cesium.Viewer, addNextBatch: () => void) {
    let firstFrameRendered = false;
    let loadingStarted = false;
    const startLoadingFragments = () => {
      if (loadingStarted || !firstFrameRendered || !dataReady.value || !fragmentValues) return;
      loadingStarted = true;
      removePostRender?.();
      removePostRender = null;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      batchFrame = window.requestAnimationFrame(addNextBatch);
    };

    const postListener = currentViewer.scene.postRender.addEventListener(() => {
      firstFrameRendered = true;
      startLoadingFragments();
    });
    removePostRender = () => currentViewer.scene.postRender.removeEventListener(postListener);
    fallbackTimer = window.setTimeout(() => {
      firstFrameRendered = true;
      startLoadingFragments();
    }, 8000);

    fragmentWorker = new FragmentDataWorker();
    const generationStartedAt = performance.now();
    fragmentWorker.onmessage = (event: MessageEvent<Float64Array>) => {
      fragmentValues = event.data;
      dataReady.value = true;
      console.info(`[fragment] generated ${FRAGMENT_COUNT.toLocaleString()} records`, {
        durationMs: Math.round(performance.now() - generationStartedAt),
      });
      startLoadingFragments();
    };
    fragmentWorker.onerror = (event) => {
      console.error('[fragment] data worker failed', event.message);
      loading.value = false;
      fragmentWorker?.terminate();
      fragmentWorker = null;
    };
    fragmentWorker.postMessage(null);
  }

  onMounted(() => {
    registerWebVitals(); // 注册 LCP、INP、CLS 性能指标采集

    const currentViewer = createViewer(); // 创建 Cesium 场景并设置初始视角

    addRadarStations(currentViewer); // 添加四个地面雷达站及其空域圆锥

    const fragmentRuntime = createFragmentRuntime(currentViewer, createFragmentTexture()); // 创建碎片集合及分批渲染逻辑
    const listener = currentViewer.scene.preRender.addEventListener(fragmentRuntime.update);
    removePreRender = () => currentViewer.scene.preRender.removeEventListener(listener); // 保存逐帧更新监听器的清理函数

    loadFragmentData(currentViewer, fragmentRuntime.addNextBatch); // 启动 Worker，并在首帧后分批加载碎片
  });

  onUnmounted(() => {
    fragmentWorker?.terminate();
    fragmentWorker = null;
    if (batchFrame !== null) {
      cancelAnimationFrame(batchFrame);
      batchFrame = null;
    }
    removePreRender?.();
    removePreRender = null;
    removePostRender?.();
    removePostRender = null;
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (viewer.value && collection) {
      viewer.value.scene.primitives.remove(collection);
      collection = null;
    }
    if (viewer.value) {
      viewer.value.destroy();
      viewer.value = null;
    }
  });
</script>

<style scoped>
  .fragment-page {
    position: relative;
    width: 100%;
  }

  #cesium-container {
    width: 100%;
    height: calc(100vh - 80px);
    margin: 0;
    padding: 0;
    overflow: hidden;
  }

  .loading {
    display: flex;
    position: absolute;
    z-index: 10;
    top: 16px;
    left: 50%;
    align-items: center;
    padding: 10px 14px;
    transform: translateX(-50%);
    background: rgb(11 16 32 / 82%);
    border-radius: 4px;
    gap: 10px;
    backdrop-filter: blur(2px);
  }

  .spinner {
    flex: 0 0 20px;
    width: 20px;
    height: 20px;
    animation: spin 0.9s linear infinite;
    border: 2px solid rgb(120 160 220 / 25%);
    border-radius: 50%;
    border-top-color: #60a5fa;
  }

  .loading-text {
    color: #c7d2fe;
    font-size: 14px;
    letter-spacing: 1px;
  }

  .fade-enter-active,
  .fade-leave-active {
    transition: opacity 0.35s ease;
  }

  .fade-enter-from,
  .fade-leave-to {
    opacity: 0;
  }

  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
