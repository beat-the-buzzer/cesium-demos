/**
 * Cesium 三维空间态势场景
 * - mode = 'conj'    交会过程：双目标轨道 + 相对距离连线 + 逼近告警球
 * - mode = 'catalog' 目录轨道态势：LEO/MEO/GEO 三层轨道目标 + 地面观测站 + 预警区域
 *
 * 说明：
 * 1. 使用 Cesium 自带的 NaturalEarthII 离线瓦片作为地球底图，无需 ion token、无需外网；
 * 2. 轨道采用圆轨道二体推演（位置由时钟驱动，可在 Cesium 中自由旋转/缩放）；
 * 3. 场景内的轨道平面以「显示惯性系」处理，轨道线固定、目标沿轨道运动会更直观。
 */
import * as Cesium from 'cesium'

const EARTH_R = 6378.137 // km
const MU = 398600.4418 // km^3/s^2
const DEG = Math.PI / 180

const PALETTE = {
  leo: '#6fd6ff',
  meo: '#7affc8',
  geo: '#ffd479',
  a: '#6fd6ff',
  b: '#ffb45a',
  alarm: '#ff6b6b',
  station: '#9fd6ff'
}

function css(hex) {
  return Cesium.Color.fromCssColorString(hex)
}

function rnd(seed) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

/* ------------------------------------------------------------------ 轨道推演 */

/**
 * 构造圆轨道参数对象 — 把人类可读的 km / 度 输入一次性转换成引擎内部统一的 SI 单位（km / rad）。
 *
 * 为什么集中在这里做：
 *   1) 下游 orbitalPosition / orbitPeriod / orbitNormal 全都吃弧度，不直接碰角度
 *   2) n = √(μ / a³) 会被反复用到，预计算一次避免 sqrt 重复开销
 *   3) 三种上游来源（硬编码 / Δv 反推 / rnd 随机）输出同形状 orb 对象，下游消费方只认 {a, n, inc, raan, phase}
 *
 * @param {number} alt   轨道高度（km，WGS84 球壳上的表面高度，非真实地形）
 * @param {number} inc   倾角（度，0° 赤道同向，90° 极轨，>90° 逆行）
 * @param {number} raan  升交点赤经（度，0~360°，轨道平面与赤道面的交线方向）
 * @param {number} phase 初始相位（度，圆轨道的"近地点"概念不存在，phase 只是 u₀ = 轨道平面内的起始点）
 * @returns {{ a:number, n:number, inc:number, raan:number, phase:number }}
 *   a      半长轴 km（= EARTH_R + alt）
 *   n      平均运动 rad/s（二体开普勒第三定律 n = √(μ / a³)）
 *   inc    倾角 rad
 *   raan   升交点赤经 rad
 *   phase  初始相位 rad
 */
function makeOrbit({ alt, inc, raan, phase = 0 }) {
  // 半长轴 = 赤道半径 + 轨道高度。圆轨道 a = r，这里统一用开普勒符号 a。
  const a = EARTH_R + alt
  return {
    a,
    // 二体问题平均运动 n = √(μ / a³)，也叫"平均角速度"，单位 rad/s。
    // 轨道周期 T = 2π / n，由 orbitPeriod 函数实现。
    n: Math.sqrt(MU / (a * a * a)),
    // 角度 → 弧度统一在这里完成，下游消费函数（orbitalPosition 等）全部直接用弧度。
    inc: inc * DEG,
    raan: raan * DEG,
    phase: phase * DEG
  }
}

/** 圆轨道位置（km，显示惯性系） */
function orbitalPosition(orb, t) {
  const u = orb.phase + orb.n * t
  const xp = orb.a * Math.cos(u)
  const yp = orb.a * Math.sin(u)
  const ci = Math.cos(orb.inc)
  const si = Math.sin(orb.inc)
  const cO = Math.cos(orb.raan)
  const sO = Math.sin(orb.raan)
  return {
    x: cO * xp - sO * ci * yp,
    y: sO * xp + cO * ci * yp,
    z: si * yp
  }
}

function orbitPeriod(orb) {
  return (2 * Math.PI) / orb.n
}

function separation(a, b, t) {
  const p = orbitalPosition(a, t)
  const q = orbitalPosition(b, t)
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
}

/**
 * 黄金分割一维极小值搜索
 */
