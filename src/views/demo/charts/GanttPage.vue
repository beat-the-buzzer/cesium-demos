<script setup lang="ts">
  import { ganttData } from './gantt';

  import Gantt from './Gantt.vue';

  // 演示页面：把站点编号与弧段数据传给甘特图组件
  const SITE_ID = 1017;
</script>

<template>
  <Gantt :site-id="SITE_ID" :gantt-data="ganttData" />
</template>
