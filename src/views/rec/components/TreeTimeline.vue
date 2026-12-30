<template>
  <div class="tree-timeline">
    <div class="tl-toolbar">
      <el-radio-group v-model="year" size="small">
        <el-radio-button v-for="y in years" :key="y" :value="y">{{ y }}</el-radio-button>
      </el-radio-group>
      <div class="tl-legend">
        <span v-for="item in legend" :key="item.value" class="legend-item"><i :style="{ background: item.color }"></i>{{ item.label }}</span>
      </div>
      <span class="tl-summary">{{ year }} 年有截止日期的{{ noun }} {{ totalDated }} 个</span>
    </div>

    <div class="tl-grid" :style="{ '--label-w': labelWidth + 'px' }">
      <!-- 表头：左标签 + 12 个月 -->
      <div class="tl-label tl-head">{{ noun }}</div>
      <div class="tl-months">
        <span v-for="m in 12" :key="m" class="tl-month" :class="{ current: isCurrentMonth(m) }">{{ m }}月</span>
      </div>

      <!-- 每个一级一行：左标签 + 一整条轨道，月份分隔线用背景画 -->
      <template v-for="row in rows" :key="row.node.id">
        <div class="tl-label" :title="row.node.title">
          <span class="tl-label-title">{{ row.node.title }}</span>
          <span class="tl-label-meta">{{ row.items.length }} 项 · {{ row.node.progress ?? 0 }}%</span>
        </div>
        <div class="tl-track" :style="{ height: row.height + 'px' }">
          <div v-if="isCurrentYear" class="tl-today" :style="{ left: todayPercent + '%' }"></div>
          <template v-for="item in row.items" :key="item.node.id">
            <el-tooltip placement="top" :show-after="150">
              <template #content>
                <div class="tl-tip">
                  <div class="tl-tip-title">{{ item.node.title }}</div>
                  <div v-if="item.path.length" class="tl-tip-path">{{ item.path.join(' / ') }}</div>
                  <div>
                    {{ formatDay(item.node.deadLine) }} · {{ item.meta.text }}<span v-if="item.meta.overdue">（已逾期）</span> · 进度
                    {{ item.node.progress ?? 0 }}%
                  </div>
                </div>
              </template>
              <span
                class="tl-marker"
                :class="{ overdue: item.meta.overdue, top: item.depth === 0 }"
                :style="{ left: item.percent + '%', top: item.lane * LANE + 6 + 'px', background: colorOf(item.node.status) }"
                @click="emit('select', item.node.id!)"
              ></span>
            </el-tooltip>
          </template>
          <span v-if="!row.items.length" class="tl-none">本年无截止日期项</span>
        </div>
      </template>
      <div v-if="!rows.length" class="tl-empty">没有可展示的{{ noun }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { TreeNodeVO, TreeMode, diffDays, formatDay, statusMeta, yearsInTree } from '@/views/rec/utils/treeNode';

/**
 * 目标 / 学习时间轴：每个一级一行，它自己和所有后代按截止日期在年份横轴上打点。
 * 逾期红圈、今天竖线、当前月底色；点击圆点由父组件选中该节点。
 */
const props = defineProps<{
  tree: TreeNodeVO[];
  mode: TreeMode;
  statusOptions: Array<{ value: string; label: string }>;
}>();

const emit = defineEmits<{
  select: [id: string | number];
}>();

const LANE = 18;

const noun = computed(() => (props.mode === 'study' ? '学习' : '目标'));
const now = new Date();
const currentYear = now.getFullYear();
const year = ref(currentYear);
const years = computed(() => {
  const set = new Set<number>([currentYear, currentYear - 1, currentYear + 1, ...yearsInTree(props.tree)]);
  return Array.from(set).sort((a, b) => b - a);
});

const isCurrentYear = computed(() => year.value === currentYear);
const isCurrentMonth = (m: number) => isCurrentYear.value && m === now.getMonth() + 1;
const daysOfYear = computed(() => ((year.value % 4 === 0 && year.value % 100 !== 0) || year.value % 400 === 0 ? 366 : 365));
const todayPercent = computed(() => Math.min(100, Math.max(0, (diffDays(now, `${year.value}-01-01`)! / daysOfYear.value) * 100)));

const colorOf = (status?: string) =>
  ({
    pending: '#909399',
    in_progress: '#409eff',
    completed: '#67c23a',
    cancel: '#c0c4cc',
    paused: '#e6a23c'
  })[status || 'pending'] || '#909399';

const legend = computed(() => props.statusOptions.map((s) => ({ value: s.value, label: s.label, color: colorOf(s.value) })));

interface Item {
  node: TreeNodeVO;
  path: string[];
  depth: number;
  percent: number;
  lane: number;
  meta: { text: string; overdue: boolean };
}
interface Row {
  node: TreeNodeVO;
  items: Item[];
  height: number;
}

const rows = computed<Row[]>(() =>
  props.tree.map((top) => {
    const dated: Omit<Item, 'lane'>[] = [];
    const walk = (list: TreeNodeVO[], trail: string[], depth: number) =>
      list.forEach((node) => {
        const day = diffDays(node.deadLine || '', `${year.value}-01-01`);
        if (day != null && day >= 0 && day < daysOfYear.value) {
          const meta = statusMeta(node, props.statusOptions);
          dated.push({ node, path: trail, depth, percent: (day / daysOfYear.value) * 100, meta: { text: meta.text, overdue: meta.overdue } });
        }
        if (node.children?.length) walk(node.children, [...trail, node.title || ''], depth + 1);
      });
    walk([top], [], 0);
    // 按日期排序后做泳道分配：挨得近的点上下错开，避免互相遮挡
    dated.sort((a, b) => a.percent - b.percent);
    const laneEnd: number[] = [];
    const items: Item[] = dated.map((item) => {
      // 一个泳道里相邻两点至少间隔约 3% 宽（≈ 11 天）
      let lane = laneEnd.findIndex((end) => item.percent - end >= 3);
      if (lane < 0) {
        lane = laneEnd.length;
        laneEnd.push(item.percent);
      } else {
        laneEnd[lane] = item.percent;
      }
      return { ...item, lane };
    });
    return { node: top, items, height: Math.max(1, items.length ? Math.max(...items.map((i) => i.lane)) + 1 : 1) * LANE + 12 };
  })
);

const totalDated = computed(() => rows.value.reduce((sum, r) => sum + r.items.length, 0));

/** 左侧标签列宽随最长标题自适应，限制在 120 ~ 240 之间 */
const labelWidth = computed(() => {
  const longest = Math.max(4, ...props.tree.map((n) => Array.from(n.title || '').length));
  return Math.min(240, Math.max(120, longest * 14 + 40));
});

// 切换筛选后当前年份可能已不在数据里，仍保留按钮，无需处理
</script>

<style scoped lang="scss">
.tree-timeline {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.tl-toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.tl-legend {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #606266;
  i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
}
.tl-summary {
  margin-left: auto;
  font-size: 12px;
  color: #909399;
}

.tl-grid {
  display: grid;
  grid-template-columns: var(--label-w) minmax(720px, 1fr);
  overflow-x: auto;
  border: 1px solid #ebeef5;
  border-radius: 10px;
}
.tl-head {
  border-bottom: 1px solid #ebeef5;
  background: #f7f8fa;
}
.tl-months {
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  border-bottom: 1px solid #ebeef5;
  background: #f7f8fa;
}
.tl-month {
  padding: 8px 0;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  color: #606266;
  &.current {
    color: #409eff;
    background: #ecf5ff;
  }
}
.tl-label {
  padding: 6px 12px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  border-right: 1px solid #ebeef5;
  border-bottom: 1px solid #ebeef5;
  background: #fff;
}
.tl-label-title {
  font-size: 13px;
  font-weight: 500;
  color: #303133;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tl-label-meta {
  font-size: 12px;
  color: #909399;
}
/* 轨道：一整条，月份分隔线用重复渐变画，与表头 12 等分对齐 */
.tl-track {
  position: relative;
  border-bottom: 1px solid #ebeef5;
  background:
    repeating-linear-gradient(90deg, transparent 0, transparent calc(100% / 12 - 1px), #f2f3f5 calc(100% / 12 - 1px), #f2f3f5 calc(100% / 12)),
    linear-gradient(#fff, #fff);
}
.tl-today {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 0;
  border-left: 1px dashed #f56c6c;
  pointer-events: none;
}
.tl-marker {
  position: absolute;
  width: 12px;
  height: 12px;
  margin-left: -6px;
  border-radius: 50%;
  border: 2px solid #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.12);
  cursor: pointer;
  transition: transform 0.12s;
  &:hover {
    transform: scale(1.35);
    z-index: 3;
  }
  /* 一级目标本身用空心表示，与子项区分 */
  &.top {
    background-image: linear-gradient(#fff, #fff);
    background-size: 4px 4px;
    background-position: center;
    background-repeat: no-repeat;
  }
  &.overdue {
    box-shadow: 0 0 0 2px #f56c6c;
  }
}
.tl-none {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 12px;
  color: #c0c4cc;
}
.tl-empty {
  grid-column: 1 / -1;
  padding: 40px;
  text-align: center;
  color: #909399;
  font-size: 13px;
}
.tl-tip {
  max-width: 320px;
  font-size: 12px;
  line-height: 1.6;
}
.tl-tip-title {
  font-weight: 600;
}
.tl-tip-path {
  color: #c0c4cc;
}
</style>
