<template>
  <div class="p-2 introspect-page">
    <div class="layout">
      <!-- 左侧：自省主题 -->
      <el-card shadow="never" class="theme-card">
        <template #header>
          <div class="theme-header">
            <span class="panel-title">自省主题</span>
            <el-button type="primary" size="small" icon="Plus" @click="openAddTheme" v-hasPermi="['rec:recIntrospect:add']">新增</el-button>
          </div>
        </template>
        <div v-loading="themeLoading" class="theme-list">
          <div
            v-for="theme in themeList"
            :key="theme.id"
            class="theme-item"
            :class="{ active: String(theme.id) === String(currentThemeId), enabled: theme.status === 'active' }"
            @click="selectTheme(theme)"
          >
            <span class="theme-dot" :title="theme.status === 'active' ? '生效中' : '未生效'"></span>
            <div class="theme-main">
              <div class="theme-title">{{ theme.title }}</div>
              <div class="theme-meta">{{ theme.status === 'active' ? '生效中' : '未生效' }} · 本月 {{ monthCountOf(theme.id) }} 条</div>
            </div>
            <div class="theme-actions" @click.stop>
              <el-tooltip content="设为生效" placement="top" v-if="theme.status !== 'active'">
                <el-button link type="success" icon="Switch" @click="activateTheme(theme)" v-hasPermi="['rec:recIntrospect:edit']" />
              </el-tooltip>
              <el-tooltip content="修改" placement="top">
                <el-button link type="primary" icon="Edit" @click="openEditTheme(theme)" v-hasPermi="['rec:recIntrospect:edit']" />
              </el-tooltip>
              <el-tooltip content="删除" placement="top">
                <el-button link type="danger" icon="Delete" @click="removeTheme(theme)" v-hasPermi="['rec:recIntrospect:remove']" />
              </el-tooltip>
            </div>
          </div>
          <el-empty v-if="!themeLoading && !themeList.length" description="还没有自省主题" :image-size="60" />
        </div>
      </el-card>

      <!-- 右侧：记录视图 -->
      <el-card shadow="never" class="record-card">
        <template #header>
          <div class="record-header">
            <div class="record-header-left">
              <span class="panel-title">{{ currentTheme?.title || '请选择主题' }}</span>
              <span v-if="currentTheme" class="theme-status" :class="currentTheme.status === 'active' ? 'on' : 'off'">
                {{ currentTheme.status === 'active' ? '生效中' : '未生效' }}
              </span>
            </div>
            <div class="record-header-right">
              <el-radio-group v-model="view" size="small">
                <el-radio-button value="timeline">时间轴</el-radio-button>
                <el-radio-button value="calendar">日历</el-radio-button>
              </el-radio-group>
              <el-button-group class="month-nav">
                <el-button size="small" icon="ArrowLeft" @click="shiftMonth(-1)" />
                <el-button size="small" class="month-label" @click="goToday">{{ monthLabel }}</el-button>
                <el-button size="small" icon="ArrowRight" @click="shiftMonth(1)" />
              </el-button-group>
            </div>
          </div>
        </template>

        <template v-if="currentTheme">
          <!-- 时间轴：按日期倒序，每一天是一组记录 -->
          <div v-if="view === 'timeline'" v-loading="itemLoading" class="timeline-wrap">
            <div class="quick-add">
              <el-input
                v-model="quickText"
                :placeholder="`记录今天（${todayLabel}）的情况，回车保存`"
                maxlength="1024"
                @keyup.enter="addItem(todayStr(), quickText, 'quick')"
              >
                <template #append>
                  <el-button icon="Plus" :loading="quickSaving" @click="addItem(todayStr(), quickText, 'quick')">记录</el-button>
                </template>
              </el-input>
            </div>
            <el-empty v-if="!itemLoading && !dayGroups.length" :description="`${monthLabel} 暂无记录`" />
            <el-timeline v-else>
              <el-timeline-item
                v-for="day in dayGroups"
                :key="day.date"
                :timestamp="day.label"
                :type="isToday(day.date) ? 'primary' : undefined"
                size="large"
                hollow
              >
                <div class="day-card">
                  <div v-for="(item, index) in day.list" :key="item.id" class="record-row">
                    <span class="record-index">{{ index + 1 }}</span>
                    <el-input
                      v-if="editingId === item.id"
                      v-model="editingText"
                      type="textarea"
                      :autosize="{ minRows: 1, maxRows: 6 }"
                      maxlength="1024"
                      size="small"
                      @keyup.enter.exact="saveEditing(item)"
                      @keyup.esc="editingId = null"
                    />
                    <span v-else class="record-text">{{ item.content }}</span>
                    <div class="record-actions">
                      <template v-if="editingId === item.id">
                        <el-button link type="primary" size="small" @click="saveEditing(item)">保存</el-button>
                        <el-button link size="small" @click="editingId = null">取消</el-button>
                      </template>
                      <template v-else>
                        <el-button link type="primary" icon="Edit" size="small" @click="startEditing(item)" v-hasPermi="['rec:recIntrospect:edit']" />
                        <el-button
                          link
                          type="danger"
                          icon="Delete"
                          size="small"
                          @click="removeItem(item)"
                          v-hasPermi="['rec:recIntrospect:remove']"
                        />
                      </template>
                    </div>
                  </div>
                  <div class="day-add">
                    <el-input
                      v-model="day.draft"
                      placeholder="补记一条，回车保存"
                      size="small"
                      maxlength="1024"
                      @keyup.enter="addItem(day.date, day.draft, 'day', day)"
                    >
                      <template #prefix
                        ><el-icon><Plus /></el-icon
                      ></template>
                    </el-input>
                  </div>
                </div>
              </el-timeline-item>
            </el-timeline>
          </div>

          <!-- 日历：格子里显示当天记录数，点选某天在下方查看与补录 -->
          <div v-else class="calendar-wrap">
            <el-calendar v-model="calendarDate" class="record-calendar">
              <template #date-cell="{ data }">
                <div
                  class="cell"
                  :class="{ selected: data.isSelected, 'in-month': data.type === 'current-month', today: isToday(data.day) }"
                  @click="onPickDay(data)"
                >
                  <span class="cell-day">{{ Number(data.day.slice(8)) }}</span>
                  <span v-if="countOfDay(data.day)" class="cell-count" :class="countLevel(countOfDay(data.day))">{{ countOfDay(data.day) }}</span>
                </div>
              </template>
            </el-calendar>
            <div class="day-detail">
              <div class="day-detail-head">
                <span class="day-detail-title">{{ selectedDayLabel }}</span>
                <span class="day-detail-meta">{{ countOfDay(selectedDay) }} 条记录</span>
              </div>
              <div v-for="(item, index) in listOfDay(selectedDay)" :key="item.id" class="record-row">
                <span class="record-index">{{ index + 1 }}</span>
                <el-input
                  v-if="editingId === item.id"
                  v-model="editingText"
                  type="textarea"
                  :autosize="{ minRows: 1, maxRows: 6 }"
                  size="small"
                  maxlength="1024"
                  @keyup.enter.exact="saveEditing(item)"
                  @keyup.esc="editingId = null"
                />
                <span v-else class="record-text">{{ item.content }}</span>
                <div class="record-actions">
                  <template v-if="editingId === item.id">
                    <el-button link type="primary" size="small" @click="saveEditing(item)">保存</el-button>
                    <el-button link size="small" @click="editingId = null">取消</el-button>
                  </template>
                  <template v-else>
                    <el-button link type="primary" icon="Edit" size="small" @click="startEditing(item)" v-hasPermi="['rec:recIntrospect:edit']" />
                    <el-button link type="danger" icon="Delete" size="small" @click="removeItem(item)" v-hasPermi="['rec:recIntrospect:remove']" />
                  </template>
                </div>
              </div>
              <div class="day-add">
                <el-input
                  v-model="calendarDraft"
                  placeholder="记录这一天的情况，回车保存"
                  size="small"
                  maxlength="1024"
                  @keyup.enter="addItem(selectedDay, calendarDraft, 'calendar')"
                >
                  <template #prefix
                    ><el-icon><Plus /></el-icon
                  ></template>
                </el-input>
              </div>
            </div>
          </div>
        </template>
        <el-empty v-else description="在左侧选择或新增一个自省主题" />
      </el-card>
    </div>

    <!-- 主题编辑 -->
    <el-dialog :title="themeDialog.id ? '修改自省主题' : '新增自省主题'" v-model="themeDialog.visible" width="460px" append-to-body>
      <el-form ref="themeFormRef" :model="themeForm" :rules="themeRules" label-width="80px">
        <el-form-item label="标题" prop="title">
          <el-input ref="themeTitleRef" v-model="themeForm.title" placeholder="例如：情绪控制" maxlength="255" @keyup.enter="submitTheme" />
        </el-form-item>
        <el-form-item label="排序" prop="sortOrder">
          <el-input-number v-model="themeForm.sortOrder" :min="0" controls-position="right" style="width: 160px" />
          <span class="form-tip">数值小的排在前面</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="themeDialog.visible = false">取 消</el-button>
        <el-button type="primary" :loading="themeDialog.saving" @click="submitTheme">确 定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup name="RecIntrospect" lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { ElInput } from 'element-plus';
