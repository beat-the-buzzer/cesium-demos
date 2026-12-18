<template>
  <div class="orbital-demo">
    <div id="cesiumContainer"></div>

    <!-- 左侧：派生信息 -->
    <div class="info-panel">
      <div class="panel-title">轨道信息</div>
      <Descriptions :column="1" size="small" :colon="false" class="derived">
        <DescriptionsItem label="近地点高度">
          {{ derived.perigeeAlt.toFixed(0) }} km
        </DescriptionsItem>
        <DescriptionsItem label="远地点高度">
          {{ derived.apogeeAlt.toFixed(0) }} km
        </DescriptionsItem>
        <DescriptionsItem label="轨道周期">
          {{ derived.periodMin.toFixed(1) }} min
        </DescriptionsItem>
      </Descriptions>
      <Alert
        v-if="isInvalidOrbit"
        type="warning"
        show-icon
        :message="'近地点低于地表（' + derived.perigeeAlt.toFixed(0) + ' km），当前根数不构成可行轨道'"
        class="orbit-warning"
      />
    </div>

    <!-- 右侧：六根数控制面板 -->
    <div class="control-panel">
      <div class="panel-header">
        <div class="panel-title">轨道六根数</div>
        <div class="panel-subtitle">拖动参数实时重绘 360° 完整轨道</div>
      </div>

      <div class="toggle-row">
        <span class="section-title">太阳阴影</span>
        <Switch v-model:checked="sunShadowEnabled" size="small" />
      </div>

      <div class="toggle-row">
        <span class="section-title">地球透明</span>
        <Switch v-model:checked="earthTransparent" size="small" />
      </div>

      <div class="toggle-row">
        <span class="section-title">赤道面</span>
        <Switch v-model:checked="showEquatorPlane" size="small" />
      </div>

      <div class="annotation-section">
        <div class="section-title">概念标注</div>
        <RadioGroup :value="annotation" class="annotation-radio" @change="onAnnotationChange">
          <Radio v-for="opt in ANNOTATION_OPTIONS" :key="opt.value" :value="opt.value">
            {{ opt.label }}
          </Radio>
        </RadioGroup>
      </div>

      <div v-for="f in fields" :key="f.key" class="field">
        <div class="field-head">
          <span class="field-name">
            {{ f.label }}
            <em class="field-unit">{{ f.unit }}</em>
          </span>
          <InputNumber
            :value="elements[f.key]"
            :min="f.min"
            :max="f.max"
            :step="f.step"
            :precision="f.precision"
            size="small"
            class="field-input"
            @change="(value: number | string | null) => setElement(f.key, value)"
          />
        </div>
        <Slider
          :value="elements[f.key]"
          :min="f.min"
          :max="f.max"
          :step="f.step"
          :tip-formatter="(value?: number) => `${value ?? 0}${f.unit}`"
          @change="(value: number | [number, number]) => setElement(f.key, Array.isArray(value) ? value[0] : value)"
        />
      </div>

      <div class="btn-row">
        <Button type="primary" size="small" block @click="focusOrbit">聚焦轨道</Button>
        <Button size="small" block @click="resetElements">重置参数</Button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue';
import * as Cesium from 'cesium';
import {
  Alert,
  Button,
  Descriptions,
  DescriptionsItem,
  InputNumber,
  Radio,
  RadioGroup,
  Slider,
  Switch,
} from 'ant-design-vue';
import type { RadioChangeEvent } from 'ant-design-vue/es/radio/interface';

declare global {
  interface Window {
    Cesium: typeof Cesium;
    viewer: Cesium.Viewer;
  }
}

window.Cesium = Cesium;

const viewer = shallowRef<Cesium.Viewer | null>(null);

// ============ 六根数 ============
type ElementKey = 'a' | 'e' | 'i' | 'raan' | 'argp' | 'nu';

interface Field {
  key: ElementKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  precision: number;
}

