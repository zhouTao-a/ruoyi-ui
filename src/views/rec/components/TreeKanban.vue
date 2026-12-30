<template>
  <div class="tree-kanban">
    <div
      class="kanban-col"
      v-for="col in columns"
      :key="col.status"
      :class="{ 'drop-target': dragOver === col.status }"
      @dragover.prevent="onDragOver(col.status)"
      @dragleave="dragOver = null"
      @drop="onDrop(col.status)"
    >
      <div class="kanban-head">
        <span class="kanban-dot" :style="{ background: col.color }"></span>
        <span class="kanban-title">{{ col.label }}</span>
        <span class="kanban-count">{{ cardsOf(col.status).length }}</span>
      </div>
      <div class="kanban-body">
        <div
          v-for="card in cardsOf(col.status)"
          :key="card.node.id"
          class="kanban-card"
          :class="{ dragging: String(card.node.id) === draggingId, 'no-drag': !canEdit }"
          :draggable="canEdit"
          @dragstart="onDragStart(card.node)"
          @dragend="draggingId = null"
          @click="emit('select', card.node.id!)"
        >
          <div class="card-top">
            <span class="card-title">{{ card.node.title }}</span>
            <span v-if="!isLeaf(card.node)" class="auto-badge" title="由子项平均而来">自动</span>
          </div>
          <div v-if="card.path.length" class="card-path">{{ card.path.join(' / ') }}</div>
          <div class="card-meta">
            <dict-tag v-if="mode === 'study' && card.node.category" :options="rec_study_category" :value="card.node.category" />
            <span v-if="card.node.deadLine" class="card-deadline" :class="{ danger: statusMeta(card.node, statusOptions).overdue }">{{
              deadlineText(card.node)
            }}</span>
            <span v-else class="card-deadline muted">无截止</span>
            <span class="card-progress-num">{{ card.node.progress ?? 0 }}%</span>
          </div>
          <div class="card-bar">
            <div class="card-bar-fill" :style="{ width: `${card.node.progress ?? 0}%`, background: col.color }"></div>
          </div>
        </div>
        <div v-if="!cardsOf(col.status).length" class="kanban-empty">拖到这里</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, ref, toRefs } from 'vue';
import { TreeNodeVO, TreeMode, deadlineText, isLeaf, statusMeta } from '@/views/rec/utils/treeNode';

/**
 * 目标 / 学习看板：按状态分列，卡片拖到别的列即改状态。
 * 用浏览器原生拖放，不引入新依赖；拖动结束由父组件调用接口保存。
 */
const props = withDefaults(
  defineProps<{
    tree: TreeNodeVO[];
    mode: TreeMode;
    statusOptions: Array<{ value: string; label: string }>;
    canEdit?: boolean;
  }>(),
  { canEdit: true }
);

const emit = defineEmits<{
  changeStatus: [node: TreeNodeVO, status: string];
  select: [id: string | number];
}>();

const { proxy } = getCurrentInstance() as ComponentInternalInstance;
const { rec_study_category } = toRefs<any>(proxy?.useDict('rec_study_category'));

interface Card {
  node: TreeNodeVO;
  /** 祖先标题，从一级到直接父级 */
  path: string[];
}

/** 固定三列 + 一个"已搁置"列（已取消 / 暂停中合并），列色与状态语义一致 */
const MAIN_COLUMNS = [
  { status: 'pending', color: '#909399' },
  { status: 'in_progress', color: '#409eff' },
  { status: 'completed', color: '#67c23a' },
  { status: 'parked', color: '#c0c4cc' }
];
const PARKED = ['cancel', 'paused'];

const columnStatusOf = (status?: string) => (PARKED.includes(status || '') ? 'parked' : status || 'pending');

const labelOf = (status: string) => {
  if (status === 'parked') return '已搁置';
  return props.statusOptions.find((item) => item.value === status)?.label || status;
};

const cards = computed<Card[]>(() => {
  const result: Card[] = [];
  const walk = (list: TreeNodeVO[], trail: string[]) =>
    list.forEach((node) => {
      result.push({ node, path: trail });
      if (node.children?.length) walk(node.children, [...trail, node.title || '']);
    });
  walk(props.tree, []);
  return result;
});

const columns = computed(() => {
  const present = new Set(cards.value.map((c) => columnStatusOf(c.node.status)));
  return MAIN_COLUMNS.filter((col) => col.status !== 'parked' || present.has('parked')).map((col) => ({ ...col, label: labelOf(col.status) }));
});

const cardsOf = (status: string) => cards.value.filter((c) => columnStatusOf(c.node.status) === status);

const draggingId = ref<string | null>(null);
const dragOver = ref<string | null>(null);
let draggingNode: TreeNodeVO | null = null;

const onDragStart = (node: TreeNodeVO) => {
  draggingNode = node;
  draggingId.value = String(node.id);
};

const onDragOver = (status: string) => {
  // 拖回原状态所在的列没有意义，不高亮
  dragOver.value = draggingNode && columnStatusOf(draggingNode.status) !== status ? status : null;
};

const onDrop = (status: string) => {
  dragOver.value = null;
  draggingId.value = null;
  const node = draggingNode;
  draggingNode = null;
  if (!node || !props.canEdit || columnStatusOf(node.status) === status) return;
  // "已搁置"列统一落到已取消
  emit('changeStatus', node, status === 'parked' ? 'cancel' : status);
};
</script>

<style scoped lang="scss">
.tree-kanban {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  align-items: start;
  min-height: 420px;
}
.kanban-col {
  display: flex;
  flex-direction: column;
  min-height: 320px;
  border-radius: 10px;
  background: #f7f8fa;
  border: 2px dashed transparent;
  transition:
    border-color 0.15s,
    background-color 0.15s;
  &.drop-target {
    border-color: #409eff;
    background: #f0f7ff;
  }
}
.kanban-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.kanban-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}
.kanban-count {
  margin-left: auto;
  padding: 0 8px;
  border-radius: 10px;
  background: #ebeef5;
  color: #606266;
  font-size: 12px;
  font-weight: 500;
}
.kanban-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 10px 10px;
  min-height: 200px;
}
.kanban-card {
  padding: 10px 12px;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
  cursor: grab;
  transition:
    box-shadow 0.15s,
    transform 0.15s,
    opacity 0.15s;
  &:hover {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  }
  &.dragging {
    opacity: 0.4;
  }
  &.no-drag {
    cursor: pointer;
  }
}
.card-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
.card-title {
  flex: 1;
  font-size: 14px;
  font-weight: 500;
  color: #303133;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.auto-badge {
  flex: none;
  padding: 0 6px;
  border-radius: 8px;
  background: #f4f4f5;
  color: #909399;
  font-size: 11px;
}
.card-path {
  margin-top: 2px;
  font-size: 12px;
  color: #909399;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  font-size: 12px;
  color: #606266;
}
.card-deadline {
  &.danger {
    color: #f56c6c;
  }
  &.muted {
    color: #c0c4cc;
  }
}
.card-progress-num {
  margin-left: auto;
  color: #909399;
}
.card-bar {
  height: 4px;
  margin-top: 6px;
  border-radius: 2px;
  background: #ebeef5;
  overflow: hidden;
}
.card-bar-fill {
  height: 100%;
  border-radius: 2px;
  transition: width 0.3s;
}
.kanban-empty {
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: #c0c4cc;
  border: 1px dashed #dcdfe6;
  border-radius: 8px;
}
</style>