import {
  addRecIntrospect,
  addRecIntrospectItem,
  delRecIntrospect,
  delRecIntrospectItem,
  listRecIntrospect,
  listRecIntrospectItem,
  updateRecIntrospect,
  updateRecIntrospectItem,
  updateRecIntrospectStatus
} from '@/api/rec/recIntrospect';
import { RecIntrospectForm, RecIntrospectItemVO, RecIntrospectVO } from '@/api/rec/recIntrospect/types';
import { formatDay } from '@/views/rec/utils/treeNode';

/**
 * 自省页：左侧主题，右侧记录。
 * 记录按月一次拉取，时间轴与日历两种视图共用同一份数据；同一时间只允许一个主题生效（后端保证）。
 */
const { proxy } = getCurrentInstance() as ComponentInternalInstance;

const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

const themeLoading = ref(false);
const themeList = ref<RecIntrospectVO[]>([]);
const currentThemeId = ref<string | number | null>(null);
const currentTheme = computed(() => themeList.value.find((item) => String(item.id) === String(currentThemeId.value)));

const view = ref<'timeline' | 'calendar'>('timeline');
const itemLoading = ref(false);
/** 当前月的全部记录（未分组） */
const monthItems = ref<RecIntrospectItemVO[]>([]);
/** 日历当前月份（YYYY-MM），时间轴与日历共用 */
const month = ref(todayStr().slice(0, 7));
const calendarDate = ref(new Date());