const fields: Field[] = [
  { key: 'a', label: '半长轴 a', unit: ' km', min: 6600, max: 60000, step: 100, precision: 0 },
  { key: 'e', label: '偏心率 e', unit: '', min: 0, max: 0.9, step: 0.01, precision: 2 },
  { key: 'i', label: '轨道倾角 i', unit: '°', min: 0, max: 180, step: 0.5, precision: 1 },
  { key: 'raan', label: '升交点赤经 Ω', unit: '°', min: 0, max: 360, step: 1, precision: 0 },
  { key: 'argp', label: '近地点幅角 ω', unit: '°', min: 0, max: 360, step: 1, precision: 0 },
  { key: 'nu', label: '真近点角 ν', unit: '°', min: 0, max: 360, step: 1, precision: 0 },
];

const DEFAULT_ELEMENTS: Record<ElementKey, number> = {
  a: 12000,
  e: 0.35,
  i: 45,
  raan: 30,
  argp: 60,
  nu: 0,
};

const elements = reactive<Record<ElementKey, number>>({ ...DEFAULT_ELEMENTS });

const EARTH_RADIUS_KM = 6371;
const MU = 398600.4418; // 地球引力常数 km³/s²
const ORBIT_SAMPLES = 360;

const derived = computed(() => {
  const { a, e } = elements;
  const periodMin = (2 * Math.PI * Math.sqrt((a * a * a) / MU)) / 60;
  return {
    periodMin,
    perigeeAlt: a * (1 - e) - EARTH_RADIUS_KM,
    apogeeAlt: a * (1 + e) - EARTH_RADIUS_KM,
  };
});

const isInvalidOrbit = computed(() => derived.value.perigeeAlt < 0);

// ============ 太阳阴影 ============
const sunShadowEnabled = ref(false);

watch(sunShadowEnabled, (enabled) => {
  const v = viewer.value;
  if (!v || v.isDestroyed()) return;
  // 开启太阳光照明，否则地形/实体阴影不被渲染（也没有昼夜分界）
  v.scene.globe.enableLighting = enabled;
  // 阴影贴图：由光源（太阳）投射阴影
  v.shadows = enabled;
  v.terrainShadows = enabled
    ? Cesium.ShadowMode.RECEIVE_ONLY
    : Cesium.ShadowMode.DISABLED;
});

// ============ 地球透明 ============
const earthTransparent = ref(false);

watch(earthTransparent, (transparent) => {
  const v = viewer.value;
  if (!v || v.isDestroyed()) return;
  const translucency = v.scene.globe.translucency;
  translucency.enabled = transparent;
  translucency.frontFaceAlpha = transparent ? 0.35 : 1.0;
  translucency.backFaceAlpha = transparent ? 0.2 : 1.0;
});

// ============ 赤道面 ============
const EQUATOR_COLOR = Cesium.Color.fromCssColorString('#38bdf8');
const showEquatorPlane = ref(false);

let equatorEntities: Cesium.Entity[] = [];

function clearEquatorPlane() {
  const v = viewer.value;
  if (!v) return;
  equatorEntities.forEach((e) => v.entities.remove(e));
  equatorEntities = [];
}

function buildEquatorPlane(v: Cesium.Viewer) {
  const steps = 128;
  const planeRadiusKm = EARTH_RADIUS_KM * 1.35;
  const disc: Cesium.Cartesian3[] = [];
  const ring: Cesium.Cartesian3[] = [];

  for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * Math.PI * 2; // 这一步很关键
    disc.push(
      Cesium.Cartesian3.fromElements(
        Math.cos(t) * planeRadiusKm * 1000,
        Math.sin(t) * planeRadiusKm * 1000,
        0,
        new Cesium.Cartesian3(),
      ),
    );
    ring.push(
      Cesium.Cartesian3.fromElements(
        Math.cos(t) * EARTH_RADIUS_KM * 1000,
        Math.sin(t) * EARTH_RADIUS_KM * 1000,
        0,
        new Cesium.Cartesian3(),
      ),
    );
  }

  // 赤道面（过地心的半透明圆面，半径略大于地球）
  equatorEntities.push(
    v.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(disc),
        material: EQUATOR_COLOR.withAlpha(0.12),
        perPositionHeight: true,
        outline: true,
        outlineColor: EQUATOR_COLOR.withAlpha(0.6),
      },
    }),
  );

  // 地球表面赤道线
  equatorEntities.push(
    v.entities.add({
      polyline: {
        positions: ring,
        width: 1.5,
        material: new Cesium.PolylineDashMaterialProperty({
          color: EQUATOR_COLOR.withAlpha(0.9),
          dashLength: 16,
        }),
        arcType: Cesium.ArcType.NONE,
      },
    }),
  );
}

