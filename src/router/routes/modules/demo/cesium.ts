import type { AppRouteModule } from '@/router/types';

import { LAYOUT } from '@/router/constant';

const cesium: AppRouteModule = {
  path: '/cesium',
  name: 'cesium',
  component: LAYOUT,
  redirect: '/cesium/basic/page',
  meta: {
    orderNo: 1,
    icon: 'ion:globe-outline',
    title: 'cesium',
  },

  children: [
    {
      path: 'basic',
      name: 'BasicDemo',
      component: LAYOUT,
      meta: {
        title: '基础属性',
      },
      children: [
        {
          path: 'first',
          name: 'First',
          component: () => import('@/views/cesium/basic/first.vue'),
          meta: {
            title: '第一个例子',
          },
        },
        {
          path: 'setting',
          name: 'Setting',
          component: () => import('@/views/cesium/basic/setting.vue'),
          meta: {
            title: '设置项',
          },
        },

        {
          path: 'position',
          name: 'Position',
          component: () => import('@/views/cesium/basic/position.vue'),
          meta: {
            title: '坐标系',
          },
        },

        {
          path: 'camera',
          name: 'Camera',
          component: () => import('@/views/cesium/basic/camera.vue'),
          meta: {
            title: '相机系统',
          },
        },
        {
          path: 'geometry-entity',
          name: 'GeometryEntity',
          component: () => import('@/views/cesium/basic/geometry-entity.vue'),
          meta: {
            title: '几何体(entity)',
          },
        },
        {
          path: 'geometry-primitive',
          name: 'GeometryPrimitive',
          component: () => import('@/views/cesium/basic/geometry-primitive.vue'),
          meta: {
            title: '几何体(primitive)',
          },
        },
        {
          path: 'events',
          name: 'Events',
          component: () => import('@/views/cesium/basic/events.vue'),
          meta: {
            title: '事件',
          },
        },
      ],
    },
    {
      path: 'app',
      name: 'AppDemo',
      component: LAYOUT,
      meta: {
        title: '应用Demo',
      },
      children: [
        {
          path: 'performance',
          name: 'Performance',
          component: () => import('@/views/cesium/app/performance.vue'),
          meta: {
            title: '性能面板',
          },
        },
        {
          path: 'cs',
          name: 'Cs',
          component: () => import('@/views/cesium/app/cs.vue'),
          meta: {
            title: 'cs第一人称视角',
          },
        },
        {
          path: 'tle',
          name: 'Tle',
          component: () => import('@/views/cesium/app/tle/tle.vue'),
          meta: {
            title: 'tle',
          },
        },
        {
          path: 'orbital-elements',
          name: 'OrbitalElements',
          component: () => import('@/views/cesium/app/orbital-elements/orbital-elements.vue'),
          meta: {
            title: '轨道六根数',
          },
        },
        {
          path: 'crash',
          name: 'Crash',
          component: () => import('@/views/cesium/app/crash.vue'),
          meta: {
            title: '碰撞预警',
          },
        },
        {
          path: 'orbit-catalog',
          name: 'OrbitCatalog',
          component: () => import('@/views/cesium/app/orbit-catalog.vue'),
          meta: {
            title: '二体推演',
          },
        },

        {
          path: 'radar',
          name: 'Radar',
          component: () => import('@/views/cesium/app/radar/radar.vue'),
          meta: {
            title: '雷达信号',
          },
        },

        {
          path: 'fragment',
          name: 'Fragment',
          component: () => import('@/views/cesium/app/fragment/fragment.vue'),
          meta: {
            title: '碎片',
          },
        },

         {
          path: 'fragment',
          name: 'Fragment',
          component: () => import('@/views/cesium/app/fragment/fragment.vue'),
          meta: {
            title: '碎片',
          },
        },
        {
          path: 'risk',
          name: 'Risk',
          component: () => import('@/views/cesium/app/risk/risk.vue'),
          meta: {
            title: '碰撞风险评估',
          },
        }
      ],
    },
  ],
};

export default cesium;