const editingId = ref<string | number | null>(null);
const editingText = ref('');
const quickText = ref('');
const quickSaving = ref(false);
const calendarDraft = ref('');

const themeFormRef = ref<ElFormInstance>();
const themeTitleRef = ref<InstanceType<typeof ElInput> | null>(null);
const themeDialog = reactive({ visible: false, saving: false, id: undefined as string | number | undefined });
const themeForm = ref<RecIntrospectForm>({ title: '', sortOrder: 0, status: 'inactive' });
const themeRules = { title: [{ required: true, message: '标题不能为空', trigger: 'blur' }] };

// ---------- 日期工具 ----------
function todayStr() {
  return formatDay(new Date());
}
const pad = (n: number) => String(n).padStart(2, '0');
const monthLabel = computed(() => {
  const [y, m] = month.value.split('-');
  return `${y}年${Number(m)}月`;
});
const todayLabel = computed(() => {
  const d = new Date();
  return `${d.getMonth() + 1}月${d.getDate()}日 周${WEEK_LABELS[d.getDay()]}`;
});
const isToday = (date: string) => date === todayStr();
const weekdayOf = (date: string) => WEEK_LABELS[new Date(date.replace(/-/g, '/')).getDay()] ?? '';
const monthBounds = (ym: string) => {
  const [year, m] = ym.split('-').map(Number);
  const next = m === 12 ? `${year + 1}-01` : `${year}-${pad(m + 1)}`;
  return { occurDateBegin: `${ym}-01`, occurDateEnd: `${next}-01` };
};
const shiftMonth = (delta: number) => {
  const [y, m] = month.value.split('-').map(Number);
  const date = new Date(y, m - 1 + delta, 1);
  month.value = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  calendarDate.value = date;
};
const goToday = () => {
  month.value = todayStr().slice(0, 7);
  calendarDate.value = new Date();
  selectedDay.value = todayStr();
};

