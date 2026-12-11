/**
 * 全链路视图数据
 * 来源：https://ast.aseem.cn/service-link
 *
 * 三列节点：左列（数据源 / 内部资源）、中列（服务）、右列（业务）。
 * 连线表达「依赖」关系：业务 → 服务 → 数据源（中间可以跨列直连）。
 * 所有连线都必须经过中间的服务层，业务不直连数据源。
 */

export type NodeStatus = 'built' | 'planning' | 'reserve';

export interface LinkNode {
  /** 唯一 ID */
  id: string;
  /** 节点标题（页面上显示的主文本） */
  name: string;
  /** 节点副标题：数据源/内部资源/服务/业务 等分类 */
  category: string;
  /** 描述性文案，用于面板 tooltip */
  desc: string;
  /** 建设状态 */
  status: NodeStatus;
  /** 归属列：'left' | 'mid' | 'right' */
  col: 'left' | 'mid' | 'right';
}

export interface LinkEdge {
  /** 起点节点 id */
  from: string;
  /** 终点节点 id */
  to: string;
}

/* ========== 节点定义 ========== */

export const NODES: LinkNode[] = [
  // ---- 左列：数据源 / 内部资源 ----
  {
    id: 'CLOUD_TCW',
    name: '云量数据',
    category: '外部引接 · 数据源',
    desc: '总云水等云量产品',
    status: 'built',
    col: 'left',
  },
  {
    id: 'SATELLITE',
    name: '卫星资源库',
    category: '外部引接 · 数据源',
    desc: '轨道根数、精密星历、卫星参数和载荷状态',
    status: 'built',
    col: 'left',
  },
  {
    id: 'WIND_FIELD',
    name: '风场数据',
    category: '外部引接 · 数据源',
    desc: '风场及同源气象要素',
    status: 'built',
    col: 'left',
  },
  {
    id: 'OCEAN_CURRENT',
    name: '洋流数据',
    category: '外部引接 · 数据源',
    desc: '洋流速度与方向',
    status: 'built',
    col: 'left',
  },
  {
    id: 'IONOSPHERE_TEC',
    name: '电离层数据',
    category: '外部引接 · 数据源',
    desc: 'TEC 格点及电离层产品',
    status: 'built',
    col: 'left',
  },
  {
    id: 'GRAVITY_FIELD',
    name: '重力场数据',
    category: '外部引接 · 数据源',
    desc: '重力场模型与异常格网',
    status: 'built',
    col: 'left',
  },
  {
    id: 'MAGNETIC_FIELD',
    name: '地磁数据',
    category: '外部引接 · 数据源',
    desc: '地磁场模型与扰动指标',
    status: 'built',
    col: 'left',
  },
  {
    id: 'AIRCRAFT',
    name: '飞机目标数据',
    category: '外部引接 · 数据源',
    desc: '飞机位置和航迹',
    status: 'built',
    col: 'left',
  },
  {
    id: 'SHIP_AIS',
    name: '船舶 AIS 数据',
    category: '外部引接 · 数据源',
    desc: '船舶位置和历史航迹',
    status: 'built',
    col: 'left',
  },
  {
    id: 'AIRPORT',
    name: '机场数据',
    category: '外部引接 · 数据源',
    desc: '机场位置与属性',
    status: 'built',
    col: 'left',
  },
  {
    id: 'PORT',
    name: '港口数据',
    category: '外部引接 · 数据源',
    desc: '港口位置与属性',
    status: 'built',
    col: 'left',
  },
  {
    id: 'RESOURCE_GROUND_STATION',
    name: '地面站资源',
    category: '内部 · 业务资源',
    desc: '经纬高、最低仰角和天线能力',
    status: 'built',
    col: 'left',
  },
  {
    id: 'RESOURCE_PAYLOAD',
    name: '卫星载荷信息',
    category: '内部 · 业务资源',
    desc: '载荷类型、工作模式、幅宽和分辨率',
    status: 'built',
    col: 'left',
  },
  {
    id: 'RESOURCE_TARGET',
    name: '目标库',
    category: '内部 · 业务资源',
    desc: '点目标、区域目标和重点目标',
    status: 'built',
    col: 'left',
  },
  {
    id: 'RESOURCE_REQUIREMENT',
    name: '任务需求',
    category: '内部 · 业务资源',
    desc: '目标、时段、分辨率、覆盖率和优先级',
    status: 'built',
    col: 'left',
  },
  {
    id: 'RESOURCE_CONSTRAINT',
    name: '使用约束',
    category: '内部 · 业务资源',
    desc: '卫星、载荷、姿态和资源约束',
    status: 'built',
    col: 'left',
  },
  {
    id: 'RESOURCE_EXISTING_TASK',
    name: '已有任务及时间窗口',
    category: '内部 · 业务资源',
    desc: '已安排任务、候选窗口和资源占用',
    status: 'built',
    col: 'left',
  },

  // ---- 中列：服务 ----
  {
    id: 'SG-VIS',
    name: '星地可见计算',
    category: '计算 · 服务',
    desc: 'Java / Orekit 可见性计算',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'SS-VIS',
    name: '星星可见计算',
    category: '计算 · 服务',
    desc: 'Java / Orekit 可见性计算',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'GD-VIS',
    name: '地对天可见计算',
    category: '计算 · 服务',
    desc: 'Java / Orekit 遮挡计算',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'IS-RTG',
    name: '星间路由计算',
    category: '网络 · 服务',
    desc: '图算法 / 启发式',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'PLN',
    name: '任务规划算法',
    category: '算法 · 服务',
    desc: '遗传 / 约束求解',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'COV',
    name: '区域覆盖计算',
    category: '计算 · 服务',
    desc: '网格化并行',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'CFL',
    name: '冲突检测服务',
    category: '校验 · 服务',
    desc: '约束校验引擎',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'LNK',
    name: '链路预算分析',
    category: '分析 · 服务',
    desc: '链路模型仿真',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'DSP',
    name: '地球物理数据服务',
    category: '数据 · 服务',
    desc: '地球物理数据处理',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'WTH-DATA',
    name: '气象海洋数据服务',
    category: '数据 · 服务',
    desc: '气象海洋数据处理',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'EQP-DATA',
    name: '装备目标数据服务',
    category: '数据 · 服务',
    desc: '装备目标数据处理',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'ORB-PROP',
    name: '轨道传播与预报',
    category: '计算 · 服务',
    desc: 'Orekit / STK 轨道传播',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'ORB-DET',
    name: '轨道确定与状态估计',
    category: '分析 · 服务',
    desc: '最小二乘 / 卡尔曼滤波',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'ATT-CALC',
    name: '姿态与指向计算',
    category: '计算 · 服务',
    desc: '姿态运动学 / 指向求解',
    status: 'built',
    col: 'mid',
  },
  {
    id: 'SEN-MOD',
    name: '载荷视场与条带计算',
    category: '计算 · 服务',
    desc: '几何 / 传感器模型',
    status: 'built',
    col: 'mid',
  },

  // ---- 右列：业务 ----
  {
    id: 'BIZ-01',
    name: '卫星对地观测规划',
    category: '业务',
    desc: '6 个业务阶段 · 当前已建设',
    status: 'built',
    col: 'right',
  },
  {
    id: 'BIZ-02',
    name: '星对星观测规划',
    category: '业务',
    desc: '规划中',
    status: 'planning',
    col: 'right',
  },
  {
    id: 'BIZ-03',
    name: '地基光学观测空间目标规划',
    category: '业务',
    desc: '规划中',
    status: 'planning',
    col: 'right',
  },
  {
    id: 'BIZ-04',
    name: '通信卫星支援规划',
    category: '业务',
    desc: '规划中',
    status: 'planning',
    col: 'right',
  },
  {
    id: 'BIZ-05',
    name: '导航无人机支援规划',
    category: '业务',
    desc: '规划中',
    status: 'planning',
    col: 'right',
  },
  {
    id: 'BIZ-06',
    name: '无人机路径规划',
    category: '业务',
    desc: '能力储备',
    status: 'reserve',
    col: 'right',
  },
];

