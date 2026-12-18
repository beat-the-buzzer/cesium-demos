<template>
  <div class="fragment-page">
    <div id="cesium-container"></div>
    <transition name="fade">
      <div v-show="loading" class="loading">
        <div class="spinner"></div>
        <div class="loading-text">正在加载碎片数据…</div>
      </div>
    </transition>
  </div>
</template>

<script setup lang="ts">
  import { onMounted, onUnmounted, ref, shallowRef } from 'vue';
  import * as Cesium from 'cesium';

  import { fragmentData } from './fragmentData';

  window.Cesium = Cesium; // 将 Cesium 挂载到全局，方便调试
  const viewer = shallowRef<Cesium.Viewer | null>(null);
  // 首次打开需加载 Cesium chunk 并创建数千个 billboard，用 loading 蒙层兜住这段空白
  const loading = ref(true);

  let collection: Cesium.BillboardCollection | null = null;
  let removePreRender: (() => void) | null = null;
  let removePostRender: (() => void) | null = null;
  let fallbackTimer: number | null = null;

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

  onMounted(() => {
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

    // 白色方块纹理：本身纯白，由 billboard 的 color 上色，得到彩色小方块
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 4, 4);

    collection = currentViewer.scene.primitives.add(new Cesium.BillboardCollection());

    const orbits: Orbit[] = [];
    const positions: Cesium.Cartesian3[] = [];
    const billboards: Cesium.Billboard[] = [];

    for (let i = 0; i < fragmentData.length; i++) {
      const f = fragmentData[i];
      const cosR = Math.cos(f.raan);
      const sinR = Math.sin(f.raan);
      const cosI = Math.cos(f.inclination);
      const sinI = Math.sin(f.inclination);
      const a = f.semiMajorAxis;

      // u = Rz(Ω)·(1,0,0) ； v = Rz(Ω)·(0, cos i, sin i) ，二者正交且已乘半长轴
      const u = new Cesium.Cartesian3(cosR * a, sinR * a, 0);
      const v = new Cesium.Cartesian3(-sinR * cosI * a, cosR * cosI * a, sinI * a);
      orbits.push({ u, v, phase: f.phase, speed: f.speed });

      // 初始位置（t=0）： pos = u·cos(phase) + v·sin(phase)
      const c0 = Math.cos(f.phase);
      const s0 = Math.sin(f.phase);
      const pos = new Cesium.Cartesian3(
        u.x * c0 + v.x * s0,
        u.y * c0 + v.y * s0,
        u.z * c0 + v.z * s0,
      );
      positions.push(pos);

      billboards.push(
        collection.add({
          position: pos,
          image: canvas,
          width: f.size[0],
          height: f.size[1],
          color: new Cesium.Color(f.color[0], f.color[1], f.color[2], f.color[3]),
          sizeInMeters: false,
        }),
      );
    }

    // 每帧按各自轨道根数更新位置，形成漂浮效果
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

    const listener = currentViewer.scene.preRender.addEventListener(update);
    removePreRender = () => currentViewer.scene.preRender.removeEventListener(listener);

    // 首帧真正渲染完成后关闭 loading（此时地球与碎片已绘制）
    const hideLoading = () => {
      if (!loading.value) return;
      loading.value = false;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      removePostRender?.();
      removePostRender = null;
    };
    const postListener = currentViewer.scene.postRender.addEventListener(hideLoading);
    removePostRender = () => currentViewer.scene.postRender.removeEventListener(postListener);
    // 兜底：后台标签页可能不触发 postRender，8s 后强制关闭，避免蒙层常驻
    fallbackTimer = window.setTimeout(hideLoading, 8000);
  });

  onUnmounted(() => {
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
      collection.destroy();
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
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: rgb(11 16 32 / 85%);
    inset: 0;
    gap: 16px;
    backdrop-filter: blur(2px);
  }

  .spinner {
    width: 48px;
    height: 48px;
    animation: spin 0.9s linear infinite;
    border: 4px solid rgb(120 160 220 / 25%);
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