function goldenMin(f, lo, hi, iter = 90) {
  const phi = 0.6180339887498949
  let a = lo
  let b = hi
  let c = b - phi * (b - a)
  let d = a + phi * (b - a)
  let fc = f(c)
  let fd = f(d)
  for (let i = 0; i < iter; i++) {
    if (fc < fd) {
      b = d
      d = c
      fd = fc
      c = b - phi * (b - a)
      fc = f(c)
    } else {
      a = c
      c = d
      fc = fd
      d = a + phi * (b - a)
      fd = f(d)
    }
  }
  const x = (a + b) / 2
  return { x, y: f(x) }
}

/** 圆轨道法向单位向量 */
function orbitNormal(orb) {
  const si = Math.sin(orb.inc)
  return {
    x: Math.sin(orb.raan) * si,
    y: -Math.cos(orb.raan) * si,
    z: Math.cos(orb.inc)
  }
}

/**
 * 求解交会
 * 1) 用「主目标点到伴飞轨道圆的解析距离」一维搜索出最接近时刻（几何最近点，即两轨道面交点）；
 * 2) 在该时刻对伴飞目标相位做一维搜索，使其正好落在最近点。
 * 这样得到的最近距离逼近 |Δa|，与事件标称值一致。
 */
function solveConjunction(a, bBase) {
  const period = Math.max(orbitPeriod(a), orbitPeriod(bBase))
  const n = orbitNormal(bBase)
  const aB = bBase.a

  // 主目标点到伴飞轨道圆的最短距离（解析解）
  const curveDist = t => {
    const p = orbitalPosition(a, t)
    const h = p.x * n.x + p.y * n.y + p.z * n.z
    const rx = p.x - h * n.x
    const ry = p.y - h * n.y
    const rz = p.z - h * n.z
    const rho = Math.hypot(rx, ry, rz)
    return Math.hypot(h, rho - aB)
  }

  let tBest = 0
  let dBest = Infinity
  const step = period / 360
  for (let t = 0; t <= period; t += step) {
    const d = curveDist(t)
    if (d < dBest) {
      dBest = d
      tBest = t
    }
  }
  const refined = goldenMin(curveDist, tBest - step, tBest + step, 120)
  const tca = refined.x

  // 在该时刻求伴飞目标相位
  const p = orbitalPosition(a, tca)
  const gap = pd => {
    const q = orbitalPosition({ ...bBase, phase: bBase.phase + pd * DEG }, tca)
    return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)
  }
  let pdBest = 0
  let gBest = Infinity
  for (let pd = 0; pd < 360; pd += 1) {
    const g = gap(pd)
    if (g < gBest) {
      gBest = g
      pdBest = pd
    }
  }
  const fine = goldenMin(gap, pdBest - 1, pdBest + 1, 120)
  const distKm = Math.min(gBest, fine.y)

  return { tca, distKm, phase: fine.x * DEG, phaseDeg: fine.x, period }
}

/* ------------------------------------------------------------------ Viewer */

function createViewer(container) {
  const viewer = new Cesium.Viewer(container, {
    animation: false,
    timeline: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    sceneModePicker: false,
    navigationHelpButton: false,
    fullscreenButton: false,
    infoBox: false,
    selectionIndicator: false,
    baseLayer: false,
    shouldAnimate: true,
    requestRenderMode: false,
    contextOptions: {
      webgl: { alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }
    }
  })

  const scene = viewer.scene
  scene.backgroundColor = css('#03080f')
  scene.globe.baseColor = css('#0b2338')
  scene.globe.showGroundAtmosphere = false
  scene.globe.enableLighting = false
  scene.globe.depthTestAgainstTerrain = false
  scene.fog.enabled = false
  scene.sun.show = false
  scene.moon.show = false
  scene.highDynamicRange = false
  scene.skyAtmosphere.show = true
  scene.skyAtmosphere.hueShift = -0.06
  scene.skyAtmosphere.saturationShift = -0.22
  scene.skyAtmosphere.brightnessShift = -0.12
  scene.screenSpaceCameraController.minimumZoomDistance = 2e5
  scene.screenSpaceCameraController.maximumZoomDistance = 4.2e8
  scene.screenSpaceCameraController.inertiaSpin = 0.72
  scene.screenSpaceCameraController.enableCollisionDetection = false

  // 隐藏 Cesium 版权水印，保持仪表盘视觉干净
  const credit = viewer.cesiumWidget.creditContainer
  if (credit && credit.style) credit.style.display = 'none'

  // 离线地球底图（Cesium 内置 NaturalEarthII）
  const url = Cesium.buildModuleUrl('Assets/Textures/NaturalEarthII')
  Cesium.TileMapServiceImageryProvider.fromUrl(url)
    .then(provider => {
      const layer = viewer.imageryLayers.addImageryProvider(provider)
      layer.brightness = 0.78
      layer.contrast = 1.12
      layer.saturation = 0.82
      layer.gamma = 0.92
    })
    .catch(() => {})

  return viewer
}

