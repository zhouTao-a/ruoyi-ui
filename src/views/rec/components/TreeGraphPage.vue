<template>
  <div class="p-2 tree-page">
    <el-card shadow="never" class="tree-card">
      <template #header>
        <div class="toolbar">
          <div class="toolbar-left">
            <el-button type="primary" icon="Plus" @click="openAdd(0)" v-hasPermi="[perm('add')]">新增一级{{ noun }}</el-button>
            <el-radio-group v-model="view">
              <el-radio-button value="graph">导图</el-radio-button>
              <el-radio-button value="list">列表</el-radio-button>
              <el-radio-button value="kanban">看板</el-radio-button>
              <el-radio-button value="timeline">时间轴</el-radio-button>
            </el-radio-group>
            <el-button v-if="view === 'list' && canEdit" plain :disabled="!selectedIds.length" @click="openBatchStatus" v-hasPermi="[perm('edit')]">
              修改状态{{ selectedIds.length ? `（${selectedIds.length}）` : '' }}
            </el-button>
          </div>
          <div class="toolbar-right">
            <!-- 列表：展开/折叠开关放在筛选最前面 -->
            <el-switch v-if="view === 'list'" v-model="expandAll" active-text="全部展开" inactive-text="全部折叠" />
            <!-- 导图：直接选一个一级节点聚焦到那一支 -->
            <el-select v-if="view === 'graph'" v-model="focusSelect" :placeholder="`全部一级${noun}`" clearable filterable style="width: 200px">
              <el-option v-for="node in visibleTree" :key="node.id" :label="node.title" :value="node.id" />
            </el-select>
            <el-input v-model="filter.keyword" placeholder="按标题筛选" clearable prefix-icon="Search" style="width: 180px" />
            <el-select v-model="filter.status" placeholder="全部状态" clearable style="width: 130px">
              <el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <el-select v-if="mode === 'study'" v-model="filter.category" placeholder="全部分类" clearable style="width: 130px">
              <el-option v-for="item in categoryOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <el-button icon="Refresh" circle title="刷新" @click="load()" />
          </div>
        </div>
        <!-- 周期筛选：按截止日期落在所选周期内筛选，对四个视图都生效 -->
        <div class="period-bar">
          <span class="period-label">截止周期</span>
          <el-radio-group v-model="period.preset" size="small" @change="clearCustomPeriod">
            <el-radio-button v-for="p in PERIOD_PRESETS" :key="p.value" :value="p.value">{{ p.label }}</el-radio-button>
          </el-radio-group>
          <span class="period-sep">自定义</span>
          <el-date-picker
            v-model="period.year"
            type="year"
            value-format="YYYY"
            placeholder="选年"
            clearable
            size="small"
            style="width: 110px"
            @change="pickCustom('year')"
          />
          <el-date-picker
            v-model="period.month"
            type="month"
            value-format="YYYY-MM"
            placeholder="选月"
            clearable
            size="small"
            style="width: 130px"
            @change="pickCustom('month')"
          />
          <el-tooltip content="选这一周里的任意一天" placement="top">
            <el-date-picker
              v-model="period.week"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选周"
              clearable
              size="small"
              style="width: 150px"
              @change="pickCustom('week')"
            />
          </el-tooltip>
          <span v-if="rangeLabel" class="period-range">{{ rangeLabel }}</span>
          <el-button
            v-if="period.preset || period.year || period.month || period.week"
            link
            type="primary"
            size="small"
            icon="Close"
            @click="clearPeriod"
            >清除周期</el-button
          >
        </div>
      </template>

      <!-- 导图 / 看板 / 时间轴：选中某个节点后在这里出现操作条（列表视图直接在行内操作） -->
      <template v-if="view !== 'list'">
        <transition name="el-fade-in-linear">
          <div v-if="selectedNode" class="selected-bar">
            <div class="selected-main">
              <dict-tag :options="task_status" :value="selectedNode.status" />
              <span v-if="statusMeta(selectedNode, statusOptions).overdue" class="overdue-tag">已逾期</span>
              <span class="selected-title">{{ selectedNode.title }}</span>
              <span class="selected-meta">{{ selectedPath }} · {{ deadlineText(selectedNode) }} · 进度 {{ selectedNode.progress ?? 0 }}%</span>
            </div>
            <div class="selected-actions">
              <el-button v-if="view === 'graph'" size="small" icon="Aim" @click="focusId = selectedNode.id">进入这一支</el-button>
              <el-button size="small" type="primary" plain icon="Plus" @click="openAdd(selectedNode.id)" v-hasPermi="[perm('add')]">子项</el-button>
              <el-button size="small" type="primary" icon="Edit" @click="openEdit(selectedNode)" v-hasPermi="[perm('edit')]">编辑</el-button>
              <el-button size="small" type="danger" plain icon="Delete" @click="removeNode(selectedNode)" v-hasPermi="[perm('remove')]"
                >删除</el-button
              >
            </div>
          </div>
        </transition>
      </template>

      <!-- 导图视图 -->
      <template v-if="view === 'graph'">
        <div class="path-bar">
          <el-breadcrumb separator="/">
            <el-breadcrumb-item>
              <span class="path-link" :class="{ current: !focusId }" @click="focusId = null">{{ rootLabel }}</span>
            </el-breadcrumb-item>
            <el-breadcrumb-item v-for="item in focusPath" :key="item.id">
              <span class="path-link" :class="{ current: String(item.id) === String(focusId) }" @click="focusId = item.id">{{ item.title }}</span>
            </el-breadcrumb-item>
          </el-breadcrumb>
          <span class="path-meta">共 {{ totalInTree }} 个{{ noun }}</span>
        </div>
        <div class="graph-panel">
          <goal-graph
            v-if="graphGoals.length"
            editable
            fluid
            :as-root="focusId != null"
            :goals="graphGoals"
            :root-label="rootLabel"
            :selected-id="selectedId"
            @select="onGraphSelect"
            @add="openAdd"
          />
          <el-empty v-else-if="!loading" :description="tree.length ? '没有符合条件的' + noun : '暂无' + noun + '，点击左上角新增'">
            <el-button v-if="!tree.length" type="primary" icon="Plus" @click="openAdd(0)" v-hasPermi="[perm('add')]">新增一级{{ noun }}</el-button>
          </el-empty>
        </div>
      </template>

      <!-- 列表视图 -->
      <el-table
        v-else-if="view === 'list'"
        :key="expandAll ? 'expanded' : 'collapsed'"
        v-loading="loading"
        :data="visibleTree"
        row-key="id"
        :default-expand-all="expandAll"
        :tree-props="{ children: 'children' }"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="48" />
        <el-table-column label="标题" prop="title" min-width="240" align="left">
          <template #default="scope">
            <span class="row-title">{{ scope.row.title }}</span>
          </template>
        </el-table-column>
        <el-table-column v-if="mode === 'study'" label="分类" prop="category" width="110" align="center">
          <template #default="scope">
            <dict-tag v-if="scope.row.category" :options="rec_study_category" :value="scope.row.category" />
            <span v-else class="text-muted">—</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" prop="status" width="150" align="center">
          <template #default="scope">
            <!-- 有修改权限时单元格即下拉，选中即保存 -->
            <el-select
              v-if="canEdit"
              :model-value="scope.row.status"
              size="small"
              class="inline-status"
              @change="(val: string) => changeStatus(scope.row, val)"
            >
              <el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <dict-tag v-else :options="task_status" :value="scope.row.status" />
            <el-tag v-if="statusMeta(scope.row, statusOptions).overdue" type="danger" size="small" effect="plain">已逾期</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="进度" prop="progress" width="200" align="center" class-name="progress-col">
          <template #default="scope">
            <!-- 叶子节点：行内滑条，松手即保存 -->
            <div v-if="canEdit && isLeaf(scope.row)" class="inline-progress">
              <!-- 双向绑定到本地草稿：Element 滑条松手时 change 回传的是 modelValue，单向绑定回传的永远是旧值 -->
              <el-slider
                :model-value="progressDrafts[String(scope.row.id)] ?? Number(scope.row.progress ?? 0)"
                :min="0"
                :max="100"
                :step="5"
                :show-tooltip="false"
                @update:model-value="(val: number | number[]) => setProgressDraft(scope.row, Number(val))"
                @change="saveProgress(scope.row)"
              />
              <span class="progress-num">{{ progressDrafts[String(scope.row.id)] ?? scope.row.progress ?? 0 }}%</span>
            </div>
            <!-- 非叶子节点：进度由子项平均而来，只展示 -->
            <div v-else class="inline-progress">
              <el-progress
                :percentage="Number(scope.row.progress ?? 0)"
                :stroke-width="8"
                :show-text="false"
                :status="Number(scope.row.progress) >= 100 ? 'success' : undefined"
              />
              <span class="progress-num">{{ scope.row.progress ?? 0 }}%</span>
              <span v-if="!isLeaf(scope.row)" class="auto-badge" title="由子项进度平均而来">自动</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="截止日期" prop="deadLine" width="170" align="center">
          <template #default="scope">
            <template v-if="scope.row.deadLine">
              <div>{{ formatDay(scope.row.deadLine) }}</div>
              <div class="deadline-sub" :class="{ danger: statusMeta(scope.row, statusOptions).overdue }">{{ deadlineText(scope.row) }}</div>
            </template>
            <span v-else class="text-muted">无截止</span>
          </template>
        </el-table-column>
        <el-table-column label="排序" prop="sortOrder" width="70" align="center" />
        <el-table-column label="操作" width="120" align="center" class-name="small-padding fixed-width nowrap-col" fixed="right">
          <template #default="scope">
            <el-tooltip content="编辑" placement="top">
              <el-button link type="primary" icon="Edit" @click="openEdit(scope.row)" v-hasPermi="[perm('edit')]" />
            </el-tooltip>
            <el-tooltip content="新增子项" placement="top">
              <el-button link type="primary" icon="Plus" @click="openAdd(scope.row.id)" v-hasPermi="[perm('add')]" />
            </el-tooltip>
            <el-tooltip content="删除" placement="top">
              <el-button link type="danger" icon="Delete" @click="removeNode(scope.row)" v-hasPermi="[perm('remove')]" />
            </el-tooltip>
          </template>
        </el-table-column>
      </el-table>

      <!-- 看板 / 时间轴 -->
      <template v-else>
        <tree-kanban
          v-if="view === 'kanban'"
          v-loading="loading"
          :tree="visibleTree"
          :mode="mode"
          :status-options="statusOptions"
          :can-edit="canEdit"
          @change-status="changeStatus"
          @select="onGraphSelect"
        />
        <tree-timeline v-else v-loading="loading" :tree="visibleTree" :mode="mode" :status-options="statusOptions" @select="onGraphSelect" />
      </template>
    </el-card>

    <node-form-drawer
      v-model="drawer.visible"
      :mode="mode"
      :node="drawer.node"
      :parent-id="drawer.parentId"
      :tree="tree"
      :status-options="statusOptions"
      :category-options="categoryOptions"
      :can-edit="canEdit"
      :can-remove="canRemove"
      :saving="drawer.saving"
      @submit="submitForm"
      @remove="removeNode"
    />

    <el-dialog title="批量修改状态" v-model="batchDialog.visible" width="400px" append-to-body>
      <el-form label-width="80px">
        <el-form-item label="状态">
          <el-select v-model="batchDialog.status" placeholder="请选择状态" style="width: 100%">
            <el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="batchDialog.visible = false">取 消</el-button>
        <el-button type="primary" :loading="drawer.saving" @click="submitBatchStatus">确 定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, reactive, ref, toRefs, watch } from 'vue';