watch(showEquatorPlane, (visible) => {
  const v = viewer.value;
  if (!v || v.isDestroyed()) return;
  clearEquatorPlane();
  if (visible) buildEquatorPlane(v);
});

// ============ 轨道几何计算 ============
/**
 * 近焦点坐标系下的两个基向量（在 ECEF/ECI 中的方向）：
 * R = Rz(Ω) · Rx(i) · Rz(ω)
 * P 对应近焦点 x 轴，Q 对应 y 轴
 */
function rotationBasis() {
  const O = Cesium.Math.toRadians(elements.raan);
  const I = Cesium.Math.toRadians(elements.i);
  const w = Cesium.Math.toRadians(elements.argp);
  const cO = Math.cos(O);
  const sO = Math.sin(O);
  const cI = Math.cos(I);
  const sI = Math.sin(I);
  const cw = Math.cos(w);
  const sw = Math.sin(w);

  const P = new Cesium.Cartesian3(
    cO * cw - sO * sw * cI,
    sO * cw + cO * sw * cI,
    sw * sI,
  );
  const Q = new Cesium.Cartesian3(
    -cO * sw - sO * cw * cI,
    -sO * sw + cO * cw * cI,
    cw * sI,
  );
  return { P, Q };
}

function perifocalToFixed(x: number, y: number, P: Cesium.Cartesian3, Q: Cesium.Cartesian3) {
  return Cesium.Cartesian3.fromElements(
    (P.x * x + Q.x * y) * 1000,
    (P.y * x + Q.y * y) * 1000,
    (P.z * x + Q.z * y) * 1000,
    new Cesium.Cartesian3(),
  );
}

/**
 * 用偏近点角 E 均匀采样 0~360°，得到闭合的完整椭圆轨道。
 * （用真近点角采样会在近地点附近过密、远地点附近过疏）
 */
function computeOrbitPoints(): Cesium.Cartesian3[] {
  const { a, e } = elements;
  const { P, Q } = rotationBasis();
  const b = a * Math.sqrt(1 - e * e);
  const points: Cesium.Cartesian3[] = [];

  for (let k = 0; k <= ORBIT_SAMPLES; k++) {
    const E = (k / ORBIT_SAMPLES) * Math.PI * 2; // 每步走一度，椭圆中心是原点，这样就能均匀采样了
    const x = a * (Math.cos(E) - e);
    const y = b * Math.sin(E);
    points.push(perifocalToFixed(x, y, P, Q));
  }
  return points;
}

/** 卫星在当前真近点角 ν 处的位置 */
function computeSatellitePosition(): Cesium.Cartesian3 {
  const { a, e, nu } = elements;
  const nuRad = Cesium.Math.toRadians(nu);
  const r = (a * (1 - e * e)) / (1 + e * Math.cos(nuRad));
  const { P, Q } = rotationBasis();
  return perifocalToFixed(r * Math.cos(nuRad), r * Math.sin(nuRad), P, Q);
}

// ============ 实体 ============
let orbitEntity: Cesium.Entity | undefined;
let satEntity: Cesium.Entity | undefined;