// ---------- 主题 ----------
const loadThemes = async () => {
  themeLoading.value = true;
  try {
    const res = await listRecIntrospect({ pageNum: 1, pageSize: 100 });
    themeList.value = res.rows || [];
    // 默认选中生效中的主题，其次第一个
    if (!themeList.value.some((item) => String(item.id) === String(currentThemeId.value))) {
      currentThemeId.value = (themeList.value.find((item) => item.status === 'active') || themeList.value[0])?.id ?? null;
    }
    // 左侧要显示每个主题的本月条数，主题很少，直接逐个取 total
    const bounds = monthBounds(month.value);
    const counts = await Promise.all(
      themeList.value.map(async (theme) => {
        const r = await listRecIntrospectItem({ pageNum: 1, pageSize: 1, introspectId: theme.id, ...bounds });
        return [String(theme.id), Number((r as unknown as { total?: number }).total ?? 0)] as const;
      })
    );
    themeCounts.value = Object.fromEntries(counts);
  } finally {
    themeLoading.value = false;
  }
};

const selectTheme = (theme: RecIntrospectVO) => {
  if (String(theme.id) === String(currentThemeId.value)) return;
  currentThemeId.value = theme.id;
  editingId.value = null;
};

const monthCountOf = (themeId: string | number) => themeCounts.value[String(themeId)] ?? 0;

const openAddTheme = () => {
  themeDialog.id = undefined;
  themeForm.value = { title: '', sortOrder: 0, status: 'inactive' };
  themeDialog.visible = true;
  nextTick(() => themeTitleRef.value?.input?.focus());
};

const openEditTheme = (theme: RecIntrospectVO) => {
  themeDialog.id = theme.id;
  themeForm.value = { id: theme.id, title: theme.title, sortOrder: theme.sortOrder ?? 0, status: theme.status };
  themeDialog.visible = true;
  nextTick(() => themeTitleRef.value?.input?.focus());
};

const submitTheme = () => {
  themeFormRef.value?.validate(async (valid: boolean) => {
    if (!valid) return;
    themeDialog.saving = true;
    try {
      if (themeDialog.id) {
        await updateRecIntrospect({ ...themeForm.value, id: themeDialog.id });
      } else {
        await addRecIntrospect(themeForm.value);
      }
      proxy?.$modal.msgSuccess('操作成功');
      themeDialog.visible = false;
      await loadThemes();
    } finally {
      themeDialog.saving = false;
    }
  });
};

const activateTheme = async (theme: RecIntrospectVO) => {
  await proxy?.$modal.confirm(`生效「${theme.title}」后，其它主题将失效，是否继续？`);
  await updateRecIntrospectStatus(theme.id, 'active');
  proxy?.$modal.msgSuccess('已生效');
  await loadThemes();
};

const removeTheme = async (theme: RecIntrospectVO) => {
  await proxy?.$modal.confirm(`是否删除自省主题「${theme.title}」？该主题下的全部记录也会一并删除。`);
  await delRecIntrospect(theme.id);
  proxy?.$modal.msgSuccess('删除成功');
  await loadThemes();
};

// ---------- 记录 ----------
/** 各主题当前月的记录数，左侧列表展示用；只有看过的主题才有数值 */
const themeCounts = ref<Record<string, number>>({});

const loadItems = async () => {
  if (!currentThemeId.value) {
    monthItems.value = [];
    return;
  }
  itemLoading.value = true;
  try {
    const res = await listRecIntrospectItem({
      pageNum: 1,
      pageSize: 1000,
      introspectId: currentThemeId.value,
      ...monthBounds(month.value)
    });
    monthItems.value = res.rows || [];
    themeCounts.value = { ...themeCounts.value, [String(currentThemeId.value)]: monthItems.value.length };
  } finally {
    itemLoading.value = false;
  }
};

interface DayGroup {
  date: string;
  label: string;
  list: RecIntrospectItemVO[];
  draft: string;
}

const dayGroups = computed<DayGroup[]>(() => {
  const map = new Map<string, RecIntrospectItemVO[]>();
  monthItems.value.forEach((item) => {
    const date = formatDay(item.occurDate);
    if (!map.has(date)) map.set(date, []);
    map.get(date)!.push(item);
  });
  return Array.from(map.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, list]) => ({ date, list, draft: '', label: `${date.slice(5).replace('-', '月')}日 周${weekdayOf(date)} · ${list.length} 条` }));
});

