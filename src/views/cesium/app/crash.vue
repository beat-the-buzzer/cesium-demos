<template>
  <div class="cj-page">
    <!-- 工具条 -->
    <div class="cj-bar">
      <div class="cj-field">
        <label>交会事件</label>
        <Select v-model:value="eventId" style="width: 268px">
          <Select.Option v-for="e in events" :key="e.id" :value="e.id">{{ e.id }} · {{ e.a }} / {{ e.b }}</Select.Option>
        </Select>
      </div>
      <span class="cj-chip" :class="riskType">{{ current.risk }}风险 · Pc {{ current.pc }}</span>
      <div class="cj-spacer"></div>
      <Button @click="replay"><PlayCircleOutlined />轨道回放</Button>
      <Button type="primary" @click="genAdvice"><RocketOutlined />生成规避建议</Button>
    </div>

    <div class="cj-body">
      <!-- 三维态势 -->
      <div class="cj-scene">
        <div class="cj-scene-hd">
          <span class="cj-scene-t">交会态势</span>
          <span class="cj-scene-sub">{{ current.a }} · {{ current.b }}</span>
          <span class="cj-scene-badge">Cesium 三维推演 · 时间加速 ×60</span>
        </div>
        <div class="cj-canvas-wrap">
          <div ref="sceneRef" class="cj-canvas"></div>
          <div class="cj-legend">
            <span><i style="background: #6fd6ff"></i>{{ current.a }}</span>
            <span><i style="background: #ffb45a"></i>{{ current.b }}</span>
            <span><i class="dash"></i>相对距离</span>
          </div>
          <div class="cj-overlay">
            <span>实时距离 <b>{{ live.dist }}</b></span>
            <span>相对速度 <b>{{ live.speed }}</b></span>
            <span>TCA 倒计时 <b>{{ live.tcaIn }}</b></span>
            <span>标称最近距离 <b>{{ current.dist }} m</b></span>
            <span>最近时刻 <b>{{ current.time }}</b></span>
          </div>
        </div>
      </div>

      <!-- 参数 -->
      <div class="cj-side">
        <div class="cj-side-hd">
          <span class="cj-side-t">交会事件参数</span>
          <span class="cj-tag" :class="riskType">{{ current.risk }}风险</span>
        </div>
        <div class="cj-params">
          <div v-for="p in params" :key="p[0]" class="cj-param">
            <span class="k">{{ p[0] }}</span>
            <span class="v">{{ p[1] }}</span>
          </div>
        </div>
        <div class="cj-note">
          <InfoCircleFilled class="anticon" />
          <p>{{ current.advice }}</p>
        </div>
        <div class="cj-actions">
          <Button @click="replay"><LineChartOutlined />轨道回放</Button>
          <Button @click="exportReport"><DownloadOutlined />导出报告</Button>
        </div>
      </div>
    </div>

    <!-- 相对距离曲线 -->
    <div class="cj-panel">
      <div class="cj-panel-hd">
        <span class="cj-panel-t">交会过程相对距离</span>
        <span class="cj-panel-sub">以最近时刻 TCA 为 0 点，前后各 60 分钟</span>
      </div>
      <div class="cj-curve">
        <svg viewBox="0 0 900 150" preserveAspectRatio="none">
          <defs>
            <linearGradient id="cj-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="rgba(79,124,255,.26)" />
              <stop offset="100%" stop-color="rgba(79,124,255,0)" />
            </linearGradient>
          </defs>
          <g stroke="var(--bcs-line-soft, #eef2f8)" stroke-width="1">
            <line v-for="y in [30, 70, 110]" :key="y" x1="0" :y1="y" x2="900" :y2="y" />
          </g>
          <path d="M0,22 C90,40 150,96 250,118 C330,134 400,126 450,124 C500,126 560,132 640,116 C720,98 800,46 900,20 L900,150 L0,150 Z" fill="url(#cj-fill)" />
          <path d="M0,22 C90,40 150,96 250,118 C330,134 400,126 450,124 C500,126 560,132 640,116 C720,98 800,46 900,20" fill="none" stroke="#4f7cff" stroke-width="2" />
          <line x1="450" y1="8" x2="450" y2="142" stroke="#ff6b6b" stroke-width="1" stroke-dasharray="4 4" />
          <circle cx="450" cy="124" r="4" fill="#ff6b6b" />
          <text x="450" y="16" text-anchor="middle" font-size="11" fill="#d94a4a">TCA {{ current.time.slice(11) }}</text>
        </svg>
        <div class="cj-axis">
          <span>-60 min</span><span>-30 min</span><span>TCA</span><span>+30 min</span><span>+60 min</span>
        </div>
      </div>
      <div class="cj-kpis">
        <span>最小距离 <b>{{ current.dist }} m</b></span>
        <span>相对速度 <b>{{ current.speed }} km/s</b></span>
        <span>碰撞概率 <b>{{ current.pc }}</b></span>
        <span>判定阈值 <b>{{ current.threshold }}</b></span>
        <span>预警等级 <b>{{ current.risk }}</b></span>
      </div>
    </div>
  </div>
