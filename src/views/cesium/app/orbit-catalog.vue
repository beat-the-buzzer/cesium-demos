<template>
  <div class="os-page">
    <!-- 工具条 -->
    <div class="os-bar">
      <div class="os-field">
        <label>轨道类型</label>
        <Select v-model:value="orbitType" style="width: 130px">
          <Select.Option v-for="o in ['全目录', 'LEO', 'MEO', 'GEO']" :key="o" :value="o">{{ o }}</Select.Option>
        </Select>
      </div>
      <div class="os-field">
        <label>显示密度</label>
        <Select v-model:value="density" style="width: 150px">
          <Select.Option :value="30">精简（30）</Select.Option>
          <Select.Option :value="90">标准（90）</Select.Option>
          <Select.Option :value="300">高密度（300）</Select.Option>
        </Select>
      </div>
      <div class="os-spacer"></div>
      <Button @click="layerDialog = true"><SettingOutlined />图层控制</Button>
      <Button type="primary" @click="refresh"><ReloadOutlined />刷新态势</Button>
    </div>

    <!-- 态势场景 -->
    <div class="os-scene">
      <div class="os-scene-hd">
        <span class="os-scene-t">海量目录轨道态势</span>
        <span class="os-scene-sub">全目录目标轨道分布 · 实时位置推演</span>
        <span class="os-scene-badge">{{ orbitType }} · 显示 {{ density }} 个目标 · Cesium 三维</span>
      </div>
      <div class="os-canvas-wrap">
        <div ref="sceneRef" class="os-canvas"></div>
        <div class="os-legend">
          <span><i style="background: #6fd6ff"></i>LEO 低轨目标</span>
          <span><i style="background: #7affc8"></i>MEO 中轨目标</span>
          <span><i style="background: #ffd479"></i>GEO 同步带目标</span>
          <span><i class="tri"></i>地面观测站</span>
        </div>
        <div class="os-tip">左键拖拽旋转 · 滚轮缩放 · Cesium 三维地球</div>
      </div>
      <div class="os-kpis">
        <span>目录目标 <b>1,342</b></span>
        <span>当前显示 <b>{{ shown }}</b></span>
        <span>时间加速 <b>×60</b></span>
        <span>推演模型 <b>圆轨道二体推演</b></span>
        <span>渲染引擎 <b>Cesium 3D</b></span>
      </div>
    </div>

    <Modal v-model:open="layerDialog" title="态势图层控制" width="520px" :footer="null">
      <Table :columns="layerColumns" :data-source="layers" size="small" bordered :pagination="false" row-key="key">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'on'">
            <Switch v-model:checked="record.on" size="small" />
          </template>
          <template v-else-if="column.key === 'opacity'">
            <Slider v-model:value="record.opacity" :max="100" size="small" />
          </template>
        </template>
      </Table>
      <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px">
        <Button @click="layerDialog = false">取消</Button>
        <Button type="primary" @click="applyLayer">应用</Button>
      </div>
    </Modal>
  </div>
</template>

<script setup name="SituationOrbit">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Button, message, Modal, Select, Slider, Switch, Table } from 'ant-design-vue'
import { ReloadOutlined, SettingOutlined } from '@ant-design/icons-vue'
import { createScene } from './engine.js'

const orbitType = ref('全目录')
const density = ref(90)
const sceneRef = ref(null)
const layerDialog = ref(false)
const shown = ref(90)

const layers = ref([
  { key: 'orbit', name: '轨道线图层', type: '轨道', on: true, opacity: 80 },
  { key: 'point', name: '目标点位图层', type: '点位', on: true, opacity: 100 },
  { key: 'station', name: '地面站图层', type: '站点', on: true, opacity: 90 },
  { key: 'warning', name: '预警区域图层', type: '区域', on: false, opacity: 60 }
])

const layerColumns = [
  { title: '图层', dataIndex: 'name', width: 150 },
  { title: '类型', dataIndex: 'type', width: 90 },
  { title: '可见', key: 'on', width: 90, align: 'center' },
  { title: '透明度', key: 'opacity', dataIndex: 'opacity' }
]

let scene = null