import * as goalApi from '@/api/rec/recGoal';
import * as studyApi from '@/api/rec/recStudy';
import GoalGraph from '@/views/rec/GoalGraph.vue';
import NodeFormDrawer from './NodeFormDrawer.vue';
import TreeKanban from './TreeKanban.vue';
import TreeTimeline from './TreeTimeline.vue';
import {
  PERIOD_PRESETS,
  PeriodPreset,
  PeriodRange,
  TreeNodeVO,
  TreeMode,
  collectIds,
  countDescendants,
  customRange,
  deadlineText,
  filterTree,
  findNode,
  findPath,
  formatDay,
  isLeaf,
  permKey,
  presetRange,
  statusMeta,
  toGraphNode
} from '@/views/rec/utils/treeNode';
import { checkPermi } from '@/utils/permission';

type ViewName = 'graph' | 'list' | 'kanban' | 'timeline';

/**
 * 目标 / 学习共用的管理页，四个视图共用同一份筛选结果：
 * 导图（看层级）/ 列表（逐行维护）/ 看板（按状态推进）/ 时间轴（看节奏）。
 * mode 决定走哪套接口、权限前缀与文案；两套数据结构一致，差别只在「学习」多一个分类。
 * 进度规则：叶子可手填，非叶子由后端按子项平均自动汇总，前端只展示。
 */