const countMap = computed<Record<string, number>>(() => {
  const map: Record<string, number> = {};
  monthItems.value.forEach((item) => {
    const date = formatDay(item.occurDate);
    map[date] = (map[date] || 0) + 1;
  });
  return map;
});
const countOfDay = (date: string) => countMap.value[formatDay(date)] ?? 0;
/** 按条数分三档深浅，颜色越深记录越多 */
const countLevel = (count: number) => (count >= 3 ? 'lv3' : count === 2 ? 'lv2' : 'lv1');
const listOfDay = (date: string) => monthItems.value.filter((item) => formatDay(item.occurDate) === formatDay(date));

const selectedDay = ref(todayStr());
const selectedDayLabel = computed(() => {
  const d = selectedDay.value;
  return `${d.slice(0, 4)}年${Number(d.slice(5, 7))}月${Number(d.slice(8))}日 周${weekdayOf(d)}${isToday(d) ? ' · 今天' : ''}`;
});

const onPickDay = (data: { day: string; type: string }) => {
  selectedDay.value = data.day;
  // 点到相邻月份的日期时，整体切到那个月
  const ym = data.day.slice(0, 7);
  if (ym !== month.value) {
    month.value = ym;
  }
};

const addItem = async (date: string, text: string, source: 'quick' | 'day' | 'calendar', group?: DayGroup) => {
  const content = text.trim();
  if (!content) {
    proxy?.$modal.msgWarning('请先填写内容');
    return;
  }
  if (!currentThemeId.value) return;
  const loading = source === 'quick' ? quickSaving : null;
  if (loading) loading.value = true;
  try {
    await addRecIntrospectItem({ introspectId: currentThemeId.value, occurDate: date, content, sortOrder: 0 });
    proxy?.$modal.msgSuccess('已记录');
    if (source === 'quick') quickText.value = '';
    if (source === 'day' && group) group.draft = '';
    if (source === 'calendar') calendarDraft.value = '';
    // 补记的日期不在当前月时，切到那个月再刷新
    if (date.slice(0, 7) !== month.value) month.value = date.slice(0, 7);
    await loadItems();
  } finally {
    if (loading) loading.value = false;
  }
};

const startEditing = (item: RecIntrospectItemVO) => {
  editingId.value = item.id;
  editingText.value = item.content;
};

const saveEditing = async (item: RecIntrospectItemVO) => {
  const content = editingText.value.trim();
  if (!content) {
    proxy?.$modal.msgWarning('内容不能为空');
    return;
  }
  await updateRecIntrospectItem({ ...item, content });
  editingId.value = null;
  proxy?.$modal.msgSuccess('已保存');
  await loadItems();
};

const removeItem = async (item: RecIntrospectItemVO) => {
  await proxy?.$modal.confirm('是否删除该条记录？');
  await delRecIntrospectItem(item.id);
  if (String(editingId.value) === String(item.id)) editingId.value = null;
  proxy?.$modal.msgSuccess('删除成功');
  await loadItems();
};

// 月份或主题变化时重新拉记录
watch([month, currentThemeId], () => {
  editingId.value = null;
  loadItems();
});

