<template>
  <div class="link-demo">
    <!-- 顶部悬浮面板：Tabs + 图例 -->
    <div class="top-bar glass-surface">
      <div class="tabs">
        <button
          v-for="v in views"
          :key="v.key"
          :class="['tab', { active: activeView === v.key }]"
          @click="activeView = v.key"
        >
          {{ v.label }}
        </button>
      </div>
      <div class="legend">
        <span class="lg-item"><i class="dot built" />已建设</span>
        <span class="lg-item"><i class="dot planning" />规划建设</span>
        <span class="lg-item"><i class="dot reserve" />能力储备</span>
      </div>
    </div>

    <!-- 主链路画布（可缩放 + 可拖拽平移区域） -->
    <div
      ref="viewportRef"
      class="viewport"
      :class="{ grabbing: isDragging }"
      @mousedown="onPanStart"
    >
      <div
        ref="containerRef"
        class="trace-wrap"
        :style="{
          height: svgHeight + 'px',
          transform: `scale(${zoomLevel}) translate(${panX / zoomLevel}px, ${panY / zoomLevel}px)`,
          transformOrigin: 'top left',
        }"
      >
        <!-- SVG 连线层：宽高与 viewBox 一致，保证坐标系 1:1 -->
        <svg
          :width="svgWidth"
          :height="svgHeight"
          :viewBox="`0 0 ${svgWidth} ${svgHeight}`"
          class="trace-svg"
        >
          <defs>
            <!-- 节点光晕 filter -->
            <filter id="glow" x="-200%" y="-200%" width="400%" height="400%">
              <feGaussianBlur stdDeviation="2" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <!-- 不同状态的光球渐变 -->
            <radialGradient id="glow-built" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#4ade80" stop-opacity="1" />
              <stop offset="60%" stop-color="#22c55e" stop-opacity="0.7" />
              <stop offset="100%" stop-color="#22c55e" stop-opacity="0" />
            </radialGradient>
            <radialGradient id="glow-planning" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#60a5fa" stop-opacity="1" />
              <stop offset="60%" stop-color="#3b82f6" stop-opacity="0.7" />
              <stop offset="100%" stop-color="#3b82f6" stop-opacity="0" />
            </radialGradient>
            <radialGradient id="glow-reserve" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#fbbf24" stop-opacity="1" />
              <stop offset="60%" stop-color="#f59e0b" stop-opacity="0.7" />
              <stop offset="100%" stop-color="#f59e0b" stop-opacity="0" />
            </radialGradient>
          </defs>

          <!-- 连线：底层实线 -->
          <path
            v-for="edge in visibleEdges"
            :key="'bg-' + edge.key"
            class="edge-bg"
            :d="edge.pathD"
            :stroke="edge.color"
            stroke-width="1.2"
            fill="none"
            :opacity="edge.isHighlighted ? 0.9 : 0.25"
          />
          <!-- 连线：上层高亮渐变 -->
          <template v-for="edge in visibleEdges" :key="'hi-' + edge.key">
            <path
              v-if="edge.isHighlighted"
              class="edge-hi"
              :d="edge.pathD"
              :stroke="edge.color"
              stroke-width="2.5"
              fill="none"
              opacity="0.85"
            />
          </template>
          <!-- 光球（沿路径移动） -->
          <circle
            v-for="(f, i) in flowBalls"
            :key="'flow-' + i"
            :cx="f.x"
            :cy="f.y"
            r="5"
            :fill="`url(#glow-${f.status})`"
            filter="url(#glow)"
          />
        </svg>

        <!-- 节点层 -->
        <div class="node-layer">
          <div
            v-for="n in positionedNodes"
            :key="n.node.id"
            :class="['trace-node', 'glass-surface', n.node.status, { highlighted: n.isHighlighted }]"
            :style="{
              left: n.x + 'px',
              top: n.y + 'px',
              width: nodeWidth + 'px',
            }"
            :title="`${n.node.name}\n${n.node.category}\n${n.node.desc || ''}`"
            @mouseenter="onNodeEnter(n.node.id)"
            @mouseleave="onNodeLeave"
          >
            <div class="tn-status-bar" />
            <div class="tn-head">
              <span class="tn-id">{{ n.node.id }}</span>
              <span class="tn-status" :class="n.node.status">{{ statusText(n.node.status) }}</span>
            </div>
            <div class="tn-title">{{ n.node.name }}</div>
            <div class="tn-meta">{{ n.node.category }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 右下缩放控制 -->
    <div class="zoom-ctrl">
      <button class="zoom-btn" :disabled="zoomLevel >= ZOOM_MAX" @click="zoomIn" title="放大">+</button>
      <button class="zoom-btn" :disabled="zoomLevel <= ZOOM_MIN" @click="zoomOut" title="缩小">−</button>
      <button class="zoom-btn" @click="zoomReset" title="重置">
        <span class="zoom-pct">{{ Math.round(zoomLevel * 100) }}%</span>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import { EDGES, NODES, VIEWS, type LinkNode, type NodeStatus, type ViewKey } from './mock';

/* ========== 视图状态 ========== */
const views = VIEWS;
const activeView = ref<ViewKey>('full');

/* ========== 画布尺寸 ========== */
const containerRef = ref<HTMLDivElement | null>(null);
const svgWidth = ref(1200);

const nodeWidth = 130;
const nodeHeight = 72;
const topPad = 40;

/* ========== 缩放 ========== */
const ZOOM_MIN = 0.4;
const ZOOM_MAX = 2;
const ZOOM_STEP = 0.15;
const zoomLevel = ref(1);
function zoomIn() { zoomLevel.value = Math.min(ZOOM_MAX, zoomLevel.value + ZOOM_STEP); }
function zoomOut() { zoomLevel.value = Math.max(ZOOM_MIN, zoomLevel.value - ZOOM_STEP); }
function zoomReset() {
  zoomLevel.value = 1;
  panX.value = 0;
  panY.value = 0;
}

/* ========== 平移（拖拽） ========== */
const viewportRef = ref<HTMLDivElement | null>(null);
const panX = ref(0);
const panY = ref(0);
const isDragging = ref(false);
let dragStartX = 0;
let dragStartY = 0;
let dragPanStartX = 0;
let dragPanStartY = 0;

function onPanStart(e: MouseEvent) {
  // 节点上点不触发平移（让节点 hover/click 正常工作）
  const target = e.target as HTMLElement;
  if (target.closest('.trace-node')) return;

  isDragging.value = true;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  dragPanStartX = panX.value;
  dragPanStartY = panY.value;

  window.addEventListener('mousemove', onPanMove);
  window.addEventListener('mouseup', onPanEnd);
  window.addEventListener('mouseleave', onPanEnd);
}

function onPanMove(e: MouseEvent) {
  if (!isDragging.value) return;
  panX.value = dragPanStartX + (e.clientX - dragStartX);
  panY.value = dragPanStartY + (e.clientY - dragStartY);
}

function onPanEnd() {
  isDragging.value = false;
  window.removeEventListener('mousemove', onPanMove);
  window.removeEventListener('mouseup', onPanEnd);
  window.removeEventListener('mouseleave', onPanEnd);
}

/* ========== 节点布局 ========== */

interface PositionedNode {
  node: LinkNode;
  x: number;
  y: number;
  isHighlighted: boolean;
}

// 过滤后的节点（按视图：直接按列展示）
const filteredNodes = computed(() => {
  const v = activeView.value;
  if (v === 'full') return NODES;
  if (v === 'data') return NODES.filter(n => n.col === 'left' || n.col === 'mid');
  if (v === 'service') return NODES.filter(n => n.col === 'left' || n.col === 'mid' || n.col === 'right');
  if (v === 'biz') return NODES.filter(n => n.col === 'mid' || n.col === 'right');
  return NODES;
});

// 过滤后的连线
const filteredEdges = computed(() => {
  const nodeIds = new Set(filteredNodes.value.map(n => n.id));
  return EDGES.filter(e => nodeIds.has(e.from) && nodeIds.has(e.to));
});

const colCounts = computed(() => {
  const c: Record<'left' | 'mid' | 'right', number> = { left: 0, mid: 0, right: 0 };
  filteredNodes.value.forEach(n => (c[n.col] += 1));
  return c;
});

const nodeGap = 24;
const svgHeight = computed(() => {
  const maxCount = Math.max(colCounts.value.left, colCounts.value.mid, colCounts.value.right);
  return topPad * 2 + maxCount * nodeHeight + (maxCount - 1) * nodeGap;
});

const colCenters = computed(() => {
  const w = svgWidth.value;
  return {
    left: w * 0.18,
    mid: w * 0.5,
    right: w * 0.82,
  } as const;
});

const positionedNodes = computed<PositionedNode[]>(() => {
  const colBuckets = { left: [] as LinkNode[], mid: [] as LinkNode[], right: [] as LinkNode[] };
  filteredNodes.value.forEach(n => colBuckets[n.col].push(n));

  const result: PositionedNode[] = [];
  (['left', 'mid', 'right'] as const).forEach(col => {
    colBuckets[col].forEach((node, i) => {
      result.push({
        node,
        x: colCenters.value[col] - nodeWidth / 2,
        y: topPad + i * (nodeHeight + nodeGap),
        isHighlighted: false,
      });
    });
  });
  return result;
});

/* ========== 边（路径） ========== */

interface EdgeRuntime {
  key: string;
  from: LinkNode;
  to: LinkNode;
  pathD: string;
  color: string;
  status: NodeStatus;
  isHighlighted: boolean;
}

const STATUS_COLOR: Record<NodeStatus, string> = {
  built: '#22c55e',
  planning: '#60a5fa',
  reserve: '#fbbf24',
};

const nodeById = computed(() => new Map(NODES.map(n => [n.id, n])));

function buildBezierPath(
  sx: number, sy: number,
  ex: number, ey: number,
): string {
  const cx = (sx + ex) / 2;
  return `M ${sx} ${sy} C ${cx} ${sy}, ${cx} ${ey}, ${ex} ${ey}`;
}

const nodeCenter = computed(() => {
  const map = new Map<string, { x: number; y: number }>();
  positionedNodes.value.forEach(p => {
    map.set(p.node.id, { x: p.x + nodeWidth / 2, y: p.y + nodeHeight / 2 });
  });
  return map;
});

/**
 * 注意：EDGES 的语义是「依赖」(业务→服务→数据源)，但数据/服务的**流向**
 * 是「数据源 → 服务 → 业务」（左列 → 右列）。因此构造路径时要把
 * 终点(to)当作起点，起点(from)当作终点 —— 这样光球才会从左向右飞。
 */
const visibleEdges = computed<EdgeRuntime[]>(() => {
  return filteredEdges.value
    .map(edge => {
      const from = nodeById.value.get(edge.from);
      const to = nodeById.value.get(edge.to);
      if (!from || !to) return null;

      // 依赖方向: from(业务/服务) → to(服务/数据源)
      // 流向方向: to(数据源/服务) → from(服务/业务)   ← 光球实际运动方向
      const flowStart = nodeCenter.value.get(edge.to); // 左/中
      const flowEnd = nodeCenter.value.get(edge.from);  // 中/右
      if (!flowStart || !flowEnd) return null;

      const pathD = buildBezierPath(
        flowStart.x, flowStart.y,
        flowEnd.x, flowEnd.y,
      );

      // 线和光球统一取同一端（业务侧 from）的状态色
      const status = from.status;
      const color = STATUS_COLOR[status];

      return {
        key: `${edge.from}→${edge.to}`,
        from,
        to,
        pathD,
        color,
        status,
        isHighlighted: false,
      } as EdgeRuntime;
    })
    .filter((e): e is EdgeRuntime => !!e);
});

/* ========== 光球动画 ========== */

interface FlowBall {
  x: number;
  y: number;
  status: NodeStatus;
  pathIdx: number;
}

const pathElementMap = shallowRef<Map<string, SVGPathElement>>(new Map());

function refreshPathElements() {
  const svg = document.querySelector('.trace-svg') as SVGSVGElement | null;
  if (!svg) return;
  const map = new Map<string, SVGPathElement>();
  const bgPaths = Array.from(svg.querySelectorAll('path.edge-bg')) as SVGPathElement[];
  visibleEdges.value.forEach((edge, idx) => {
    if (bgPaths[idx]) map.set(edge.key, bgPaths[idx]);
  });
  pathElementMap.value = map;
}

const flowBalls = ref<FlowBall[]>([]);

function buildInitialFlows() {
  const flows: FlowBall[] = [];
  visibleEdges.value.forEach((edge) => {
    // 光球颜色直接跟线走：edge.status 与 edge.color 来自同一个 from.status
    flows.push({
      x: 0,
      y: 0,
      status: edge.status,
      pathIdx: 0,
    });
  });
  flowBalls.value = flows;
}

let rafId = 0;
let startTime = 0;
const PERIOD_MS = 3500;

function animate(timestamp: number) {
  if (!startTime) startTime = timestamp;
  const elapsed = timestamp - startTime;

  const balls = flowBalls.value;
  const paths = pathElementMap.value;

  visibleEdges.value.forEach((edge, idx) => {
    const pathEl = paths.get(edge.key);
    if (!pathEl) return;

    const total = pathEl.getTotalLength();
    const t = ((elapsed + idx * (PERIOD_MS / balls.length)) % PERIOD_MS) / PERIOD_MS;
    const point = pathEl.getPointAtLength(t * total);

    const ball = balls[idx];
    if (ball) {
      ball.x = point.x;
      ball.y = point.y;
    }
  });

  flowBalls.value = [...balls];
  rafId = requestAnimationFrame(animate);
}

/* ========== 节点 hover 高亮（按节点列方向传递） ========== */

const highlightedId = ref<string | null>(null);

/**
 * 有向传播高亮，依据节点所在的列决定方向：
 *
 * EDGES 语义: from → to  = from **依赖** to（业务依赖服务，服务依赖数据源）
 * 数据流向:   左列(数据源) → 中列(服务) → 右列(业务)
 *
 * ┌─────────────────────────────────────────────────────────┐
 * │ 左列 (col='left') — 数据源起点                         │
 * │   沿数据流向(谁消费它)传播 → 用 revAdj 走下游           │
 * │   revAdj[数据源X] = 所有依赖 X 的 服务 / 业务            │
 * ├─────────────────────────────────────────────────────────┤
 * │ 右列 (col='right') — 业务终点                          │
 * │   沿依赖方向(它依赖谁)传播 → 用 fwdAdj 走上游           │
 * │   fwdAdj[业务Z] = Z 依赖的 服务 / 数据源                │
 * ├─────────────────────────────────────────────────────────┤
 * │ 中列 (col='mid') — 中间服务                            │
 * │   两头都走：上游(fwdAdj 找它依赖的数据源) + 下游(revAdj │
 * │   找谁消费这个服务)                                      │
 * └─────────────────────────────────────────────────────────┘
 */
function collectDirected(startId: string): { nodes: Set<string>; edges: Set<string> } {
  const startNode = filteredNodes.value.find(n => n.id === startId);
  const nodes = new Set<string>([startId]);
  const edges = new Set<string>();

  // 正向邻接: from → [to]   (from 依赖 to)
  const fwdAdj = new Map<string, string[]>();
  // 反向邻接: to → [from]   (谁依赖 to)
  const revAdj = new Map<string, string[]>();
  filteredEdges.value.forEach(e => {
    if (!fwdAdj.has(e.from)) fwdAdj.set(e.from, []);
    if (!revAdj.has(e.to)) revAdj.set(e.to, []);
    fwdAdj.get(e.from)!.push(e.to);
    revAdj.get(e.to)!.push(e.from);
  });

  const bfs = (
    roots: string[],
    adj: Map<string, string[]>,
    // edgeKey(from, to): 给定邻接方向中 cur→nb，还原 EDGES 的 from→to
    edgeKeyOf: (cur: string, nb: string) => string,
  ) => {
    const q = [...roots];
    while (q.length) {
      const cur = q.shift()!;
      for (const nb of adj.get(cur) ?? []) {
        edges.add(edgeKeyOf(cur, nb));
        if (!nodes.has(nb)) {
          nodes.add(nb);
          q.push(nb);
        }
      }
    }
  };

  if (!startNode) {
    // 找不到时退化为无向连通
    bfs([startId], fwdAdj, (c, n) => `${c}→${n}`);
    bfs([startId], revAdj, (c, n) => `${n}→${c}`);
    return { nodes, edges };
  }

  if (startNode.col === 'left') {
    // 数据源起点 —— 沿下游传播(消费它的节点)
    // revAdj[数据源] = [依赖它的服务/业务]
    bfs([startId], revAdj, (cur, nb) => `${nb}→${cur}`);
    //                    ↑ revAdj 里 cur→nb 实际是 nb 依赖 cur，所以 EDGES key = nb→cur
  } else if (startNode.col === 'right') {
    // 业务终点 —— 沿上游传播(它依赖的节点)
    // fwdAdj[业务] = [它依赖的服务/数据源]
    bfs([startId], fwdAdj, (cur, nb) => `${cur}→${nb}`);
  } else {
    // 中列服务 —— 两头都走
    // 上游: fwdAdj[服务] = [它依赖的数据源]
    bfs([startId], fwdAdj, (cur, nb) => `${cur}→${nb}`);
    // 下游: revAdj[服务] = [消费这个服务的业务]
    bfs([startId], revAdj, (cur, nb) => `${nb}→${cur}`);
  }

  return { nodes, edges };
}

function onNodeEnter(id: string) {
  highlightedId.value = id;
  const { nodes, edges } = collectDirected(id);

  positionedNodes.value.forEach(p => {
    p.isHighlighted = nodes.has(p.node.id);
  });
  visibleEdges.value.forEach(edge => {
    edge.isHighlighted = edges.has(edge.key);
  });
}

function onNodeLeave() {
  highlightedId.value = null;
  positionedNodes.value.forEach(p => (p.isHighlighted = false));
  visibleEdges.value.forEach(edge => (edge.isHighlighted = false));
}

function statusText(s: NodeStatus): string {
  return { built: '已建设', planning: '规划建设', reserve: '能力储备' }[s];
}

/* ========== 生命周期 ========== */

function handleResize() {
  if (!containerRef.value) return;
  // 取父容器(viewport)的宽度 —— containerRef 被 transform:scale 后 clientWidth
  // 仍是缩放前的尺寸，所以直接用 containerRef 自己的 offsetWidth 是对的
  svgWidth.value = containerRef.value.offsetWidth || svgWidth.value;
}

onMounted(() => {
  handleResize();
  window.addEventListener('resize', handleResize);
  buildInitialFlows();
  requestAnimationFrame(() => {
    refreshPathElements();
    startTime = 0;
    rafId = requestAnimationFrame(animate);
  });
});

watch(activeView, () => {
  buildInitialFlows();
  requestAnimationFrame(() => {
    refreshPathElements();
    startTime = 0;
  });
});

// 尺寸/缩放变化时也重建 path
watch([svgWidth, svgHeight, zoomLevel], () => {
  requestAnimationFrame(() => {
    refreshPathElements();
  });
});

onBeforeUnmount(() => {
  cancelAnimationFrame(rafId);
  window.removeEventListener('resize', handleResize);
});
</script>

<style scoped>
.link-demo {
  position: absolute;
  inset: 0;
  box-sizing: border-box;
  padding: 0;
  overflow: hidden;
  background: radial-gradient(ellipse at top, #1a2744 0%, #0d1526 60%, #0a1020 100%);
  color: #e8edf5;
  font-family: 'SF Mono', Menlo, Consolas, monospace;
  font-size: 13px;
}

/* ---- 顶部悬浮面板 ---- */
.top-bar {
  display: flex;
  position: absolute;
  z-index: 100;
  top: 16px;
  right: 16px;
  left: 16px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 12px;
  background: rgb(14 20 38 / 82%);
  box-shadow: 0 6px 24px rgb(0 0 0 / 45%);
  pointer-events: auto;
  gap: 12px;
  backdrop-filter: blur(10px);
}

/* ---- 顶部 tab ---- */
.tabs {
  display: flex;
  gap: 4px;
  padding: 0;
  background: transparent;
}

.tab {
  padding: 6px 14px;
  transition: all 0.2s;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: #90a5c8;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.tab:hover {
  background: rgb(60 100 180 / 20%);
  color: #c0d0e8;
}

.tab.active {
  border-color: rgb(255 214 102 / 40%);
  background: rgb(255 214 102 / 12%);
  color: #ffd666;
}

/* ---- 链路画布 ---- */
.viewport {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  padding: 72px 16px 16px;
  overflow: auto;
  cursor: grab;
}

.viewport.grabbing {
  cursor: grabbing;
  user-select: none;
}

.trace-wrap {
  position: relative;
  width: 100%;
  transform-origin: top left;
  transition: transform 0.05s linear;
  border: 1px solid rgb(120 160 220 / 20%);
  border-radius: 12px;
  background:
    linear-gradient(180deg, rgb(40 80 160 / 5%), transparent 30%),
    rgb(10 16 32 / 60%);
}

.trace-svg {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
}

.node-layer {
  position: relative;
  width: 100%;
}

/* ---- 节点卡片 ---- */
.trace-node {
  position: absolute;
  box-sizing: border-box;
  padding: 0;
  overflow: hidden;
  transition: transform 0.18s, box-shadow 0.18s, border-color 0.18s;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 8px;
  background: rgb(20 30 55 / 78%);
  box-shadow: 0 4px 18px rgb(0 0 0 / 40%), inset 0 1px 0 rgb(255 255 255 / 8%);
  cursor: pointer;
  user-select: none;
  backdrop-filter: blur(10px);
}

.trace-node:hover {
  z-index: 20;
  transform: translateY(-2px);
  border-color: rgb(255 214 102 / 60%);
  box-shadow: 0 6px 22px rgb(255 214 102 / 15%), 0 4px 18px rgb(0 0 0 / 30%);
}

.trace-node.highlighted {
  border-color: rgb(255 214 102 / 80%);
  box-shadow: 0 6px 26px rgb(255 214 102 / 20%), 0 4px 18px rgb(0 0 0 / 30%);
}

.tn-status-bar {
  width: 100%;
  height: 3px;
}

.trace-node.built .tn-status-bar { background: #22c55e; }

.trace-node.planning .tn-status-bar { background: #60a5fa; }

.trace-node.reserve .tn-status-bar { background: #fbbf24; }

.tn-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 4px 8px 2px;
}

.tn-id {
  max-width: 60px;
  overflow: hidden;
  color: #7fb4ff;
  font-family: inherit;
  font-size: 10px;
  letter-spacing: 0.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tn-status {
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 600;
}

.tn-status.built {
  background: rgb(34 197 94 / 15%);
  color: #22c55e;
}

.tn-status.planning {
  background: rgb(96 165 250 / 15%);
  color: #60a5fa;
}

.tn-status.reserve {
  background: rgb(251 191 36 / 15%);
  color: #fbbf24;
}

.tn-title {
  padding: 1px 8px;
  overflow: hidden;
  color: #e8edf5;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.2px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tn-meta {
  padding: 1px 8px 6px;
  overflow: hidden;
  color: #8ca0c0;
  font-size: 10px;
  line-height: 1.3;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ---- 缩放控制 ---- */
.zoom-ctrl {
  display: flex;
  position: fixed;
  z-index: 1000;
  right: 24px;
  bottom: 24px;
  flex-direction: column;
  padding: 8px;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 10px;
  background: rgb(14 20 38 / 88%);
  box-shadow: 0 6px 24px rgb(0 0 0 / 50%);
  gap: 6px;
  backdrop-filter: blur(10px);
}

.zoom-btn {
  width: 36px;
  height: 32px;
  transition: all 0.15s;
  border: 1px solid rgb(120 160 220 / 25%);
  border-radius: 6px;
  background: rgb(30 44 78 / 80%);
  color: #e8edf5;
  font-family: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.zoom-btn:hover:not(:disabled) {
  border-color: rgb(255 214 102 / 60%);
  background: rgb(60 90 160 / 80%);
}

.zoom-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.zoom-pct {
  font-size: 11px;
  font-weight: 600;
}

/* ---- 图例 ---- */
.legend {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  color: #90a5c8;
  font-size: 12px;
  gap: 20px;
}

.lg-item {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  box-shadow: 0 0 6px currentcolor;
}

.dot.built {
  background: #22c55e;
  color: #22c55e;
}

.dot.planning {
  background: #60a5fa;
  color: #60a5fa;
}

.dot.reserve {
  background: #fbbf24;
  color: #fbbf24;
}
</style>