const props = withDefaults(defineProps<{ mode: TreeMode }>(), { mode: 'goal' });

const { proxy } = getCurrentInstance() as ComponentInternalInstance;
const { task_status, rec_study_category } = toRefs<any>(proxy?.useDict('task_status', 'rec_study_category'));

const noun = computed(() => (props.mode === 'study' ? '学习' : '目标'));
const rootLabel = computed(() => `全部${noun.value}`);
// 目标与学习的接口一一对应，按 mode 选一套，页面逻辑不用区分
const goalApis = {
  list: goalApi.listRecGoal,
  add: goalApi.addRecGoal,
  update: goalApi.updateRecGoal,
  remove: goalApi.delRecGoal,
  batchStatus: goalApi.batchUpdateRecGoalStatus
};
const studyApis = {
  list: studyApi.listRecStudy,
  add: studyApi.addRecStudy,
  update: studyApi.updateRecStudy,
  remove: studyApi.delRecStudy,
  batchStatus: studyApi.batchUpdateRecStudyStatus
};
const api = computed(() => (props.mode === 'study' ? studyApis : goalApis));
const perm = (action: string) => permKey(props.mode, action);
const canEdit = computed(() => checkPermi([perm('edit')]));
const canRemove = computed(() => checkPermi([perm('remove')]));

