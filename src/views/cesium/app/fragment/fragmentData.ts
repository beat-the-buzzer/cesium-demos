/**
 * 空间碎片（演示用）测试数据
 * ------------------------------------------------------------
 * 每块碎片用一组简化轨道根数描述：
 *   semiMajorAxis : 半长轴（到地心的距离，米）
 *   inclination   : 轨道倾角（弧度）
 *   raan          : 升交点赤经 Ω（弧度）
 *   phase         : 初始相位（弧度）
 *   speed         : 角速度（弧度/秒）
 *   color         : 颜色 rgba（分量 0~1）
 *   size          : 屏幕像素宽高 [w, h]
 * 这里只生成数据，不依赖 Cesium，方便移植到其他项目。
 */

export interface FragmentRecord {
  semiMajorAxis: number;
  inclination: number;
  raan: number;
  phase: number;
  speed: number;
  color: [number, number, number, number];
  size: [number, number];
}

const EARTH_RADIUS = 6378137; // WGS84 赤道半径（米）
const GM = 3.986004418e14; // 地球引力常数（米^3/秒^2）

// 颜色表（绿为主，夹杂红 / 黄 / 青 / 白），与目标效果一致
const COLORS: Array<[number, number, number, number]> = [
  [0.13, 0.77, 0.37, 0.95], // 绿
  [0.09, 0.64, 0.27, 0.95], // 深绿
  [0.94, 0.27, 0.27, 0.95], // 红
  [0.96, 0.62, 0.04, 0.95], // 琥珀
  [0.92, 0.7, 0.03, 0.95], // 黄
  [0.13, 0.83, 0.93, 0.95], // 青
  [0.9, 0.92, 0.95, 0.95], // 白
];
const COLOR_WEIGHTS = [0.4, 0.25, 0.13, 0.1, 0.05, 0.04, 0.03];

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function pickColor(): [number, number, number, number] {
  const r = Math.random();
  let acc = 0;
  for (let i = 0; i < COLORS.length; i++) {
    acc += COLOR_WEIGHTS[i];
    if (r <= acc) return COLORS[i];
  }
  return COLORS[0];
}

function generateFragments(count: number): FragmentRecord[] {
  const list: FragmentRecord[] = [];
  for (let i = 0; i < count; i++) {
    // 高度分布：低轨（400~900km）最密集，向外逐渐稀疏
    const r = Math.random();
    let alt: number;
    if (r < 0.6) alt = rand(400, 900);
    else if (r < 0.85) alt = rand(900, 1500);
    else if (r < 0.95) alt = rand(1500, 2500);
    else alt = rand(2500, 4500);
    const semiMajorAxis = EARTH_RADIUS + alt * 1000;

    // 一半碎片集中在赤道带（小倾角），形成明显的环带，另一半散布到高倾角
    const inclination = Math.random() < 0.5 ? rand(0, Math.PI / 4) : rand(0, Math.PI * 0.75);

    // 平均角速度 n = sqrt(GM / a^3)，再乘随机系数避免全部同相
    const meanMotion = Math.sqrt(GM / (semiMajorAxis * semiMajorAxis * semiMajorAxis));

    list.push({
      semiMajorAxis,
      inclination,
      raan: rand(0, Math.PI * 2),
      phase: rand(0, Math.PI * 2),
      speed: meanMotion * rand(0.6, 1.4),
      color: pickColor(),
      size: [rand(2, 4), rand(2, 4)],
    });
  }
  return list;
}

export const fragmentData: FragmentRecord[] = generateFragments(30000);
