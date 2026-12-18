<script setup lang="ts">
  import type { EChartsOption } from 'echarts';

  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

  import * as echarts from 'echarts';
  import dayjs from 'dayjs';

  // ============ 组件属性：数据全部由外部传入，便于移植 ============
  interface GanttRecord {
    siteId: number;
    satId: number;
    startUtc: string;
    endUtc: string;
    startMjd: number;
    endMjd: number;
    durationSec: number;
  }

  interface GanttItem extends GanttRecord {
    startTime: string; // 北京时间
    endTime: string; // 北京时间
  }

  const props = defineProps<{
    /** 站点编号，只展示该站点的数据 */
    siteId: number;
    /** 弧段数据，startUtc / endUtc 为 UTC 时间 */
    ganttData: GanttRecord[];
  }>();

  const PAGE_SIZE = 10;
  const BAR_COLOR = '#60a5fa';
  const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;

  // startUtc / endUtc 是 UTC 时间，统一转成北京时间（UTC+8）"YYYY-MM-DD HH:mm:ss"
  function toBeijingTime(utc: string): string {
    return new Date(new Date(`${utc}Z`).getTime() + BEIJING_OFFSET_MS)
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ');
  }

  // 只保留指定站点的数据，并补充北京时间字段
  const siteData = computed<GanttItem[]>(() =>
    props.ganttData
      .filter((d) => d.siteId === props.siteId)
      .map((d) => ({
        ...d,
        startTime: toBeijingTime(d.startUtc),
        endTime: toBeijingTime(d.endUtc),
      })),
  );

  // 纵轴：该站点涉及的全部卫星（satId 去重升序）
  const satIds = computed(() =>
    [...new Set(siteData.value.map((d) => d.satId))].sort((a, b) => a - b),
  );
  const pageCount = computed(() => Math.max(Math.ceil(satIds.value.length / PAGE_SIZE), 1));

  const page = ref(1);

  // 当前页展示的卫星（每页 10 条）
  const pageSatIds = computed(() => {
    const start = (page.value - 1) * PAGE_SIZE;
    return satIds.value.slice(start, start + PAGE_SIZE);
  });

  // 当前页卫星对应的任务
  const pageTasks = computed(() =>
    siteData.value.filter((d) => pageSatIds.value.includes(d.satId)),
  );

  // 横轴固定为北京时间「今天」0:00 ~ 次日 0:00，不随数据变化
  const TODAY = new Date(Date.now() + BEIJING_OFFSET_MS).toISOString().slice(0, 10);
  const DAY_START = dayjs(`${TODAY} 00:00:00`).valueOf();
  const DAY_END = dayjs(`${TODAY} 00:00:00`).add(1, 'day').valueOf();

  const chartRef = ref<HTMLDivElement>();
  const selected = ref<GanttItem | null>(null);
  let chart: ReturnType<typeof echarts.init> | null = null;
  let resizeObserver: ResizeObserver | null = null;

  function fmtDuration(sec: number): string {
    const h = Math.floor(sec / 3600);
    const m = Math.round((sec % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  }

  // UTC 时间字符串 2026-12-16T08:49:25 → 2026-12-16 08:49:25
  function fmtUtc(utc: string): string {
    return utc.replace('T', ' ');
  }

  function buildOption(): EChartsOption {
    return {
      backgroundColor: 'transparent',
      grid: { left: 100, right: 24, top: 36, bottom: 40 },
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgb(18 22 32 / 96%)',
        borderColor: 'rgb(120 160 220 / 35%)',
        borderWidth: 1,
        textStyle: { color: '#e8edf5', fontSize: 12 },
        formatter: (params: any) => {
          const d: GanttItem = params.data?.raw;
          if (!d) return '';
          return `
          <div style="font-weight:600;margin-bottom:4px;color:${BAR_COLOR}">SAT ${d.satId}</div>
          <div>站点：${d.siteId}</div>
          <div>开始（北京）：${d.startTime}</div>
          <div style="color:#93a4c4">开始（UTC）：${fmtUtc(d.startUtc)}</div>
          <div>结束（北京）：${d.endTime}</div>
          <div style="color:#93a4c4">结束（UTC）：${fmtUtc(d.endUtc)}</div>
          <div>时长：${fmtDuration(d.durationSec)}</div>
        `;
        },
      },
      xAxis: {
        type: 'value',
        min: DAY_START,
        max: DAY_END,
        interval: 2 * 60 * 60 * 1000, // 每 2 小时一个刻度
        axisLine: { lineStyle: { color: '#3a4a6b' } },
        axisLabel: {
          color: '#c7d2fe',
          formatter: (val: number) => (val === DAY_END ? '24:00' : dayjs(val).format('HH:mm')),
        },
        splitLine: { lineStyle: { color: 'rgb(120 160 220 / 12%)' } },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'category',
        data: pageSatIds.value.map((id) => String(id)),
        inverse: true, // satId 小的在上面
        axisLine: { lineStyle: { color: '#3a4a6b' } },
        axisLabel: { color: '#c7d2fe', fontSize: 12 },
        axisTick: { show: false },
        splitLine: { show: false },
      },
      series: [
        {
          type: 'custom',
          renderItem: (_params, api) => {
            const start = api.coord([api.value(0), api.value(2)]);
            const end = api.coord([api.value(1), api.value(2)]);
            const band = api.size?.([0, 1]) ?? [0, 0];
            const height = (band[1] || 24) * 0.55;
            return {
              type: 'rect',
              shape: {
                x: start[0],
                y: start[1] - height / 2,
                width: Math.max(end[0] - start[0], 2),
                height,
                r: 4,
              },
              style: {
                fill: BAR_COLOR,
                stroke: 'rgb(255 255 255 / 18%)',
                lineWidth: 1,
              },
            };
          },
          encode: { x: [0, 1], y: 2 },
          data: pageTasks.value.map((d) => ({
            name: `SAT ${d.satId}`,
            value: [
              dayjs(d.startTime).valueOf(),
              dayjs(d.endTime).valueOf(),
              pageSatIds.value.indexOf(d.satId),
            ],
            raw: d,
          })),
        },
      ],
    };
  }

  function goPage(target: number) {
    const next = Math.min(Math.max(target, 1), pageCount.value);
    if (next !== page.value) page.value = next;
  }

  // 页码或数据变化时重绘
  watch([page, siteData], () => {
    selected.value = null;
    chart?.setOption(buildOption(), true);
  });

  // 外部站点变化时回到第一页
  watch(
    () => props.siteId,
    () => {
      page.value = 1;
    },
  );

  onMounted(() => {
    const el = chartRef.value;
    if (!el) return;

    chart = echarts.init(el);
    chart.setOption(buildOption());

    chart.on('click', (params: any) => {
      if (params.componentType === 'series') {
        selected.value = params.data?.raw ?? null;
      }
    });

    // 容器尺寸变化时自适应
    resizeObserver = new ResizeObserver(() => chart?.resize());
    resizeObserver.observe(el);
  });

  onBeforeUnmount(() => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    chart?.dispose();
    chart = null;
  });