const statusOptions = computed<Array<{ value: string; label: string }>>(() => (task_status.value || []) as any[]);
const categoryOptions = computed<Array<{ value: string; label: string }>>(() => (rec_study_category.value || []) as any[]);

const loading = ref(false);
const tree = ref<TreeNodeVO[]>([]);
const view = ref<ViewName>('graph');
const expandAll = ref(false);
const filter = reactive<{ keyword: string; status: string; category: string }>({ keyword: '', status: '', category: '' });

// 周期筛选：快捷预设与三个自定义选择互斥，最后操作的那个生效
const period = reactive<{ preset: '' | PeriodPreset; year: string; month: string; week: string }>({ preset: '', year: '', month: '', week: '' });
/** 选了预设，清空三个自定义选择 */
const clearCustomPeriod = () => {
  period.year = '';
  period.month = '';
  period.week = '';
};
/** 选了某个自定义选择，清空预设和另外两个自定义选择 */
const pickCustom = (picked: 'year' | 'month' | 'week') => {
  period.preset = '';
  (['year', 'month', 'week'] as const).forEach((key) => {
    if (key !== picked) period[key] = '';
  });
};
const clearPeriod = () => {
  period.preset = '';
  clearCustomPeriod();
};

const periodRange = computed<PeriodRange | null>(() => {
  if (period.preset) return presetRange(period.preset);
  if (period.year) return customRange('year', period.year);
  if (period.month) return customRange('month', period.month);
  if (period.week) return customRange('week', period.week);
  return null;
});
const rangeLabel = computed(() => {
  const r = periodRange.value;
  return r ? `${r.start} ~ ${r.end}` : '';
});