function setClock(viewer, startSec, endSec, multiplier = 60) {
  const base = Cesium.JulianDate.fromDate(new Date(Date.UTC(2026, 10, 2, 13, 47, 35)))
  viewer.clock.startTime = Cesium.JulianDate.addSeconds(base, startSec, new Cesium.JulianDate())
  viewer.clock.stopTime = Cesium.JulianDate.addSeconds(base, endSec, new Cesium.JulianDate())
  viewer.clock.currentTime = viewer.clock.startTime.clone()
  viewer.clock.clockRange = Cesium.ClockRange.LOOP_STOP
  viewer.clock.multiplier = multiplier
  viewer.clock.shouldAnimate = true
  return base
}

/* --------------------------------------------------------------- 图元构造器 */

function addOrbitLine(viewer, orb, color, width = 1.6, alpha = 0.5) {
  const period = orbitPeriod(orb)
  const N = 240
  const positions = []
  for (let i = 0; i <= N; i++) {
    const p = orbitalPosition(orb, (i / N) * period)
    positions.push(new Cesium.Cartesian3(p.x * 1000, p.y * 1000, p.z * 1000))
  }
  return viewer.entities.add({
    polyline: {
      positions,
      width,
      arcType: Cesium.ArcType.NONE,
      material: color.withAlpha(alpha)
    }
  })
}

function addSatellite(viewer, orb, cfg) {
  const { color, label, pixelSize = 9, base, labelBelow = false } = cfg
  const position = new Cesium.CallbackProperty(time => {
    const t = Cesium.JulianDate.secondsDifference(time, base)
    const p = orbitalPosition(orb, t)
    return new Cesium.Cartesian3(p.x * 1000, p.y * 1000, p.z * 1000)
  }, false)

  const entity = viewer.entities.add({
    position,
    point: {
      pixelSize,
      color,
      outlineColor: color.withAlpha(0.32),
      outlineWidth: 3
    },
    label: label
      ? {
          text: label,
          font: '600 12px "Microsoft YaHei", "PingFang SC", sans-serif',
          fillColor: css('#dbeaff'),
          outlineColor: css('#04101f'),
          outlineWidth: 3,
          showBackground: true,
          backgroundColor: css('#04101f').withAlpha(0.55),
          backgroundPadding: new Cesium.Cartesian2(6, 3),
          style: Cesium.LabelStyle.FILL,
          horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
          verticalOrigin: labelBelow ? Cesium.VerticalOrigin.TOP : Cesium.VerticalOrigin.BOTTOM,
          pixelOffset: new Cesium.Cartesian2(0, labelBelow ? 18 : -16),
          distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 8.0e7)
        }
      : undefined
  })
  return entity
}

/* ------------------------------------------------------------------ 交会场景 */

