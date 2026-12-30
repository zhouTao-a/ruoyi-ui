<template>
  <div class="p-2 daily-page">
    <div class="timeline-col">
      <!-- 发布 / 编辑区 -->
      <el-card shadow="never" class="composer-card" :class="{ editing }">
        <div v-if="editing" class="editing-tip">
          <el-icon><EditPen /></el-icon>
          正在编辑 {{ form.occurDate }} 的记录
        </div>
        <daily-composer
          ref="composerRef"
          v-model:content="form.content"
          v-model:occur-date="form.occurDate"
          v-model="form.files"
          :editing="editing"
          :saving="saving"
          @submit="submit"
          @cancel="resetForm"
        />
      </el-card>

      <div class="filter-bar">
        <el-date-picker
          v-model="month"
          type="month"
          value-format="YYYY-MM"
          placeholder="全部月份"
          clearable
          size="small"
          style="width: 130px"
          @change="reload"
        />
        <span class="filter-meta">{{ total ? `共 ${total} 条` : '' }}</span>
        <el-button icon="Refresh" circle size="small" title="刷新" @click="reload" />
      </div>

      <!-- 时间流 -->
      <div v-loading="loading" class="feed">
        <template v-for="group in groups" :key="group.date">
          <div class="day-head">
            <span class="day-dot"></span>
            <span class="day-title">{{ group.label }}</span>
            <span class="day-meta">{{ group.fullDate }}</span>
          </div>

          <div v-for="item in group.list" :key="item.id" class="daily-card">
            <div class="card-body">
              <p v-if="item.content" class="card-text">{{ item.content }}</p>
              <daily-attachments v-if="item.files?.length" :files="item.files" />
            </div>
            <div class="card-foot">
              <span class="card-time">{{ formatTime(item.createTime) }}</span>
              <div class="card-actions">
                <el-button link type="primary" icon="Edit" size="small" @click="startEdit(item)" v-hasPermi="['rec:recDaily:edit']">编辑</el-button>
                <el-button link type="danger" icon="Delete" size="small" @click="remove(item)" v-hasPermi="['rec:recDaily:remove']">删除</el-button>
              </div>
            </div>
          </div>
        </template>

        <el-empty v-if="!loading && !list.length" description="还没有记录，写下今天的第一条吧" />
        <div v-else-if="hasMore" class="load-more">
          <el-button :loading="loading" @click="loadMore">加载更多</el-button>
        </div>
        <div v-else-if="list.length" class="load-end">已经到底了</div>
      </div>
    </div>
  </div>
</template>

<script setup name="RecDaily" lang="ts">
import { computed, getCurrentInstance, onMounted, ref } from 'vue';
import { addRecDaily, delRecDaily, listRecDaily, updateRecDaily } from '@/api/rec/recDaily';
import { RecDailyFileVO, RecDailyVO } from '@/api/rec/recDaily/types';
import DailyComposer from '@/views/rec/components/DailyComposer.vue';
import DailyAttachments from '@/views/rec/components/DailyAttachments.vue';
import { formatDay } from '@/views/rec/utils/treeNode';

/**
 * 日常记录：顶部发布区 + 按日期分组的时间流。
 * 编辑时把卡片内容回填到顶部发布区，避免再开弹窗。
 */
const { proxy } = getCurrentInstance() as ComponentInternalInstance;

const PAGE_SIZE = 20;
const WEEK_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

const list = ref<RecDailyVO[]>([]);
const total = ref(0);
const pageNum = ref(1);
const loading = ref(false);
const saving = ref(false);
const month = ref('');
const composerRef = ref();

const editing = ref(false);
const form = ref<{ id?: string | number; content: string; occurDate: string; files: RecDailyFileVO[] }>({
  content: '',
  occurDate: todayStr(),
  files: []
});

const hasMore = computed(() => list.value.length < total.value);

function todayStr() {
  return formatDay(new Date());
}

const weekdayOf = (date: string) => WEEK_LABELS[new Date(date.replace(/-/g, '/')).getDay()] ?? '';

