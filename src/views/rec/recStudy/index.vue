<template>
  <tree-graph-page mode="study" />
</template>

<!-- 学习管理页：与目标共用 TreeGraphPage，接口 / 权限 / 文案按 mode 切换，多一个学习分类 -->
<script setup name="RecStudy" lang="ts">
import TreeGraphPage from '@/views/rec/components/TreeGraphPage.vue';
</script>