function buildConjunction(viewer, options) {
  const distKm = (options.distM || 312) / 1000
  const a = makeOrbit({ alt: 780, inc: 42, raan: 25, phase: 0 })
  // 由标称相对速度反推两轨道面夹角：Δv ≈ 2v·sin(Δi/2)
  const vCirc = Math.sqrt(MU / a.a)
  const relV = Number(options.speedKmS) || 11.42
  const dInc = (2 * Math.asin(Math.min(1, relV / (2 * vCirc))) * 180) / Math.PI
  const bBase = makeOrbit({ alt: 780 + distKm, inc: Math.min(165, 42 + dInc), raan: 55, phase: 0 })
  const solved = solveConjunction(a, bBase)
  // 交会点经度旋转到 100°E 附近（刚体旋转不改变几何关系），画面里能看到大陆
  const probe = orbitalPosition(a, solved.tca)
  const lon0 = (Math.atan2(probe.y, probe.x) * 180) / Math.PI
  const dRaan = (100 - lon0) * DEG
  a.raan += dRaan
  bBase.raan += dRaan
  const b = { ...bBase, phase: solved.phase }

  const base = setClock(viewer, solved.tca - 1800, solved.tca + 1800, 60)

  const colorA = css(PALETTE.a)
  const colorB = css(PALETTE.b)

  addOrbitLine(viewer, a, colorA, 2.4, 0.62)
  addOrbitLine(viewer, b, colorB, 2.4, 0.56)

  const entA = addSatellite(viewer, a, { color: colorA, label: options.aLabel || 'T-1042', pixelSize: 12, base })
  const entB = addSatellite(viewer, b, { color: colorB, label: options.bLabel || 'CZ-6A DEB', pixelSize: 12, base, labelBelow: true })

  // 相对距离连线（虚线）
  const linkEntity = viewer.entities.add({
    polyline: {
      positions: new Cesium.CallbackProperty(() => {
        const now = viewer.clock.currentTime
        const t = Cesium.JulianDate.secondsDifference(now, base)
        const p = orbitalPosition(a, t)
        const q = orbitalPosition(b, t)
        return [
          new Cesium.Cartesian3(p.x * 1000, p.y * 1000, p.z * 1000),
          new Cesium.Cartesian3(q.x * 1000, q.y * 1000, q.z * 1000)
        ]
      }, false),
      width: 1.6,
      arcType: Cesium.ArcType.NONE,
      material: new Cesium.PolylineDashMaterialProperty({
        color: css(PALETTE.alarm).withAlpha(0.9),
        dashLength: 14
      })
    }
  })

  // 逼近告警球（距离小于阈值时显形）
  const bubble = viewer.entities.add({
    position: new Cesium.CallbackProperty(() => {
      const t = Cesium.JulianDate.secondsDifference(viewer.clock.currentTime, base)
      const p = orbitalPosition(a, t)
      return new Cesium.Cartesian3(p.x * 1000, p.y * 1000, p.z * 1000)
    }, false),
    ellipsoid: {
      radii: new Cesium.Cartesian3(320000, 320000, 320000),
      material: css(PALETTE.alarm).withAlpha(0.06),
      outline: true,
      outlineColor: css(PALETTE.alarm).withAlpha(0.3),
      outlineWidth: 1,
      slicePartitions: 24,
      stackPartitions: 16,
      show: false
    }
  })

  // TCA 位置标注
  const tcaPos = orbitalPosition(a, solved.tca)
  const tcaEntity = viewer.entities.add({
    position: new Cesium.Cartesian3(tcaPos.x * 1000, tcaPos.y * 1000, tcaPos.z * 1000),
    point: {
      pixelSize: 7,
      color: css(PALETTE.alarm).withAlpha(0.85),
      outlineColor: css(PALETTE.alarm).withAlpha(0.25),
      outlineWidth: 6
    },
    label: {
      text: 'TCA',
      font: '600 11px "Microsoft YaHei", sans-serif',
      fillColor: css('#ffb3b3'),
      showBackground: true,
      backgroundColor: css('#2a0d10').withAlpha(0.7),
      backgroundPadding: new Cesium.Cartesian2(5, 2),
      verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
      pixelOffset: new Cesium.Cartesian2(0, -10),
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6.0e7)
    }
  })

  // 相机：对准交会区（TCA 时刻两目标连线中点）
  const tcaPosB = orbitalPosition(b, solved.tca)
  const mid = new Cesium.Cartesian3(
    (tcaPos.x + tcaPosB.x) * 500,
    (tcaPos.y + tcaPosB.y) * 500,
    (tcaPos.z + tcaPosB.z) * 500
  )
  viewer.camera.lookAt(mid, new Cesium.HeadingPitchRange(Cesium.Math.toRadians(0), Cesium.Math.toRadians(-70), 2.3e7))
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)

  let minDist = Infinity
  const stats = () => {
    const t = Cesium.JulianDate.secondsDifference(viewer.clock.currentTime, base)
    const d = separation(a, b, t)
    const dt = 0.25
    const p1 = orbitalPosition(a, t + dt)
    const p2 = orbitalPosition(a, t - dt)
    const q1 = orbitalPosition(b, t + dt)
    const q2 = orbitalPosition(b, t - dt)
    const vel = Math.hypot(
      (p1.x - p2.x - (q1.x - q2.x)) / (2 * dt),
      (p1.y - p2.y - (q1.y - q2.y)) / (2 * dt),
      (p1.z - p2.z - (q1.z - q2.z)) / (2 * dt)
    )
    if (d < minDist) minDist = d
    if (bubble.ellipsoid) bubble.ellipsoid.show = d < 320
    if (linkEntity.polyline) linkEntity.polyline.width = d < 320 ? 2.6 : 1.6
    return { distKm: d, speedKmS: vel, tca: solved.tca, tcaInSec: solved.tca - t, minDistKm: minDist }
  }

  return {
    solved,
    stats,
    flyHome() {
      viewer.camera.lookAt(mid, new Cesium.HeadingPitchRange(Cesium.Math.toRadians(0), Cesium.Math.toRadians(-70), 2.3e7))
      viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
    },
    setLayer() {},
    entities: [entA, entB, tcaEntity]
  }
}

