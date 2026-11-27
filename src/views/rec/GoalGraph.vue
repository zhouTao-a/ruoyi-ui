<template>
  <div class="goal-graph" :class="{ 'is-fluid': fluid }">
    <div class="goal-graph-tools">
      <button type="button" class="graph-tool" @click="zoom(1.2)">放大</button>
      <button type="button" class="graph-tool" @click="zoom(0.8)">缩小</button>
      <button type="button" class="graph-tool" @click="fit">适应画布</button>
      <span class="graph-hint">{{ hint }}</span>
    </div>
    <div ref="containerRef" class="goal-graph-canvas" :class="{ 'is-pending': !ready }"></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { Text, Rect as GRect, type Group } from '@antv/g';
import { ExtensionCategory, Graph, Rect, register, treeToGraphData, type RectStyleProps, type TreeData } from '@antv/g6';

/** 记录页目标节点，字段与 rec.vue 里格式化后的目标一致 */
interface GoalNode {
  id: string | number;
  title: string;
  content?: string;
  statusText?: string;
  statusClass?: string;
  hasDeadLine?: boolean;
  formattedDate?: { year: string | number; month: string; day: string };
  children?: GoalNode[];
}

const ROOT_ID = 'goal-root';

const props = withDefaults(
  defineProps<{
    goals: GoalNode[];
    /** 为 true 时，传入的这一支本身作为画布根，不再套「全部目标」 */
    asRoot?: boolean;
    /** 节点拆开标题和状态。记录页不传，保持原来的两行文字 */
    rich?: boolean;
    /** 点击节点进入这一支，而不是收起展开 */
    drill?: boolean;
    /** 画布撑满剩余高度 */
    fluid?: boolean;
  }>(),
  { asRoot: false, rich: false, drill: false, fluid: false }
);

const emit = defineEmits<{
  focus: [id: string];
}>();

const hint = computed(() => (props.drill ? '点击子目标进入这一支，拖动画布，滚轮缩放' : '拖动画布，滚轮缩放，点击节点收起或展开'));

const containerRef = ref<HTMLDivElement>();
const ready = ref(false);
let graph: Graph | null = null;
let resizeObserver: ResizeObserver | null = null;
let resizeTimer = 0;
let paintedWidth = 0;
let paintedHeight = 0;

const NODE_WIDTH = () => (props.rich ? 220 : 188);
const NODE_HEIGHT = () => (props.rich ? 78 : 58);

const strokeOf = (statusClass?: string) => {
  if (statusClass === 'status-completed') return '#67c23a';
  if (statusClass === 'status-in-progress') return '#409eff';
  if (statusClass === 'status-overdue') return '#f56c6c';
  if (statusClass === 'status-cancel') return '#e34d59';
  if (statusClass === 'status-paused') return '#8a8a8a';
  if (statusClass === 'status-pending') return '#909399';
  return '#c0c4cc';
};

const dateText = (goal: GoalNode) => {
  if (!goal.hasDeadLine || !goal.formattedDate) return '无截止';
  const date = goal.formattedDate;
  return `${date.year}年${date.month}${date.day}日`;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => {
    if (char === '&') return '&amp;';
    if (char === '<') return '&lt;';
    if (char === '>') return '&gt;';
    if (char === '"') return '&quot;';
    return '&#39;';
  });

const mapNode = (goal: GoalNode): TreeData => ({
  id: String(goal.id),
  data: {
    title: goal.title || '未命名',
    content: goal.content || '',
    statusText: goal.statusText || '',
    dateText: dateText(goal),
    stroke: strokeOf(goal.statusClass),
    statusClass: goal.statusClass || '',
    isRoot: false
  },
  children: (goal.children || []).map(mapNode)
});

/** 多个顶层目标挂到虚拟根上；指定一支时，这一支自己就是根 */
const toTree = (goals: GoalNode[]): TreeData => {
  if (props.asRoot && goals.length === 1) {
    return mapNode(goals[0]);
  }
  return {
    id: ROOT_ID,
    data: { title: '全部目标', isRoot: true },
    children: goals.map(mapNode)
  };
};

const tagColor = (statusClass?: string) => {
  if (statusClass === 'status-completed') return ['#67c23a', '#f0f9eb'];
  if (statusClass === 'status-in-progress') return ['#409eff', '#ecf5ff'];
  if (statusClass === 'status-overdue') return ['#f56c6c', '#fef0f0'];
  if (statusClass === 'status-cancel') return ['#e34d59', '#fff1f0'];
  if (statusClass === 'status-paused') return ['#8a8a8a', '#f5f5f5'];
  return ['#909399', '#f4f4f5'];
};

interface CardData {
  title?: string;
  statusText?: string;
  dateText?: string;
  statusClass?: string;
  isRoot?: boolean;
}

const FONT = 'Microsoft YaHei, sans-serif';