</template>

<script setup name="SituationConjunction">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { message, Select, Button } from 'ant-design-vue'

import { DownloadOutlined, InfoCircleFilled, LineChartOutlined, PlayCircleOutlined, RocketOutlined } from '@ant-design/icons-vue'
import { createScene } from './engine.js'

const events = [
  { id: 'CJ-1102-01', a: 'T-1042', b: 'CZ-6A DEB', time: '2026-11-02 21:47:35', dist: '312', speed: '11.42', pc: '2.7e-4', risk: '高', threshold: 'Pc>1e-4 且距离<500m', advice: '碰撞概率 2.7e-4 已超过预警阈值 1e-4，建议在 TCA 前 2 小时实施规避机动，并加密跟踪观测。' },
  { id: 'CJ-1102-02', a: 'T-2087', b: 'STARLINK-2091', time: '2026-11-02 22:31:08', dist: '1,864', speed: '7.86', pc: '3.1e-5', risk: '中', threshold: '1e-5<Pc<1e-4', advice: '处于中风险区间，建议加密跟踪观测，持续更新轨道根数，暂不执行规避机动。' },
  { id: 'CJ-1102-03', a: 'T-1190', b: 'FENGYUN DEB', time: '2026-11-02 23:12:44', dist: '742', speed: '9.64', pc: '8.6e-5', risk: '中', threshold: '1e-5<Pc<1e-4', advice: '相对速度较高，建议在下一圈次安排一次精测弧段，复核协方差后再决定处置方式。' },
  { id: 'CJ-1102-04', a: 'T-3341', b: 'T-5520', time: '2026-11-03 00:05:19', dist: '4,210', speed: '3.21', pc: '2.2e-6', risk: '低', threshold: 'Pc<1e-5', advice: '风险处于可接受范围，按常规监视即可，无需额外动作。' }
]

const eventId = ref('CJ-1102-01')
const sceneRef = ref(null)
const live = reactive({ dist: '—', speed: '—', tcaIn: '—' })
const current = computed(() => events.find(e => e.id === eventId.value) || events[0])
const riskType = computed(() => (current.value.risk === '高' ? 'bad' : current.value.risk === '中' ? 'warn' : 'muted'))

const params = computed(() => [
  ['主目标', current.value.a],
  ['伴飞目标', current.value.b],
  ['最近时刻 (TCA)', current.value.time],
  ['最近距离', `${current.value.dist} m`],
  ['相对速度', `${current.value.speed} km/s`],
  ['碰撞概率', current.value.pc],
  ['判定依据', current.value.threshold]
])

let scene = null

function fmtDist(km) {
  if (km == null || !isFinite(km)) return '—'
  const m = km * 1000
  if (m < 1000) return `${Math.round(m)} m`
  if (km < 10) return `${m.toFixed(0)} m`
  return `${km.toFixed(1)} km`
}

function fmtTca(sec) {
  if (sec == null || !isFinite(sec)) return '—'
  const sign = sec >= 0 ? 'T-' : 'T+'
  const total = Math.abs(Math.round(sec))
  const mm = String(Math.floor(total / 60)).padStart(2, '0')
  const ss = String(total % 60).padStart(2, '0')
  return `${sign}${mm}:${ss}`
}

