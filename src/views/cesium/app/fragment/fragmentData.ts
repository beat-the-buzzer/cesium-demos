export const FRAGMENT_COUNT = 30_000;
export const FRAGMENT_STRIDE = 11;

export const FRAGMENT_FIELDS = {
  semiMajorAxis: 0, // 轨道半长轴（米）。
  inclination: 1, // 轨道倾角（弧度）。
  raan: 2, // 升交点赤经（弧度）。
  phase: 3, // 轨道初始相位（弧度）。
  speed: 4, // 角速度（弧度/秒）。
  red: 5, // Billboard 红色通道（0~1）。
  green: 6, // Billboard 绿色通道（0~1）。
  blue: 7, // Billboard 蓝色通道（0~1）。
  alpha: 8, // Billboard 透明度（0~1）。
  width: 9, // Billboard 屏幕宽度（像素）。
  height: 10, // Billboard 屏幕高度（像素）。
} as const;