/* ------------------------------------------------------------- 目录态势场景 */

const STATIONS = [
  { name: '密云站', lon: 116.97, lat: 40.55, dx: 18, dy: -8 },
  { name: '喀什站', lon: 75.92, lat: 39.51, dx: -18, dy: 14 },
  { name: '三亚站', lon: 109.53, lat: 18.31, dx: 16, dy: 12 },
  { name: '佳木斯站', lon: 130.0, lat: 46.49, dx: 20, dy: 18 }
]

function buildCatalog(viewer, options) {
  const type = options.orbitType || '全目录'
  const density = options.density || 90
  const groups = [
    { key: 'LEO', color: PALETTE.leo, count: Math.round(density * 0.5), altMin: 450, altMax: 980, incMin: 32, incMax: 100, lineShares: 46 },
    { key: 'MEO', color: PALETTE.meo, count: Math.round(density * 0.28), altMin: 19000, altMax: 21200, incMin: 52, incMax: 64, lineShares: 26 },
    { key: 'GEO', color: PALETTE.geo, count: Math.round(density * 0.22), altMin: 35760, altMax: 35810, incMin: 0.2, incMax: 2.4, lineShares: 28 }
  ].filter(g => type === '全目录' || type === g.key)

  const base = setClock(viewer, 0, 7200, 60)
  const rand = rnd(20261102)
  const layers = { orbit: [], point: [], station: [], warning: [] }

  groups.forEach(g => {
    const color = css(g.color)
    for (let i = 0; i < g.count; i++) {
      const orb = makeOrbit({
        alt: g.altMin + rand() * (g.altMax - g.altMin),
        inc: g.incMin + rand() * (g.incMax - g.incMin),
        raan: rand() * 360,
        phase: rand() * 360
      })
      const ent = addSatellite(viewer, orb, {
        color,
        pixelSize: g.key === 'GEO' ? 7 : 5.4,
        base
      })
      layers.point.push({ ent, color, alpha: 1 })

      if (i < g.lineShares) {
        const line = addOrbitLine(viewer, orb, color, 1, g.key === 'GEO' ? 0.34 : 0.22)
        layers.orbit.push({ ent: line, color, alpha: g.key === 'GEO' ? 0.34 : 0.22 })
      }
    }
  })

  // 地面观测站
  STATIONS.forEach(s => {
    const ent = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(s.lon, s.lat, 6000),
      point: {
        pixelSize: 8,
        color: css(PALETTE.station),
        outlineColor: css(PALETTE.station).withAlpha(0.32),
        outlineWidth: 5,
        disableDepthTestDistance: Number.POSITIVE_INFINITY
      },
      label: {
        text: s.name,
        font: '600 11px "Microsoft YaHei", sans-serif',
        fillColor: css('#c8e4ff'),
        outlineColor: css('#04101f'),
        outlineWidth: 3,
        showBackground: true,
        backgroundColor: css('#04101f').withAlpha(0.55),
        backgroundPadding: new Cesium.Cartesian2(5, 2),
        verticalOrigin: (s.dy || 0) > 0 ? Cesium.VerticalOrigin.TOP : Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(s.dx || 0, s.dy || -12),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6.0e7)
      }
    })
    layers.station.push({ ent, color: css(PALETTE.station), alpha: 1 })
  })

  // 预警区域
  const warning = viewer.entities.add({
    position: Cesium.Cartesian3.fromDegrees(104, 30, 3000),
    ellipse: {
      semiMajorAxis: 2400000,
      semiMinorAxis: 1500000,
      rotation: Cesium.Math.toRadians(24),
      height: 3000,
      material: css(PALETTE.alarm).withAlpha(0.24),
      outline: true,
      outlineColor: css(PALETTE.alarm).withAlpha(0.75),
      outlineWidth: 2
    },
    show: false
  })
  layers.warning.push({ ent: warning, color: css(PALETTE.alarm), alpha: 0.24 })

  viewer.camera.lookAt(
    Cesium.Cartesian3.fromDegrees(104, 30),
    new Cesium.HeadingPitchRange(Cesium.Math.toRadians(0), Cesium.Math.toRadians(-44), 3.4e7)
  )
  viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)

  return {
    layers,
    stats() {
      return { count: layers.point.length }
    },
    flyHome() {
      viewer.camera.lookAt(
        Cesium.Cartesian3.fromDegrees(104, 30),
        new Cesium.HeadingPitchRange(Cesium.Math.toRadians(0), Cesium.Math.toRadians(-44), 3.4e7)
      )
      viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY)
    }
  }
}