// 聚焦：只看某一支。null 表示看整棵树
const focusId = ref<string | number | null>(null);
const selectedId = ref<string | number | null>(null);

/** 一级下拉与 focusId 的桥接：el-select 清空时给的是空串，这里统一成 null */
const focusSelect = computed<string | number | '' | undefined>({
  get: () => (focusId.value == null ? undefined : focusId.value),
  set: (val) => {
    focusId.value = val === '' || val == null ? null : val;
  }
});

// 行内直接编辑：状态选中即存，进度滑条松手即存
const savingRowId = ref<string | null>(null);
/** 各行正在拖动的进度草稿（id → 值），松手时以它为准保存 */
const progressDrafts = reactive<Record<string, number>>({});

const setProgressDraft = (row: TreeNodeVO, value: number) => {
  if (row.id != null) progressDrafts[String(row.id)] = value;
};

const selectedIds = ref<Array<string | number>>([]);
const drawer = reactive<{ visible: boolean; node: TreeNodeVO | null; parentId: string | number; saving: boolean }>({
  visible: false,
  node: null,
  parentId: 0,
  saving: false
});
const batchDialog = reactive({ visible: false, status: '' });

const statusLabels = computed(() => statusOptions.value);

const visibleTree = computed(() => filterTree(tree.value, { ...filter, range: periodRange.value }));

/** 导图数据：聚焦时只取那一支，并把它作为画布根 */
const graphGoals = computed(() => {
  if (focusId.value != null) {
    const node = findNode(visibleTree.value, focusId.value);
    return node ? [toGraphNode(node, statusLabels.value)] : [];
  }
  return visibleTree.value.map((node) => toGraphNode(node, statusLabels.value));
});

const focusPath = computed(() => (focusId.value != null ? findPath(tree.value, focusId.value) : []));

const selectedNode = computed(() => (selectedId.value != null ? findNode(tree.value, selectedId.value) : undefined));
/** 选中节点的祖先路径（不含自己），看板 / 时间轴里的操作条用 */
const selectedPath = computed(
  () =>
    findPath(tree.value, selectedId.value)
      .slice(0, -1)
      .map((n) => n.title)
      .join(' / ') || `一级${noun.value}`
);

const totalInTree = computed(() => collectIds(visibleTree.value).length);

/**
 * 拉取列表。silent 为 true 时不显示加载圈，用于行内编辑后的后台同步：
 * 本地已先按规则更新过界面，静默刷新只是拿服务端的最终值，不应该让用户看见"刷新"。
 */
const load = async (silent = false) => {
  if (!silent) loading.value = true;
  try {
    // 一级数量有限，一次拉全后在本地做筛选与裁剪，导图才能整棵呈现
    const res = await api.value.list({ pageNum: 1, pageSize: 500 });
    tree.value = proxy?.handleTree<TreeNodeVO>(res.rows || [], 'id', 'parentId') || [];
    // 刷新后焦点或选中项可能已被删除
    if (focusId.value != null && !findNode(tree.value, focusId.value)) focusId.value = null;
    if (selectedId.value != null && !findNode(tree.value, selectedId.value)) selectedId.value = null;
  } finally {
    if (!silent) loading.value = false;
  }
};

/**
 * 本地先应用进度：改这一行，并按"父级 = 子项平均"的规则逐级向上更新，
 * 与服务端的汇总规则一致，这样松手后界面立刻就是最终效果。
 */