/** 日期标题：今天 / 昨天 / 具体日期 */
const dayLabel = (date: string) => {
  const today = todayStr();
  const yesterday = formatDay(new Date(Date.now() - 86400000));
  if (date === today) return '今天';
  if (date === yesterday) return '昨天';
  const d = new Date(date.replace(/-/g, '/'));
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${sameYear ? '' : d.getFullYear() + '年'}${d.getMonth() + 1}月${d.getDate()}日`;
};

interface DayGroup {
  date: string;
  label: string;
  fullDate: string;
  list: RecDailyVO[];
}

const groups = computed<DayGroup[]>(() => {
  const map = new Map<string, RecDailyVO[]>();
  list.value.forEach((item) => {
    const date = formatDay(item.occurDate) || '';
    if (!map.has(date)) map.set(date, []);
    map.get(date)!.push(item);
  });
  return Array.from(map.entries()).map(([date, items]) => ({ date, list: items, label: dayLabel(date), fullDate: `周${weekdayOf(date)}` }));
});

const formatTime = (value?: string) => {
  const d = value ? new Date(String(value).replace(/-/g, '/')) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const monthBounds = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return { beginOccurDate: `${ym}-01`, endOccurDate: `${next}-01` };
};

const query = () =>
  month.value ? { pageNum: pageNum.value, pageSize: PAGE_SIZE, ...monthBounds(month.value) } : { pageNum: pageNum.value, pageSize: PAGE_SIZE };

const loadMore = async () => {
  loading.value = true;
  try {
    const res = await listRecDaily(query());
    const rows = res.rows || [];
    // 首页直接覆盖，后续页追加
    list.value = pageNum.value === 1 ? rows : [...list.value, ...rows];
    total.value = Number(res.total ?? list.value.length);
  } finally {
    loading.value = false;
  }
};

const reload = () => {
  pageNum.value = 1;
  list.value = [];
  loadMore();
};

const resetForm = () => {
  editing.value = false;
  form.value = { content: '', occurDate: todayStr(), files: [] };
};

const startEdit = (item: RecDailyVO) => {
  editing.value = true;
  form.value = {
    id: item.id,
    content: item.content || '',
    occurDate: formatDay(item.occurDate) || todayStr(),
    files: (item.files || []).map((f) => ({ ...f }))
  };
  window.scrollTo({ top: 0, behavior: 'smooth' });
  composerRef.value?.focus();
};

const submit = async () => {
  const content = form.value.content.trim();
  if (!content && !form.value.files.length) {
    proxy?.$modal.msgWarning('请输入内容或添加附件');
    return;
  }
  saving.value = true;
  try {
    // 只提交后端需要的关联字段
    const files = form.value.files.map((f, index) => ({ ossId: f.ossId, fileType: f.fileType, fileName: f.fileName, sortOrder: index }));
    const payload = { content, occurDate: form.value.occurDate, files };
    if (editing.value && form.value.id) {
      await updateRecDaily({ ...payload, id: form.value.id });
    } else {
      await addRecDaily(payload);
    }
    proxy?.$modal.msgSuccess(editing.value ? '已保存' : '已发布');
    resetForm();
    reload();
  } finally {
    saving.value = false;
  }
};

const remove = async (item: RecDailyVO) => {
  await proxy?.$modal.confirm('删除这条记录？附件文件会保留在对象存储中，但记录本身不可恢复。');
  await delRecDaily(item.id);
  proxy?.$modal.msgSuccess('删除成功');
  // 正在编辑的就是被删的这条，退出发; 否则只刷新
  if (editing.value && String(form.value.id) === String(item.id)) resetForm();
  reload();
};

onMounted(reload);
</script>

<style scoped lang="scss">
.daily-page {
  max-width: 760px;
  margin: 0 auto;
}
.composer-card {
  border-radius: 12px;
  :deep(.el-card__body) {
    padding: 0;
  }
  &.editing {
    :deep(.el-card__body) {
      padding-top: 0;
    }
  }
}
.editing-tip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px 0;
  font-size: 12px;
  color: #409eff;
}
.filter-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 4px 4px;
}
.filter-meta {
  font-size: 12px;
  color: #909399;
}
.filter-bar .el-button {
  margin-left: auto;
}
.feed {
  min-height: 300px;
}
.day-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 18px 4px 8px;
}
.day-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #409eff;
}
.day-title {
  font-size: 15px;
  font-weight: 600;
  color: #303133;
}
.day-meta {
  font-size: 12px;
  color: #909399;
}
.daily-card {
  margin-bottom: 12px;
  padding: 14px 16px 8px;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
  transition: box-shadow 0.2s;
  &:hover {
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
    .card-actions {
      opacity: 1;
    }
  }
}
.card-text {
  margin: 0 0 8px;
  color: #303133;
  font-size: 15px;
  line-height: 1.8;
  white-space: pre-wrap;
  word-break: break-word;
}
.card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px solid #f5f7fa;
}
.card-time {
  font-size: 12px;
  color: #c0c4cc;
}
.card-actions {
  display: flex;
  opacity: 0;
  transition: opacity 0.15s;
}
.load-more {
  padding: 16px 0;
  text-align: center;
}
.load-end {
  padding: 20px 0;
  text-align: center;
  font-size: 12px;
  color: #c0c4cc;
}
</style>