/* ========== 连线定义 ==========
 *
 * 方向：业务 → 服务 → 数据源（右列 → 中列 → 左列），
 * 所有连线经过中间的服务层（不允许业务直连数据源）。
 */

export const EDGES: LinkEdge[] = [
  // ---- 业务 → 服务 ----
  { from: 'BIZ-01', to: 'PLN' },
  { from: 'BIZ-01', to: 'ORB-PROP' },
  { from: 'BIZ-01', to: 'SEN-MOD' },
  { from: 'BIZ-01', to: 'ATT-CALC' },
  { from: 'BIZ-01', to: 'CFL' },
  { from: 'BIZ-01', to: 'SG-VIS' },
  { from: 'BIZ-02', to: 'SS-VIS' },
  { from: 'BIZ-02', to: 'SG-VIS' },
  { from: 'BIZ-02', to: 'ORB-PROP' },
  { from: 'BIZ-02', to: 'IS-RTG' },
  { from: 'BIZ-03', to: 'GD-VIS' },
  { from: 'BIZ-03', to: 'PLN' },
  { from: 'BIZ-03', to: 'ORB-PROP' },
  { from: 'BIZ-03', to: 'ORB-DET' },
  { from: 'BIZ-04', to: 'LNK' },
  { from: 'BIZ-04', to: 'IS-RTG' },
  { from: 'BIZ-04', to: 'SG-VIS' },
  { from: 'BIZ-05', to: 'LNK' },
  { from: 'BIZ-05', to: 'COV' },
  { from: 'BIZ-05', to: 'PLN' },
  { from: 'BIZ-06', to: 'COV' },
  { from: 'BIZ-06', to: 'PLN' },
  { from: 'BIZ-06', to: 'ATT-CALC' },

  // ---- 服务 → 数据源 ----
  { from: 'SG-VIS', to: 'SATELLITE' },
  { from: 'SG-VIS', to: 'GRAVITY_FIELD' },
  { from: 'SG-VIS', to: 'MAGNETIC_FIELD' },
  { from: 'SG-VIS', to: 'IONOSPHERE_TEC' },
  { from: 'SS-VIS', to: 'SATELLITE' },
  { from: 'SS-VIS', to: 'GRAVITY_FIELD' },
  { from: 'SS-VIS', to: 'MAGNETIC_FIELD' },
  { from: 'GD-VIS', to: 'RESOURCE_GROUND_STATION' },
  { from: 'GD-VIS', to: 'SATELLITE' },
  { from: 'IS-RTG', to: 'SATELLITE' },
  { from: 'IS-RTG', to: 'GRAVITY_FIELD' },
  { from: 'PLN', to: 'SATELLITE' },
  { from: 'PLN', to: 'WTH-DATA' },
  { from: 'PLN', to: 'DSP' },
  { from: 'PLN', to: 'EQP-DATA' },
  { from: 'PLN', to: 'RESOURCE_REQUIREMENT' },
  { from: 'COV', to: 'RESOURCE_PAYLOAD' },
  { from: 'COV', to: 'RESOURCE_TARGET' },
  { from: 'COV', to: 'WIND_FIELD' },
  { from: 'COV', to: 'OCEAN_CURRENT' },
  { from: 'CFL', to: 'RESOURCE_EXISTING_TASK' },
  { from: 'CFL', to: 'RESOURCE_CONSTRAINT' },
  { from: 'LNK', to: 'RESOURCE_PAYLOAD' },
  { from: 'LNK', to: 'RESOURCE_GROUND_STATION' },
  { from: 'DSP', to: 'GRAVITY_FIELD' },
  { from: 'DSP', to: 'MAGNETIC_FIELD' },
  { from: 'DSP', to: 'IONOSPHERE_TEC' },
  { from: 'WTH-DATA', to: 'CLOUD_TCW' },
  { from: 'WTH-DATA', to: 'WIND_FIELD' },
  { from: 'WTH-DATA', to: 'OCEAN_CURRENT' },
  { from: 'EQP-DATA', to: 'AIRCRAFT' },
  { from: 'EQP-DATA', to: 'SHIP_AIS' },
  { from: 'EQP-DATA', to: 'AIRPORT' },
  { from: 'EQP-DATA', to: 'PORT' },
  { from: 'ORB-PROP', to: 'SATELLITE' },
  { from: 'ORB-PROP', to: 'GRAVITY_FIELD' },
  { from: 'ORB-DET', to: 'SATELLITE' },
  { from: 'ORB-DET', to: 'GRAVITY_FIELD' },
  { from: 'ORB-DET', to: 'IONOSPHERE_TEC' },
  { from: 'ATT-CALC', to: 'SATELLITE' },
  { from: 'SEN-MOD', to: 'RESOURCE_PAYLOAD' },
  { from: 'SEN-MOD', to: 'SATELLITE' },
];

/* ========== 视图模式 ========== */

export const VIEWS = [
  { key: 'full', label: '全链路视图' },
  { key: 'data', label: '数据源视角' },
  { key: 'service', label: '服务视角' },
  { key: 'biz', label: '业务视角' },
] as const;

export type ViewKey = (typeof VIEWS)[number]['key'];