const applyProgressLocally = (id: string | number, progress: number) => {
  const node = findNode(tree.value, id);
  if (!node) return;
  node.progress = progress;
  const ancestors = findPath(tree.value, id).slice(0, -1).reverse();
  for (const parent of ancestors) {
    const values = (parent.children || []).map((c) => Number(c.progress ?? 0));
    parent.progress = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : parent.progress;
  }
};

const onGraphSelect = (id: string | number) => {
  selectedId.value = id;
};

const changeStatus = async (row: TreeNodeVO, status: string) => {
  if (!row.id || status === row.status) return;
  // 乐观更新：先把状态改到界面上，再静默同步；改成已完成时进度按服务端规则视为 100
  const node = findNode(tree.value, row.id);
  if (node) {
    node.status = status;
    if (status === 'completed') applyProgressLocally(row.id, 100);
  }
  savingRowId.value = String(row.id);
  try {
    await api.value.batchStatus([row.id], status);
    proxy?.$modal.msgSuccess('状态已更新');
    await load(true);
  } finally {
    savingRowId.value = null;
  }
};

const saveProgress = async (row: TreeNodeVO) => {
  const progress = progressDrafts[String(row.id)] ?? Number(row.progress ?? 0);
  if (!row.id || progress === Number(row.progress ?? 0)) return;
  // 松手即生效：本地先更新，不等接口；接口完成后静默对齐服务端的值
  applyProgressLocally(row.id, progress);
  savingRowId.value = String(row.id);
  try {
    // 修改接口按整行提交；children 不是后端字段，去掉
    const payload = { ...row };
    delete payload.children;
    await api.value.update({ ...payload, progress });
    await load(true);
    // 服务端值已回来，草稿可以清掉
    delete progressDrafts[String(row.id)];
  } catch (e) {
    // 保存失败要把界面恢复成服务端的真实值
    delete progressDrafts[String(row.id)];
    await load(true);
    throw e;
  } finally {
    savingRowId.value = null;
  }
};

const openAdd = (parentId: string | number) => {
  drawer.node = null;
  drawer.parentId = parentId ?? 0;
  drawer.visible = true;
};

const openEdit = (node: TreeNodeVO) => {
  drawer.node = node;
  drawer.parentId = node.parentId ?? 0;
  drawer.visible = true;
};

const submitForm = async (form: TreeNodeVO) => {
  drawer.saving = true;
  try {
    if (form.id) {
      await api.value.update(form);
    } else {
      await api.value.add(form);
    }
    proxy?.$modal.msgSuccess('保存成功');
    drawer.visible = false;
    // 新增子项后自动进入该父级，方便连续录入
    if (!form.id && Number(form.parentId) !== 0) {
      focusId.value = form.parentId ?? null;
    }
    await load();
  } finally {
    drawer.saving = false;
  }
};

const removeNode = async (node: TreeNodeVO) => {
  const descendantCount = countDescendants(node);
  const tip = descendantCount ? `将连同 ${descendantCount} 个子${noun.value}一并删除，` : '';
  await proxy?.$modal.confirm(`是否删除「${node.title}」？${tip}删除后不可恢复。`);
  await api.value.remove(node.id);
  proxy?.$modal.msgSuccess('删除成功');
  drawer.visible = false;
  if (String(selectedId.value) === String(node.id)) selectedId.value = null;
  if (
    String(focusId.value) === String(node.id) ||
    (focusId.value != null && findPath(tree.value, focusId.value).some((item) => String(item.id) === String(node.id)))
  ) {
    focusId.value = null;
  }
  await load();
};

const onSelectionChange = (selection: TreeNodeVO[]) => {
  selectedIds.value = selection.map((item) => item.id);
};

const openBatchStatus = () => {
  batchDialog.status = '';
  batchDialog.visible = true;
};