function mountScene() {
  if (!sceneRef.value) return
  if (scene) scene.destroy()
  const distM = Number(String(current.value.dist).replace(/,/g, '')) || 312
  scene = createScene(sceneRef.value, {
    mode: 'conj',
    aLabel: current.value.a,
    bLabel: current.value.b,
    distM,
    speedKmS: Number(current.value.speed) || 11.42,
    onStats: s => {
      // 实时更新数据
      live.dist = fmtDist(s.distKm)
      live.speed = `${s.speedKmS.toFixed(2)} km/s`
      live.tcaIn = fmtTca(s.tcaInSec)
    }
  })
}

onMounted(mountScene)
onBeforeUnmount(() => {
  if (scene) scene.destroy()
  scene = null
})
watch(eventId, () => mountScene())

function replay() {
  if (scene && scene.replay) scene.replay()
  message.success(`正在回放 ${current.value.a} 与 ${current.value.b} 的交会过程（TCA 前后 15 分钟）`)
}
function genAdvice() {
  message.success('已生成规避建议，并推送至轨道控制组待确认')
}
function exportReport() {
  message.success(`已导出 ${current.value.id} 交会分析报告`)
}
</script>

<style scoped lang="scss">


@media (max-width: 1280px) {
  .cj-body {
    grid-template-columns: 1fr;
  }
}