function buildEntities(v: Cesium.Viewer) {
  orbitEntity = v.entities.add({
    id: 'orbit-360',
    polyline: {
      positions: new Cesium.ConstantProperty(computeOrbitPoints()),
      width: 2,
      material: Cesium.Color.fromCssColorString('#22d3ee'),
      arcType: Cesium.ArcType.NONE,
    },
  });

  satEntity = v.entities.add({
    id: 'orbit-satellite',
    position: new Cesium.ConstantPositionProperty(computeSatellitePosition()),
    point: {
      pixelSize: 12,
      color: Cesium.Color.fromCssColorString('#ffb020'),
      outlineColor: Cesium.Color.WHITE,
      outlineWidth: 1,
    },
    label: {
      text: '卫星',
      font: '12px "SF Mono", Menlo, monospace',
      fillColor: Cesium.Color.WHITE,
      outlineColor: Cesium.Color.BLACK,
      outlineWidth: 2,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      pixelOffset: new Cesium.Cartesian2(0, -18),
    },
  });
}

function refreshEntities() {
  if (!orbitEntity || !satEntity) return;
  orbitEntity.polyline!.positions = new Cesium.ConstantProperty(computeOrbitPoints());
  satEntity.position = new Cesium.ConstantPositionProperty(computeSatellitePosition());
  rebuildAnnotation();
}

// ============ 概念标注 ============
type AnnotationKey = 'a' | 'e' | 'equinox-raan' | 'argp' | 'plane' | 'ecliptic';

const ANNOTATION_OPTIONS: Array<{ value: AnnotationKey; label: string }> = [
  { value: 'a', label: '半长轴 a' },
  { value: 'e', label: '偏心率 e' },
  { value: 'equinox-raan', label: '春分点 γ / 升交点赤经 Ω' },
  { value: 'argp', label: '近地点幅角 ω' },
  { value: 'plane', label: '轨道面' },
  { value: 'ecliptic', label: '黄道面' },
];

const annotation = ref<AnnotationKey>('a');

const ANNOTATION_COLOR = Cesium.Color.fromCssColorString('#f59e0b');

let annotationEntities: Cesium.Entity[] = [];

function onAnnotationChange(event: RadioChangeEvent) {
  annotation.value = event.target.value as AnnotationKey;
}

function clearAnnotation() {
  const v = viewer.value;
  if (!v) return;
  annotationEntities.forEach((e) => v.entities.remove(e));
  annotationEntities = [];
}

function addAnnoLine(
  v: Cesium.Viewer,
  from: Cesium.Cartesian3,
  to: Cesium.Cartesian3,
  dashed = false,
  width = 1.5,
) {
  const entity = v.entities.add({
    polyline: {
      positions: [from, to],
      width,
      material: dashed
        ? new Cesium.PolylineDashMaterialProperty({ color: ANNOTATION_COLOR.withAlpha(0.85), dashLength: 12 })
        : ANNOTATION_COLOR,
      arcType: Cesium.ArcType.NONE,
    },
  });
  annotationEntities.push(entity);
}