const submitBatchStatus = async () => {
  if (!batchDialog.status) {
    proxy?.$modal.msgWarning('请选择状态');
    return;
  }
  drawer.saving = true;
  try {
    await api.value.batchStatus(selectedIds.value, batchDialog.status);
    proxy?.$modal.msgSuccess('修改成功');
    batchDialog.visible = false;
    await load();
  } finally {
    drawer.saving = false;
  }
};

// 筛选条件变化后，如果当前焦点已不在结果里，退回整棵树
watch(visibleTree, () => {
  if (focusId.value != null && !findNode(visibleTree.value, focusId.value)) focusId.value = null;
  if (selectedId.value != null && !findNode(visibleTree.value, selectedId.value)) selectedId.value = null;
});

onMounted(load);
</script>

<style lang="scss" scoped>
.tree-card {
  :deep(.el-card__header) {
    padding: 12px 16px;
  }
  :deep(.el-card__body) {
    padding: 12px 16px 16px;
    display: flex;
    flex-direction: column;
    /* 导图撑满视口剩余高度；减去的约等于顶栏 + 页签 + 两行工具栏 */
    min-height: calc(100vh - 200px);
  }
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.period-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed #ebeef5;
}
.period-label {
  font-size: 13px;
  color: #909399;
}
.period-sep {
  margin: 0 4px;
  font-size: 12px;
  color: #c0c4cc;
}
.period-range {
  font-size: 12px;
  color: #409eff;
}

.path-bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 6px 4px 10px;
}
.path-link {
  cursor: pointer;
  color: #409eff;
}
.path-link.current {
  color: #303133;
  cursor: default;
  font-weight: 600;
}
.path-meta {
  margin-left: auto;
  font-size: 12px;
  color: #909399;
}

.selected-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 8px 12px;
  margin-bottom: 8px;
  border: 1px solid #d6e8ff;
  border-radius: 8px;
  background: #f0f7ff;
}
/* 导图视图里选中条紧贴画布，不留外边距 */
.graph-panel {
  flex: 1;
  min-height: 520px;
  display: flex;
  flex-direction: column;
}
.selected-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.selected-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.selected-meta {
  font-size: 12px;
  color: #909399;
}
.overdue-tag {
  padding: 0 6px;
  border-radius: 10px;
  background: #fef0f0;
  color: #f56c6c;
  font-size: 12px;
}

.row-title {
  font-weight: 500;
  color: #303133;
}
.deadline-sub {
  font-size: 12px;
  color: #909399;
}
.deadline-sub.danger {
  color: #f56c6c;
}
.text-muted {
  color: #c0c4cc;
}
/* 操作列三个图标按钮强制同一行 */
:deep(.nowrap-col .cell) {
  white-space: nowrap;
}
/* 列表内直接编辑：状态下拉做成"看起来像展示、点上去能改" */
.inline-status {
  width: 104px;
  :deep(.el-select__wrapper) {
    box-shadow: none;
    background: transparent;
    padding-left: 4px;
    justify-content: center;
  }
  &:hover :deep(.el-select__wrapper) {
    box-shadow: 0 0 0 1px var(--el-input-hover-border-color) inset;
  }
}
/* 进度列不裁切，保证滑条圆点的整块热区都能点到 */
:deep(.progress-col .cell) {
  overflow: visible;
}
.inline-progress {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
  :deep(.el-slider) {
    flex: 1;
    min-width: 0;
    /* 保持 Element 默认的 32px 高度：圆点热区是 36×36，压矮会被单元格裁掉导致拖不动 */
  }
  :deep(.el-progress) {
    flex: 1;
    min-width: 0;
  }
}
.progress-num {
  flex: none;
  width: 36px;
  text-align: right;
  font-size: 12px;
  color: #606266;
}
.auto-badge {
  flex: none;
  padding: 0 6px;
  border-radius: 8px;
  background: #f4f4f5;
  color: #909399;
  font-size: 11px;
}
</style>