</script>

<template>
  <div class="gantt">
    <div class="toolbar">
      <div class="title">卫星可见弧段甘特图</div>
      <div class="pager">
        <span class="pager-info">
          第 {{ page }} / {{ pageCount }} 页 · 共 {{ satIds.length }} 颗卫星
        </span>
        <button class="pager-btn" :disabled="page <= 1" @click="goPage(page - 1)">上一页</button>
        <button class="pager-btn" :disabled="page >= pageCount" @click="goPage(page + 1)">
          下一页
        </button>
      </div>
    </div>

    <div class="body">
      <div ref="chartRef" class="chart"></div>

      <div class="detail">
        <div class="detail-title">弧段详情</div>
        <template v-if="selected">
          <div class="detail-row"
            ><span>卫星</span><span class="v">{{ selected.satId }}</span></div
          >
          <div class="detail-row"
            ><span>站点</span><span class="v">{{ selected.siteId }}</span></div
          >
          <div class="detail-row">
            <span>开始（北京）</span>
            <span class="v">{{ selected.startTime }}</span>
          </div>
          <div class="detail-row">
            <span>开始（UTC）</span>
            <span class="v">{{ fmtUtc(selected.startUtc) }}</span>
          </div>
          <div class="detail-row">
            <span>结束（北京）</span>
            <span class="v">{{ selected.endTime }}</span>
          </div>
          <div class="detail-row">
            <span>结束（UTC）</span>
            <span class="v">{{ fmtUtc(selected.endUtc) }}</span>
          </div>
          <div class="detail-row">
            <span>时长</span>
            <span class="v">{{ fmtDuration(selected.durationSec) }}</span>
          </div>
          <div class="detail-row">
            <span>开始 MJD</span>
            <span class="v">{{ selected.startMjd.toFixed(5) }}</span>
          </div>
          <div class="detail-row">
            <span>结束 MJD</span>
            <span class="v">{{ selected.endMjd.toFixed(5) }}</span>
          </div>
        </template>
        <div v-else class="detail-empty">点击任务条查看详情</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .gantt {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 600px;
    padding: 12px;
    background: #0b1020;
    color: #e8edf5;
    font-size: 13px;
  }

  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 6px 12px;
  }

  .title {
    color: #7fb4ff;
    font-size: 16px;
    font-weight: 600;
  }

  .pager {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .pager-info {
    color: #93a4c4;
    font-size: 12px;
  }

  .pager-btn {
    padding: 4px 12px;
    border: 1px solid rgb(120 160 220 / 40%);
    border-radius: 6px;
    background: rgb(96 165 250 / 12%);
    color: #c7d2fe;
    font-size: 12px;
    cursor: pointer;
  }

  .pager-btn:hover:not(:disabled) {
    border-color: #60a5fa;
    background: rgb(96 165 250 / 22%);
    color: #fff;
  }

  .pager-btn:disabled {
    border-color: rgb(120 160 220 / 15%);
    background: transparent;
    color: #55617a;
    cursor: not-allowed;
  }

  .body {
    display: flex;
    flex: 1;
    gap: 12px;
    min-height: 0;
  }

  .chart {
    flex: 1;
    min-width: 0;
    height: 100%;
    min-height: 520px;
    border: 1px solid rgb(120 160 220 / 25%);
    border-radius: 10px;
    background: rgb(18 22 32 / 60%);
  }

  .detail {
    flex-shrink: 0;
    width: 300px;
    padding: 14px 16px;
    border: 1px solid rgb(120 160 220 / 25%);
    border-radius: 10px;
    background: rgb(18 22 32 / 93%);
    box-shadow: 0 4px 20px rgb(0 0 0 / 45%);
  }

  .detail-title {
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid rgb(127 180 255 / 25%);
    color: #7fb4ff;
    font-size: 14px;
    font-weight: 600;
  }

  .detail-row {
    display: flex;
    justify-content: space-between;
    padding: 4px 0;
    color: #b0c4de;
  }

  .detail-row .v {
    color: #ffd666;
    font-family: 'SF Mono', Menlo, Consolas, monospace;
  }

  .detail-empty {
    color: #6b7a99;
    font-size: 12px;
  }
</style>