function addAnnoPoint(v: Cesium.Viewer, position: Cesium.Cartesian3, text?: string) {
  const entity = v.entities.add({
    position,
    point: {
      pixelSize: 7,
      color: ANNOTATION_COLOR,
      outlineColor: Cesium.Color.WHITE,
      outlineWidth: 1,
      // 焦点/几何中心在地球内部，允许穿透地表显示，便于教学标注
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
    label: text
      ? {
          text,
          font: '12px "SF Mono", Menlo, monospace',
          fillColor: ANNOTATION_COLOR,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cesium.Cartesian2(0, -16),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        }
      : undefined,
  });
  annotationEntities.push(entity);
}

function addAnnoLabel(v: Cesium.Viewer, position: Cesium.Cartesian3, text: string) {
  const entity = v.entities.add({
    position,
    label: {
      text,
      font: '13px "SF Mono", Menlo, monospace',
      fillColor: ANNOTATION_COLOR,
      outlineColor: Cesium.Color.BLACK,
      outlineWidth: 3,
      style: Cesium.LabelStyle.FILL_AND_OUTLINE,
      pixelOffset: new Cesium.Cartesian2(0, -14),
      disableDepthTestDistance: Number.POSITIVE_INFINITY,
    },
  });
  annotationEntities.push(entity);
}

/** 半长轴：长轴虚线 + 椭圆中心到近地点的 a 段 */
function annotateSemiMajorAxis(v: Cesium.Viewer) {
  const { a, e } = elements;
  const { P, Q } = rotationBasis();
  const peri = perifocalToFixed(a * (1 - e), 0, P, Q); //  近地点
  const apo = perifocalToFixed(-a * (1 + e), 0, P, Q); //  远地点
  const center = perifocalToFixed(-a * e, 0, P, Q); //  椭圆中心
  const mid = Cesium.Cartesian3.midpoint(center, peri, new Cesium.Cartesian3());

  addAnnoLine(v, peri, apo, true); // 长轴虚线-连接近地点和远地点
  addAnnoLine(v, center, peri, false, 3); // 椭圆中心到近地点的 a 段 - 实线
  addAnnoPoint(v, peri, '近地点');  // 近地点
  addAnnoPoint(v, apo, '远地点');  // 远地点
  addAnnoPoint(v, center, '椭圆中心'); // 椭圆中心
  addAnnoLabel(v, mid, `a = ${a.toFixed(0)} km`); // 半长轴
}

/** 偏心率：两个焦点 + 椭圆中心，标出 c = a·e */
function annotateEccentricity(v: Cesium.Viewer) {
  const { a, e } = elements;
  const { P, Q } = rotationBasis();
  const focus1 = Cesium.Cartesian3.ZERO; // 地心即一个焦点
  const focus2 = perifocalToFixed(-2 * a * e, 0, P, Q); //  另一个焦点
  const center = perifocalToFixed(-a * e, 0, P, Q); //  椭圆中心
  const mid = Cesium.Cartesian3.midpoint(focus1, center, new Cesium.Cartesian3()); //  焦点到椭圆中心的中点(这里是用来填充文字的)

  addAnnoLine(v, focus1, focus2, true); //  焦点 F₁ 到焦点 F₂ 的连线
  addAnnoLine(v, focus1, center, false, 3); //  焦点 F₁ 到椭圆中心的连线 - 实线
  addAnnoPoint(v, focus1, '焦点 F₁(地心)');
  addAnnoPoint(v, focus2, '焦点 F₂');
  addAnnoPoint(v, center, '椭圆中心');
  addAnnoLabel(v, mid, `c = a·e = ${(a * e).toFixed(0)} km`);
}

/** 春分点 + 升交点赤经：X 轴射线、升交点连线、赤道面内的 Ω 角弧 */
function annotateEquinoxAndRaan(v: Cesium.Viewer) {
  const { a, e, raan, argp } = elements;
  const { P, Q } = rotationBasis();
  const w = Cesium.Math.toRadians(argp);
  const O = Cesium.Math.toRadians(raan);

  // 升交点：真近点角 ν = -ω 处的轨道点
  const nuNode = -w;
  const rNode = (a * (1 - e * e)) / (1 + e * Math.cos(nuNode)); // 根据公式计算升交点的半径（极坐标）
  const nodePoint = perifocalToFixed(rNode * Math.cos(nuNode), rNode * Math.sin(nuNode), P, Q); // 极坐标转直角坐标，然后再经过坐标转换

  // 春分点方向 = 惯性系 X 轴  就是（N, 0, 0）, N 延长一些，便于观察
  const lenKm = Math.max(a * (1 + e) * 1.25, 15000);
  const equinoxEnd = Cesium.Cartesian3.fromElements(lenKm * 1000, 0, 0, new Cesium.Cartesian3());

  addAnnoLine(v, Cesium.Cartesian3.ZERO, equinoxEnd, true); //  地心到春分点方向的连线
  addAnnoPoint(v, equinoxEnd, '春分点 γ');
  addAnnoLabel(v, Cesium.Cartesian3.fromElements(lenKm * 0.55 * 1000, 0, 0), '惯性系 X 轴方向');

  addAnnoLine(v, Cesium.Cartesian3.ZERO, nodePoint, true); //  地心到升交点的连线
  addAnnoPoint(v, nodePoint, '升交点');

  // 在两条线中画出圆弧的方法 
  if (raan > 0.5) { 
    // raan如何很小，在页面上都标不出来，直接就不画了
    const arcR = rNode * 1.05; //  圆弧的半径
    const steps = Math.max(8, Math.ceil(raan / 3)); // 绘制弧线也是要分段的
    const arcPoints: Cesium.Cartesian3[] = [];
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * O; //  计算每个分段的角度 O就是升交点赤经的角度
      arcPoints.push(
        Cesium.Cartesian3.fromElements(
          Math.cos(t) * arcR * 1000, //  圆弧的 x 坐标
          Math.sin(t) * arcR * 1000, //  圆弧的 y 坐标
          0,
          new Cesium.Cartesian3(),
        ),
      );
    }
    annotationEntities.push(
      v.entities.add({
        polyline: {
          positions: arcPoints,
          width: 2,
          material: ANNOTATION_COLOR,
          arcType: Cesium.ArcType.NONE, // 默认的 GEODESIC 会把顶点当成椭球面坐标重算路径，把这条悬空的弧压扁到地表
        },
      }),
    );

    const midAngle = O / 2;
    const labelPos = Cesium.Cartesian3.fromElements(
      Math.cos(midAngle) * arcR * 1.02 * 1000,
      Math.sin(midAngle) * arcR * 1.02 * 1000,
      0,
      new Cesium.Cartesian3(),
    );
    // 计算出接近中心点的位置，填入文字
    addAnnoLabel(v, labelPos, `Ω = ${raan.toFixed(0)}°`);
  }
}