// 日历自带的前后月切换按钮改的是 calendarDate，这里同步到 month
watch(calendarDate, (date) => {
  const ym = `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
  if (ym !== month.value) month.value = ym;
});

onMounted(async () => {
  await loadThemes();
  await loadItems();
});
</script>

<style lang="scss" scoped>
.introspect-page {
  .layout {
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 12px;
    align-items: start;
  }
  :deep(.el-card__header) {
    padding: 10px 16px;
  }
  :deep(.el-card__body) {
    padding: 12px 16px 16px;
  }
  .panel-title {
    font-size: 15px;
    font-weight: 600;
    color: #303133;
  }
  .form-tip {
    margin-left: 12px;
    font-size: 12px;
    color: #909399;
  }
}

.theme-card {
  position: sticky;
  top: 12px;
  .theme-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .theme-list {
    max-height: calc(100vh - 200px);
    overflow: auto;
  }
  .theme-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 8px;
    cursor: pointer;
    transition: background-color 0.15s;
    &:hover {
      background: #f5f7fa;
    }
    &.active {
      background: #ecf5ff;
    }
  }
  .theme-dot {
    flex: 0 0 8px;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #c0c4cc;
  }
  .theme-item.enabled .theme-dot {
    background: #67c23a;
    box-shadow: 0 0 0 3px rgba(103, 194, 58, 0.2);
  }
  .theme-main {
    flex: 1;
    min-width: 0;
  }
  .theme-title {
    font-size: 14px;
    font-weight: 500;
    color: #303133;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .theme-meta {
    font-size: 12px;
    color: #909399;
  }
  .theme-actions {
    display: none;
    gap: 0;
  }
  .theme-item:hover .theme-actions,
  .theme-item.active .theme-actions {
    display: flex;
  }
}

.record-card {
  min-height: calc(100vh - 130px);
  .record-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .record-header-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  /* 生效状态用带圆点的胶囊，比浅色标签更醒目 */
  .theme-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 1px 10px;
    border-radius: 12px;
    font-size: 12px;
    line-height: 20px;
    &::before {
      content: '';
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }
    &.on {
      background: #f0f9eb;
      color: #67c23a;
    }
    &.off {
      background: #f4f4f5;
      color: #909399;
    }
  }
  .record-header-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .month-label {
    min-width: 96px;
  }
}

.timeline-wrap {
  max-height: calc(100vh - 240px);
  overflow: auto;
  padding: 4px 4px 4px 8px;
}
.quick-add {
  margin-bottom: 20px;
}
.day-card {
  padding: 4px 0 4px 4px;
}
.day-add {
  margin-top: 6px;
}

.record-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px dashed #ebeef5;
  &:last-of-type {
    border-bottom: none;
  }
}
.record-index {
  flex: 0 0 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  background: #409eff;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}
.record-text {
  flex: 1;
  color: #606266;
  font-size: 14px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-word;
}
.record-row :deep(.el-textarea) {
  flex: 1;
}
.record-actions {
  display: flex;
  align-items: center;
  opacity: 0.35;
  transition: opacity 0.15s;
  .record-row:hover & {
    opacity: 1;
  }
}

.calendar-wrap {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(300px, 1fr);
  gap: 16px;
  align-items: start;
}
.record-calendar {
  :deep(.el-calendar__header) {
    display: none;
  }
  :deep(.el-calendar__body) {
    padding: 8px;
  }
  :deep(.el-calendar-table .el-calendar-day) {
    height: 56px;
    padding: 4px;
  }
  :deep(.el-calendar-table thead th) {
    padding: 6px 0;
  }
  .cell {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    height: 100%;
    border-radius: 8px;
    cursor: pointer;
    color: #c0c4cc;
    transition: background-color 0.15s;
    &:hover {
      background: #f5f7fa;
    }
    &.in-month {
      color: #606266;
    }
    &.today .cell-day {
      color: #409eff;
      font-weight: 700;
    }
    &.selected {
      background: #ecf5ff;
      box-shadow: inset 0 0 0 1px #b3d8ff;
    }
  }
  .cell-day {
    font-size: 14px;
    line-height: 1;
  }
  .cell-count {
    min-width: 20px;
    padding: 0 6px;
    border-radius: 10px;
    font-size: 12px;
    line-height: 18px;
    text-align: center;
    color: #fff;
    &.lv1 {
      background: #a0cfff;
    }
    &.lv2 {
      background: #79bbff;
    }
    &.lv3 {
      background: #409eff;
    }
  }
}
.day-detail {
  min-height: 240px;
  padding: 12px 14px;
  border: 1px solid #ebeef5;
  border-radius: 10px;
  background: #fafafa;
}
.day-detail-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 8px;
}
.day-detail-title {
  font-size: 15px;
  font-weight: 600;
  color: #303133;
}
.day-detail-meta {
  font-size: 12px;
  color: #909399;
}

@media (max-width: 1100px) {
  .introspect-page .layout {
    grid-template-columns: 1fr;
  }
  .theme-card {
    position: static;
  }
  .calendar-wrap {
    grid-template-columns: 1fr;
  }
}
</style>