.cj-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.cj-bar {
  display: flex;
  align-items: center;
  padding: 12px 14px;
  border: 1px solid var(--bcs-line, #e8edf5);
  border-radius: 10px;
  background: var(--bcs-bg-panel, #fff);
  gap: 12px;

  .cj-field {
    display: flex;
    align-items: center;
    gap: 8px;

    label {
      color: var(--bcs-text-dim, #7387a4);
      font-size: 12px;
    }
  }

  .cj-spacer {
    flex: 1;
  }

  .cj-chip {
    display: inline-flex;
    align-items: center;
    height: 22px;
    padding: 0 10px;
    border-radius: 11px;
    font-size: 11.5px;

    &.bad {
      border: 1px solid rgb(255 107 107 / 30%);
      background: rgb(255 107 107 / 12%);
      color: #d94a4a;
    }

    &.warn {
      border: 1px solid rgb(246 185 77 / 34%);
      background: rgb(246 185 77 / 14%);
      color: #bd7b12;
    }

    &.muted {
      border: 1px solid var(--bcs-line, #e8edf5);
      background: var(--bcs-bg-hi, #eef2f9);
      color: var(--bcs-text-dim, #7387a4);
    }
  }
}

.cj-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 332px;
  gap: 14px;
  align-items: stretch;
}

/* 场景卡 */
.cj-scene {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--bcs-line, #e8edf5);
  border-radius: 10px;
  background: #04101f;
}

.cj-scene-hd {
  display: flex;
  align-items: center;
  padding: 10px 14px;
  border-bottom: 1px solid rgb(74 150 214 / 22%);
  background: linear-gradient(90deg, rgb(17 48 82 / 95%), rgb(8 24 42 / 90%));
  gap: 10px;

  .cj-scene-t {
    padding-left: 8px;
    border-left: 3px solid #3ab8ff;
    color: #e6f4ff;
    font-size: 13px;
    font-weight: 600;
  }

  .cj-scene-sub {
    color: #7ea6c9;
    font-size: 11.5px;
  }

  .cj-scene-badge {
    margin-left: auto;
    padding: 2px 8px;
    border: 1px solid rgb(58 184 255 / 28%);
    border-radius: 9px;
    background: rgb(58 184 255 / 12%);
    color: #9fd6ff;
    font-size: 11px;
  }
}

.cj-canvas-wrap {
  position: relative;
  flex: 1;
  min-height: 440px;
}

.cj-canvas {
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

.cj-legend {
  display: flex;
  position: absolute;
  z-index: 3;
  top: 12px;
  left: 14px;
  flex-direction: column;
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

    &.dash {
      width: 14px;
      height: 0;
      border-top: 1px dashed #ff8b8b;
      border-radius: 0;
    }
  }
}

.cj-overlay {
  display: flex;
  position: absolute;
  z-index: 3;
  right: 14px;
  bottom: 12px;
  left: 14px;
  padding: 8px 12px;
  border: 1px solid rgb(74 150 214 / 24%);
  border-radius: 8px;
  background: rgb(6 20 36 / 72%);
  color: #8fb3d1;
  font-size: 11.5px;
  gap: 22px;

  b {
    margin-left: 4px;
    color: #cfe8ff;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}

/* 右侧参数 */
.cj-side {
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
  border: 1px solid var(--bcs-line, #e8edf5);
  border-radius: 10px;
  background: var(--bcs-bg-panel, #fff);
}

.cj-side-hd {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--bcs-line-soft, #f0f3f8);

  .cj-side-t {
    padding-left: 8px;
    border-left: 3px solid var(--bcs-brand, #4f7cff);
    color: var(--bcs-text, #17233d);
    font-size: 13px;
    font-weight: 600;
  }

  .cj-tag {
    display: inline-flex;
    align-items: center;
    height: 20px;
    margin-left: auto;
    padding: 0 8px;
    border-radius: 10px;
    font-size: 11.5px;

    &.bad {
      border: 1px solid rgb(255 107 107 / 30%);
      background: rgb(255 107 107 / 12%);
      color: #d94a4a;
    }

    &.warn {
      border: 1px solid rgb(246 185 77 / 34%);
      background: rgb(246 185 77 / 14%);
      color: #bd7b12;
    }

    &.muted {
      border: 1px solid var(--bcs-line, #e8edf5);
      background: var(--bcs-bg-hi, #eef2f9);
      color: var(--bcs-text-dim, #7387a4);
    }
  }
}

.cj-params {
  padding: 6px 0;

  .cj-param {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 0;
    border-bottom: 1px dashed var(--bcs-line-soft, #eef2f8);

    .k {
      color: var(--bcs-text-dim, #7387a4);
      font-size: 12px;
      white-space: nowrap;
    }

    .v {
      color: var(--bcs-text, #17233d);
      font-size: 12.5px;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  }
}

.cj-note {
  display: flex;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid rgb(246 185 77 / 28%);
  border-radius: 8px;
  background: color-mix(in srgb, #f6b94d 10%, transparent);
  color: #8a6414;
  font-size: 11.5px;
  line-height: 1.65;
  gap: 8px;

  p {
    margin: 0;
  }

  .anticon {
    flex-shrink: 0;
    margin-top: 2px;
  }
}

.cj-actions {
  display: flex;
  gap: 8px;
  margin-top: auto;
  padding-top: 14px;
}

/* 曲线 */
.cj-panel {
  overflow: hidden;
  border: 1px solid var(--bcs-line, #e8edf5);
  border-radius: 10px;
  background: var(--bcs-bg-panel, #fff);
}

.cj-panel-hd {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--bcs-line-soft, #f0f3f8);
  background: var(--bcs-bg-hi, #f7f9fd);

  .cj-panel-t {
    padding-left: 8px;
    border-left: 3px solid var(--bcs-brand, #4f7cff);
    color: var(--bcs-text, #17233d);
    font-size: 13px;
    font-weight: 600;
  }

  .cj-panel-sub {
    color: var(--bcs-text-faint, #9aa9bf);
    font-size: 11.5px;
  }
}

.cj-curve {
  padding: 10px 16px 4px;

  svg {
    width: 100%;
    height: 150px;
  }

  .cj-axis {
    display: flex;
    justify-content: space-between;
    padding: 0 2px;
    color: var(--bcs-text-faint, #9aa9bf);
    font-size: 11px;
  }
}

.cj-kpis {
  display: flex;
  flex-wrap: wrap;
  padding: 12px 16px 14px;
  border-top: 1px solid var(--bcs-line-soft, #f0f3f8);
  color: var(--bcs-text-dim, #7387a4);
  font-size: 11.5px;
  gap: 26px;

  b {
    margin-left: 4px;
    color: var(--bcs-text, #17233d);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
}
</style>