/**
 * 近地点幅角：在轨道面内，从升交点方向量到近地点方向的角度 ω。
 * 轨道面内的方向向量 d(u) = P·cos(u−ω) + Q·sin(u−ω)，u 为幅角（从升交点起算）。
 */
function annotateArgp(v: Cesium.Viewer) {
  const { a, e, argp } = elements;
  const { P, Q } = rotationBasis();
  const w = Cesium.Math.toRadians(argp);

  const nuNode = -w;
  const rNode = (a * (1 - e * e)) / (1 + e * Math.cos(nuNode));
  const nodePoint = perifocalToFixed(rNode * Math.cos(nuNode), rNode * Math.sin(nuNode), P, Q); //  升交点（在升交点赤经里也绘制过）
  const periPoint = perifocalToFixed(a * (1 - e), 0, P, Q); // 近地点

  addAnnoLine(v, Cesium.Cartesian3.ZERO, nodePoint, true);
  addAnnoPoint(v, nodePoint, '升交点');
  addAnnoLine(v, Cesium.Cartesian3.ZERO, periPoint, true);
  addAnnoPoint(v, periPoint, '近地点');

  if (argp > 0.5 && argp < 359.5) {
    const arcR = Math.min(rNode, a * (1 - e)) * 1.08;
    const steps = Math.max(8, Math.ceil(argp / 3));
    const arcPoints: Cesium.Cartesian3[] = [];

    // 公式做转换
    const dirAt = (u: number) =>
      new Cesium.Cartesian3(
        P.x * Math.cos(u - w) + Q.x * Math.sin(u - w),
        P.y * Math.cos(u - w) + Q.y * Math.sin(u - w),
        P.z * Math.cos(u - w) + Q.z * Math.sin(u - w),
      );

    for (let k = 0; k <= steps; k++) {
      const u = (k / steps) * w;
      const dir = dirAt(u);
      arcPoints.push(
        Cesium.Cartesian3.multiplyByScalar(dir, arcR * 1000, new Cesium.Cartesian3()),
      );
    }
    annotationEntities.push(
      v.entities.add({
        polyline: {
          positions: arcPoints,
          width: 2,
          material: ANNOTATION_COLOR,
          arcType: Cesium.ArcType.NONE,
        },
      }),
    );

    const labelDir = dirAt(w / 2);
    const labelPos = Cesium.Cartesian3.multiplyByScalar(
      labelDir,
      arcR * 1.05 * 1000,
      new Cesium.Cartesian3(),
    );
    addAnnoLabel(v, labelPos, `ω = ${argp.toFixed(0)}°`);
  }
}