/* ------------------------------------------------------------------- 入口 */

export function createScene(container, options = {}) {
  const mode = options.mode || 'catalog'
  let disposed = false
  let viewer = null

  try {
    viewer = createViewer(container)
  } catch (err) {
    // WebGL 不可用时给出兜底提示，避免整页崩溃
    if (container) {
      container.innerHTML =
        '<div style="height:100%;display:flex;align-items:center;justify-content:center;color:#7ea6c9;font-size:12px">当前浏览器不支持 WebGL，三维态势无法渲染</div>'
    }
    return { destroy() {}, flyHome() {}, setLayer() {}, replay() {} }
  }

  const parts = mode === 'conj' ? buildConjunction(viewer, options) : buildCatalog(viewer, options)

  // 尺寸自适应
  const ro = new ResizeObserver(() => {
    if (!disposed && viewer && !viewer.isDestroyed()) viewer.resize()
  })
  ro.observe(container)

  // 统计回调（节流 ~8fps）
  let lastTick = 0
  const onStats = options.onStats
  const listener = () => {
    if (!onStats || disposed) return
    const now = performance.now()
    if (now - lastTick < 120) return
    lastTick = now
    try {
      onStats(parts.stats())
    } catch (e) {
      /* 忽略回调异常 */
    }
  }
  if (onStats) viewer.scene.preRender.addEventListener(listener)

  const api = {
    solved: parts.solved,
    flyHome: () => parts.flyHome && parts.flyHome(),
    replay: () => {
      if (!viewer || viewer.isDestroyed()) return
      viewer.clock.currentTime = viewer.clock.startTime.clone()
      parts.flyHome && parts.flyHome()
    },
    setLayer(key, on, opacity) {
      const list = parts.layers && parts.layers[key]
      if (!list) return
      const ratio = Math.max(0, Math.min(1, (opacity == null ? 100 : opacity) / 100))
      list.forEach(({ ent, color, alpha }) => {
        if (!ent) return
        ent.show = on
        if (!on) return
        if (key === 'orbit' && ent.polyline) {
          ent.polyline.material = color.withAlpha(alpha * ratio)
        } else if ((key === 'point' || key === 'station') && ent.point) {
          ent.point.color = color.withAlpha(Math.max(0.18, ratio))
          if (ent.label) ent.label.fillColor = css('#c8e4ff').withAlpha(Math.max(0.2, ratio))
        } else if (key === 'warning' && ent.ellipse) {
          ent.ellipse.material = color.withAlpha(alpha * ratio)
          ent.ellipse.outlineColor = color.withAlpha(Math.min(0.6, alpha * ratio * 4))
        }
      })
    },
    camera: () => (viewer && !viewer.isDestroyed() ? viewer.camera : null),
    destroy() {
      if (disposed) return
      disposed = true
      ro.disconnect()
      if (viewer && !viewer.isDestroyed()) {
        try {
          viewer.scene.preRender.removeEventListener(listener)
        } catch (e) {
          /* ignore */
        }
        viewer.destroy()
      }
      viewer = null
    }
  }

  if (container) container.__bcsScene = { viewer, parts, mode, api }
  return api
}