/** 按大致字宽截断，画布文字不走网页缩放，避免发糊 */
const clipText = (text: string, maxPx: number, fontSize: number) => {
  let used = 0;
  let result = '';
  for (const char of Array.from(text || '')) {
    const width = char.charCodeAt(0) > 255 ? fontSize : fontSize * 0.6;
    if (used + width > maxPx) return `${result}…`;
    used += width;
    result += char;
  }
  return result;
};

/**
 * 用画布绘制卡片。网页节点在缩放不是 1 时会被拉伸发糊，而且不会再变清晰。
 */
class GoalCard extends Rect {
  render(attributes: Required<RectStyleProps>, container: Group) {
    super.render(attributes, container);
    const data = (this.context.graph.getNodeData(this.id)?.data || {}) as CardData;
    const [width, height] = this.getSize(attributes);
    if (data.isRoot) {
      this.upsert(
        'title',
        Text,
        {
          x: 0,
          y: 0,
          text: '全部目标',
          fontSize: 14,
          fontWeight: 'bold',
          fontFamily: FONT,
          fill: '#303133',
          textAlign: 'center',
          textBaseline: 'middle'
        },
        this
      );
      this.upsert('chip', GRect, false, this);
      this.upsert('chip-text', Text, false, this);
      this.upsert('date', Text, false, this);
      return;
    }
    const left = -width / 2 + 12;
    const top = -height / 2 + 12;
    this.upsert(
      'title',
      Text,
      {
        x: left,
        y: top,
        text: clipText(data.title || '未命名', width - 24, 13),
        fontSize: 13,
        fontWeight: 'bold',
        fontFamily: FONT,
        fill: '#303133',
        textAlign: 'left',
        textBaseline: 'top'
      },
      this
    );
    const statusText = data.statusText || '';
    const [color, bg] = tagColor(data.statusClass);
    const chipWidth = Math.max(44, Array.from(statusText).length * 13 + 16);
    const chipHeight = 20;
    const chipY = top + 26;
    this.upsert('chip', GRect, statusText ? { x: left, y: chipY, width: chipWidth, height: chipHeight, radius: 10, fill: bg } : false, this);
    this.upsert(
      'chip-text',
      Text,
      statusText
        ? {
            x: left + chipWidth / 2,
            y: chipY + chipHeight / 2,
            text: statusText,
            fontSize: 12,
            fontFamily: FONT,
            fill: color,
            textAlign: 'center',
            textBaseline: 'middle'
          }
        : false,
      this
    );
    this.upsert(
      'date',
      Text,
      {
        x: left + (statusText ? chipWidth + 8 : 0),
        y: chipY + chipHeight / 2,
        text: clipText(data.dateText || '', width - (statusText ? chipWidth + 36 : 24), 12),
        fontSize: 12,
        fontFamily: FONT,
        fill: '#909399',
        textAlign: 'left',
        textBaseline: 'middle'
      },
      this
    );
  }
}

register(ExtensionCategory.NODE, 'goal-card', GoalCard);

const nodeLabel = (data: { title?: string; statusText?: string; dateText?: string; isRoot?: boolean }) => {
  if (data.isRoot) return '全部目标';
  const extra = [data.statusText, data.dateText].filter(Boolean).join(' · ');
  return extra ? `${data.title}\n${extra}` : data.title || '';
};