/** 轨道面：用半透明多边形填充整条轨道围成的平面 */
function annotateOrbitalPlane(v: Cesium.Viewer) {
  const { a, e } = elements;
  const { P, Q } = rotationBasis();

  annotationEntities.push(
    v.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(computeOrbitPoints()),
        material: ANNOTATION_COLOR.withAlpha(0.16),
        perPositionHeight: true,
        outline: true,
        outlineColor: ANNOTATION_COLOR.withAlpha(0.65),
      },
    }),
  );

  // 标注放在椭圆几何中心（地心对应焦点，几何中心偏移 -a·e）
  addAnnoLabel(v, perifocalToFixed(-a * e, 0, P, Q), '轨道面');
}

/**
 * 黄道面：与赤道面夹角 ε ≈ 23.44°（黄赤交角），
 * 两平面的交线就是春分点连线（X 轴）。
 */
function annotateEclipticPlane(v: Cesium.Viewer) {
  const radiusKm = Math.max(elements.a * 1.35, EARTH_RADIUS_KM * 2);
  const obliq = Cesium.Math.toRadians(23.439);
  const cosO = Math.cos(obliq);
  const sinO = Math.sin(obliq);
  const steps = 128;

  // 黄道面内圆：X 轴保持不动，绕 X 轴倾斜 ε
  const disc: Cesium.Cartesian3[] = [];
  for (let k = 0; k <= steps; k++) {
    const t = (k / steps) * Math.PI * 2;
    disc.push(
      Cesium.Cartesian3.fromElements(
        Math.cos(t) * radiusKm * 1000,
        Math.sin(t) * radiusKm * cosO * 1000,
        Math.sin(t) * radiusKm * sinO * 1000,
        new Cesium.Cartesian3(),
      ),
    );
  }

  annotationEntities.push(
    v.entities.add({
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(disc),
        material: ANNOTATION_COLOR.withAlpha(0.14),
        perPositionHeight: true,
        outline: true,
        outlineColor: ANNOTATION_COLOR.withAlpha(0.6),
      },
    }),
  );

  // 黄道与赤道的交线：春分点连线（X 轴）
  const half = radiusKm * 1.02 * 1000;
  addAnnoLine(
    v,
    Cesium.Cartesian3.fromElements(-half, 0, 0),
    Cesium.Cartesian3.fromElements(half, 0, 0),
    true,
  );

  addAnnoLabel(
    v,
    Cesium.Cartesian3.fromElements(
      0,
      radiusKm * cosO * 0.85 * 1000,
      radiusKm * sinO * 0.85 * 1000,
    ),
    '黄道面 ε = 23.44°',
  );
}

function rebuildAnnotation() {
  clearAnnotation();
  const v = viewer.value;
  if (!v) return;

  switch (annotation.value) {
    case 'a':
      annotateSemiMajorAxis(v);
      break;
    case 'e':
      annotateEccentricity(v);
      break;
    case 'equinox-raan':
      annotateEquinoxAndRaan(v);
      break;
    case 'argp':
      annotateArgp(v);
      break;
    case 'plane':
      annotateOrbitalPlane(v);
      break;
    case 'ecliptic':
      annotateEclipticPlane(v);
      break;
  }
}

watch(annotation, rebuildAnnotation);

function clampElement(field: Field, value: number) {
  const clamped = Math.min(field.max, Math.max(field.min, value));
  return field.precision === 0 ? Math.round(clamped) : Number(clamped.toFixed(field.precision));
}

function setElement(key: ElementKey, value: number | string | null) {
  if (value === null || value === '') return;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return;
  const field = fields.find((f) => f.key === key);
  if (!field) return;
  elements[key] = clampElement(field, num);
}

function resetElements() {
  Object.assign(elements, DEFAULT_ELEMENTS);
  focusOrbit();
}

function focusOrbit() {
  const v = viewer.value;
  if (!v) return;
  const bs = Cesium.BoundingSphere.fromPoints(computeOrbitPoints());
  v.camera.flyToBoundingSphere(bs, {
    duration: 1.0,
    offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-55), bs.radius * 1.6),
  });
}

watch(elements, refreshEntities, { deep: true });

