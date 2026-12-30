<template>
  <tree-graph-page mode="goal" />
</template>

<!-- 目标管理页：页面主体在 components/TreeGraphPage.vue，这里只负责区分模式与组件名（keep-alive 依赖） -->
<script setup name="RecGoal" lang="ts">
import TreeGraphPage from '@/views/rec/components/TreeGraphPage.vue';
</script>