const createGraph = (size: { width: number; height: number }) => {
  if (!containerRef.value) return;
  graph = new Graph({
    container: containerRef.value,
    width: size.width,
    height: size.height,
    padding: 24,
    data: treeToGraphData(toTree(props.goals)),
    node: props.rich
      ? {
          type: 'goal-card',
          style: {
            size: [NODE_WIDTH(), NODE_HEIGHT()],
            radius: 8,
            fill: (datum: { data?: { isRoot?: boolean } }) => (datum.data?.isRoot ? '#e8f3ff' : '#fff'),
            stroke: (datum: { data?: { isRoot?: boolean; stroke?: string } }) => (datum.data?.isRoot ? '#409eff' : datum.data?.stroke || '#c0c4cc'),
            lineWidth: 1.5,
            cursor: 'pointer'
          }
        }
      : {
          type: 'rect',
          style: {
            size: [188, 58],
            radius: 8,
            fill: (datum: { data?: { isRoot?: boolean } }) => (datum.data?.isRoot ? '#e8f3ff' : '#fff'),
            stroke: (datum: { data?: { isRoot?: boolean; stroke?: string } }) => (datum.data?.isRoot ? '#409eff' : datum.data?.stroke || '#c0c4cc'),
            lineWidth: 1.5,
            labelText: (datum: { data?: { title?: string; statusText?: string; dateText?: string; isRoot?: boolean } }) =>
              nodeLabel(datum.data || {}),
            labelFill: '#303133',
            labelFontSize: 12,
            labelLineHeight: 16,
            labelPlacement: 'center',
            labelWordWrap: true,
            labelMaxWidth: 168,
            labelMaxLines: 2,
            cursor: 'pointer'
          }
        },
    edge: {
      type: 'cubic-horizontal',
      style: {
        stroke: '#c0c4cc',
        lineWidth: 1
      }
    },
    layout: {
      type: 'mindmap',
      direction: 'LR',
      getHeight: () => NODE_HEIGHT(),
      getWidth: () => NODE_WIDTH(),
      getVGap: () => 16,
      getHGap: () => 64
    },
    behaviors: props.drill
      ? ['drag-canvas', 'zoom-canvas']
      : ['drag-canvas', 'zoom-canvas', { type: 'collapse-expand', trigger: 'click', animation: false }],
    plugins: [
      {
        type: 'tooltip',
        enable: (event: { targetType?: string }) => event.targetType === 'node',
        getContent: (
          _event: unknown,
          items: Array<{ id?: string; data?: { title?: string; statusText?: string; dateText?: string; content?: string; isRoot?: boolean } }>
        ) => {
          const data = items?.[0]?.data;
          if (!data || data.isRoot) return '全部目标';
          const content = data.content ? `<div style="margin-top:6px;color:#606266;">${escapeHtml(data.content)}</div>` : '';
          return `<div style="max-width:260px;font-size:13px;line-height:1.5;">
            <div style="font-weight:600;">${escapeHtml(data.title || '')}</div>
            <div style="margin-top:4px;color:#909399;">${escapeHtml(data.statusText || '')} · ${escapeHtml(data.dateText || '')}</div>
            ${content}
          </div>`;
        }
      }
    ],
    animation: false
  });
  if (props.drill) {
    graph.on('node:click', (event: { target?: { id?: string } }) => {
      const id = event.target?.id;
      if (!id || id === ROOT_ID || !graph) return;
      const children = graph.getNodeData(id)?.children;
      if (!Array.isArray(children) || children.length === 0) return;
      emit('focus', id);
    });
  }
};

const readSize = () => {
  const el = containerRef.value;
  if (!el) return null;
  const width = Math.floor(el.clientWidth);
  const height = Math.floor(el.clientHeight);
  if (width < 20 || height < 20) return null;
  return { width, height };
};

/** 等容器尺寸稳定后再按真实像素绘制，避免先画小图再拉大导致发糊 */
const renderGraph = async () => {
  const size = readSize();
  if (!size) return;
  if (!graph) {
    createGraph(size);
    paintedWidth = size.width;
    paintedHeight = size.height;
  }
  if (!graph) return;
  if (paintedWidth !== size.width || paintedHeight !== size.height) {
    graph.resize(size.width, size.height);
    paintedWidth = size.width;
    paintedHeight = size.height;
  }
  graph.setData(treeToGraphData(toTree(props.goals)));
  await graph.render();
  await graph.fitView();
  ready.value = true;
};

const scheduleRender = () => {
  const size = readSize();
  if (!size) return;
  const width = size.width;
  const height = size.height;
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    const now = readSize();
    if (!now || now.width !== width || now.height !== height) {
      scheduleRender();
      return;
    }
    renderGraph();
  }, 80);
};

const zoom = (ratio: number) => {
  graph?.zoomBy(ratio);
};

const fit = () => {
  graph?.fitView();
};

watch(
  () => props.goals,
  () => {
    scheduleRender();
  },
  { deep: true }
);

watch(
  () => containerRef.value,
  (el) => {
    resizeObserver?.disconnect();
    if (!el) return;
    resizeObserver = new ResizeObserver(() => {
      scheduleRender();
    });
    resizeObserver.observe(el);
    scheduleRender();
  }
);

onBeforeUnmount(() => {
  window.clearTimeout(resizeTimer);
  resizeObserver?.disconnect();
  resizeObserver = null;
  graph?.destroy();
  graph = null;
});
</script>

<style scoped>
.goal-graph {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 560px;
}

.goal-graph.is-fluid {
  flex: 1;
  min-height: 0;
  height: 100%;
}

.goal-graph-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.graph-tool {
  padding: 4px 12px;
  border: 1px solid #dcdfe6;
  border-radius: 6px;
  background: #fff;
  color: #606266;
  cursor: pointer;
  font-size: 13px;
}

.graph-tool:hover {
  color: #409eff;
  border-color: #c6e2ff;
}

.graph-hint {
  color: #909399;
  font-size: 12px;
}

.goal-graph-canvas {
  height: 560px;
  border: 1px solid #ebeef5;
  border-radius: 8px;
  background: #fafafa;
}

.goal-graph-canvas.is-pending {
  opacity: 0;
}

.goal-graph.is-fluid .goal-graph-canvas {
  flex: 1;
  height: auto;
  min-height: 0;
}
</style>