// ============ 生命周期 ============
onMounted(() => {
  const v = new Cesium.Viewer('cesiumContainer', {
    baseLayerPicker: false,
    baseLayer: Cesium.ImageryLayer.fromProviderAsync(
      Cesium.TileMapServiceImageryProvider.fromUrl(
        Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII'),
      ),
    ),
  });

  viewer.value = v;
  window.viewer = v;
  (v.cesiumWidget.creditContainer as HTMLElement).style.display = 'none';
  v.scene.debugShowFramesPerSecond = true;

  buildEntities(v);
  rebuildAnnotation();
  focusOrbit();
});

onBeforeUnmount(() => {
  if (viewer.value && !viewer.value.isDestroyed()) viewer.value.destroy();
});
</script>

<style scoped>
.orbital-demo {
  /* 浅色主题变量 */
  --panel-bg: rgb(255 255 255 / 96%);
  --panel-border: 1px solid transparent;
  --panel-shadow: 0 4px 20px rgb(0 0 0 / 18%);
  --panel-text: #1f2937;
  --title-text: #0f172a;
  --muted-text: #94a3b8;
  --section-text: #64748b;
  --field-text: #334155;
  --divider: rgb(0 0 0 / 8%);
  --divider-dashed: rgb(0 0 0 / 10%);
  --derived-label: #64748b;
  --derived-value: #0f172a;

  position: relative;
  width: 100%;
  height: 100%;
}

/* 深色主题变量（vben 通过 html.dark 切换） */
:global(html.dark) .orbital-demo {
  --panel-bg: rgb(24 28 38 / 94%);
  --panel-border: 1px solid rgb(255 255 255 / 10%);
  --panel-shadow: 0 4px 20px rgb(0 0 0 / 55%);
  --panel-text: #d7dee9;
  --title-text: #f1f5f9;
  --muted-text: #8b9cb3;
  --section-text: #9fb2c9;
  --field-text: #c7d3e3;
  --divider: rgb(255 255 255 / 10%);
  --divider-dashed: rgb(255 255 255 / 12%);
  --derived-label: #8b9cb3;
  --derived-value: #f1f5f9;
}

#cesiumContainer {
  width: 100%;
  height: calc(100vh - 80px);
  margin: 0;
  padding: 0;
  overflow: hidden;
}

.info-panel,
.control-panel {
  position: absolute;
  z-index: 10;
  padding: 14px 16px;
  border: var(--panel-border);
  border-radius: 10px;
  background: var(--panel-bg);
  box-shadow: var(--panel-shadow);
  color: var(--panel-text);
  font-size: 13px;
}

.info-panel {
  top: 12px;
  left: 12px;
  width: 240px;
}

.control-panel {
  top: 12px;
  right: 12px;
  width: 330px;
  max-height: calc(100vh - 104px);
  overflow-y: auto;
}

.panel-title {
  margin-bottom: 8px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--divider);
  color: var(--title-text);
  font-size: 15px;
  font-weight: 600;
}

.panel-subtitle {
  margin-top: -4px;
  margin-bottom: 10px;
  color: var(--muted-text);
  font-size: 11px;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.annotation-section {
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px dashed var(--divider-dashed);
}

.section-title {
  margin-bottom: 6px;
  color: var(--section-text);
  font-size: 12px;
  font-weight: 600;
}

.toggle-row .section-title {
  margin-bottom: 0;
}

.annotation-radio {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.annotation-radio :deep(.ant-radio-wrapper) {
  margin-inline-end: 0;
  font-size: 12px;
}

.derived :deep(.ant-descriptions-item-label) {
  color: var(--derived-label);
}

.derived :deep(.ant-descriptions-item-content) {
  color: var(--derived-value);
  font-family: 'SF Mono', Menlo, Consolas, monospace;
}

.orbit-warning {
  margin-top: 6px;
}

.field {
  margin-bottom: 2px;
}

.field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}

.field-name {
  color: var(--field-text);
  font-size: 12px;
}

.field-unit {
  color: var(--muted-text);
  font-size: 11px;
  font-style: normal;
}

.field-input {
  width: 96px;
}

.btn-row {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}
</style>
