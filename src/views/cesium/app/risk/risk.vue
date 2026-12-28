<template>
  <div>
    <div id="cesiumContainer"></div>
  </div>
</template>

<script setup lang="ts">

import { onMounted, shallowRef } from 'vue';
import * as Cesium from 'cesium';
import * as satellite from 'satellite.js';

window.Cesium = Cesium; // 将 Cesium 挂载到全局，方便调试


onMounted(() => {
  // console.log(Cesium)
  // Cesium.Ion.defaultAccessToken = 'YOUR_TOKEN_HERE';
  const currentViewer = new Cesium.Viewer('cesiumContainer', {
    
  });

});

</script>


<style scoped>
#cesiumContainer {
  width: 100%;
  height: calc(100vh - 80px);
  margin: 0;
  padding: 0;
  overflow: hidden;
}

/* 自定义控制栏样式 */
.custom-controls {
  display: flex;
  position: absolute;
  z-index: 100;
  top: 20px;
  left: 20px;
  gap: 10px;
}

</style>