function mountScene() {
  if (!sceneRef.value) return
  if (scene) scene.destroy()
  const n = orbitType.value === 'LEO' ? Math.round(density.value * 0.5)
    : orbitType.value === 'MEO' ? Math.round(density.value * 0.28)
      : orbitType.value === 'GEO' ? Math.round(density.value * 0.22)
        : density.value
  shown.value = n
  scene = createScene(sceneRef.value, {
    mode: 'catalog',
    orbitType: orbitType.value,
    density: n,
    onStats: s => {
      if (s && typeof s.count === 'number') shown.value = s.count
    }
  })
  layers.value.forEach(l => scene.setLayer(l.key, l.on, l.opacity))
}

onMounted(mountScene)
onBeforeUnmount(() => {
  if (scene) scene.destroy()
  scene = null
})
watch([orbitType, density], () => mountScene())

function refresh() {
  mountScene()
  message.success('态势已刷新：轨道根数更新至 11-02 10:08')
}
function applyLayer() {
  layers.value.forEach(l => scene && scene.setLayer(l.key, l.on, l.opacity))
  layerDialog.value = false
  message.success('图层配置已应用')
}
</script>

<style scoped lang="scss">
.os-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.os-bar {
  display: flex;
  align-items: center;
  padding: 12px 14px;
  border: 1px solid var(--bcs-line, #e8edf5);
  border-radius: 10px;
  background: var(--bcs-bg-panel, #fff);
  gap: 16px;

  .os-field {
    display: flex;
    align-items: center;
    gap: 8px;

    label {
      color: var(--bcs-text-dim, #7387a4);
      font-size: 12px;
      white-space: nowrap;
    }
  }

  .os-spacer {
    flex: 1;
  }
}

.os-scene {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--bcs-line, #e8edf5);
  border-radius: 10px;
  background: #04101f;
}

.os-scene-hd {
  display: flex;
  align-items: center;
  padding: 10px 14px;
  border-bottom: 1px solid rgb(74 150 214 / 22%);
  background: linear-gradient(90deg, rgb(17 48 82 / 95%), rgb(8 24 42 / 90%));
  gap: 10px;

  .os-scene-t {
    padding-left: 8px;
    border-left: 3px solid #3ab8ff;
    color: #e6f4ff;
    font-size: 13px;
    font-weight: 600;
  }

  .os-scene-sub {
    color: #7ea6c9;
    font-size: 11.5px;
  }

  .os-scene-badge {
    margin-left: auto;
    padding: 2px 8px;
    border: 1px solid rgb(58 184 255 / 28%);
    border-radius: 9px;
    background: rgb(58 184 255 / 12%);
    color: #9fd6ff;
    font-size: 11px;
  }
}

.os-canvas-wrap {
  position: relative;
  height: calc(100vh - 332px);
  min-height: 420px;
}

.os-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;

  :deep(.cesium-viewer),
  :deep(.cesium-viewer-cesiumWidgetContainer),
  :deep(.cesium-widget),
  :deep(.cesium-widget canvas) {
    width: 100%;
    height: 100%;
  }

  :deep(.cesium-viewer-bottom) {
    display: none;
  }

  :deep(.cesium-widget canvas) {
    outline: none;
  }
}

.os-legend {
  display: flex;
  position: absolute;
  z-index: 3;
  top: 12px;
  right: 14px;
  flex-direction: column;
  padding: 10px 12px;
  border: 1px solid rgb(74 150 214 / 22%);
  border-radius: 8px;
  background: rgb(6 20 36 / 62%);
  color: #a8c6e0;
  font-size: 11px;
  gap: 6px;

  span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  i {
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;

    &.tri {
      width: 0;
      height: 0;
      border-right: 4px solid transparent;
      border-bottom: 7px solid #9fd6ff;
      border-left: 4px solid transparent;
      border-radius: 0;
    }
  }
}

.os-tip {
  position: absolute;
  z-index: 3;
  right: 14px;
  bottom: 12px;
  padding: 3px 8px;
  border-radius: 6px;
  background: rgb(6 20 36 / 55%);
  color: #7ea6c9;
  font-size: 11px;
}

.os-kpis {
  display: flex;
  flex-wrap: wrap;
  padding: 10px 16px;
  border-top: 1px solid rgb(74 150 214 / 22%);
  background: #071627;
  color: #7ea6c9;
  font-size: 11.5px;
  gap: 26px;

  b {
    margin-left: 4px;
    color: #cfe8ff;
    font-weight: 600;
  }
}
</style>
