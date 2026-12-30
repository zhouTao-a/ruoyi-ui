<template>
  <div class="daily-composer">
    <el-input
      ref="inputRef"
      v-model="draft.content"
      type="textarea"
      :autosize="{ minRows: 2, maxRows: 8 }"
      :placeholder="placeholder"
      maxlength="2000"
      resize="none"
      @keydown.ctrl.enter="emit('submit')"
      @keydown.meta.enter="emit('submit')"
    />

    <!-- 已选附件：图片缩略图可删除，音视频显示文件名 -->
    <div v-if="draft.files.length" class="picked">
      <template v-for="(file, index) in draft.files" :key="file.ossId">
        <div v-if="file.fileType === 'image'" class="thumb">
          <el-image :src="file.url" fit="cover" class="thumb-img" />
          <el-icon class="thumb-remove" @click="removeFile(index)"><CircleCloseFilled /></el-icon>
        </div>
        <div v-else class="picked-media">
          <el-icon>
            <Microphone v-if="file.fileType === 'audio'" />
            <VideoCamera v-else />
          </el-icon>
          <span class="picked-name">{{ file.fileName }}</span>
          <el-icon class="thumb-remove" @click="removeFile(index)"><CircleCloseFilled /></el-icon>
        </div>
      </template>
      <div v-if="uploading" class="picked-media uploading">
        <el-icon class="is-loading"><Loading /></el-icon>
        <span class="picked-name">上传中…</span>
      </div>
    </div>

    <div class="composer-bar">
      <div class="composer-tools">
        <el-upload
          v-for="group in groups"
          :key="group.type"
          :action="uploadUrl"
          :headers="headers"
          :accept="group.accept"
          :show-file-list="false"
          :multiple="group.type === 'image'"
          :before-upload="(file: File) => beforeUpload(group, file)"
          :on-success="(res: any, file: UploadFile) => onSuccess(group, res, file)"
          :on-error="onError"
          :on-progress="onProgress"
          :disabled="countOf(group.type) >= group.limit"
        >
          <el-tooltip :content="group.tip" placement="top">
            <el-button :icon="group.icon" circle :type="group.type === 'image' ? 'primary' : 'default'" />
          </el-tooltip>
        </el-upload>
        <el-date-picker
          v-model="draft.occurDate"
          type="date"
          value-format="YYYY-MM-DD"
          :clearable="false"
          :disabled-date="isFuture"
          size="small"
          class="date-picker"
        />
        <span class="hint">Ctrl + Enter 发布</span>
      </div>
      <div class="composer-actions">
        <el-button v-if="editing" @click="emit('cancel')">取消编辑</el-button>
        <el-button type="primary" :loading="saving" :disabled="!canSubmit" @click="emit('submit')">{{ editing ? '保存' : '发布' }}</el-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, reactive, ref, watch } from 'vue';
import { Picture, Microphone, VideoCamera } from '@element-plus/icons-vue';
import type { UploadFile } from 'element-plus';
import { globalHeaders } from '@/utils/request';
import { RecDailyFileVO } from '@/api/rec/recDaily/types';

/**
 * 日常记录发布区：文字 + 图片 / 音频 / 视频附件。
 * 附件先上传到对象存储拿到 ossId，发布时只提交关联信息；类型与大小在前端先拦一道，后端再校验。
 */
interface Draft {
  content: string;
  occurDate: string;
  files: RecDailyFileVO[];
}

interface Group {
  type: 'image' | 'audio' | 'video';
  icon: any;
  accept: string;
  limit: number;
  maxMB: number;
  tip: string;
}

const props = withDefaults(
  defineProps<{
    modelValue?: RecDailyFileVO[];
    content?: string;
    occurDate?: string;
    editing?: boolean;
    saving?: boolean;
  }>(),
  { modelValue: () => [], content: '', editing: false, saving: false }
);

const emit = defineEmits<{
  'update:modelValue': [files: RecDailyFileVO[]];
  'update:content': [value: string];
  'update:occurDate': [value: string];
  submit: [];
  cancel: [];
}>();

const { proxy } = getCurrentInstance() as ComponentInternalInstance;
const uploadUrl = import.meta.env.VITE_APP_BASE_API + '/resource/oss/upload';
const headers = globalHeaders();

const groups: Group[] = [
  { type: 'image', icon: Picture, accept: 'image/*', limit: 9, maxMB: 20, tip: '图片（最多 9 张，单张 ≤ 20MB）' },
  { type: 'audio', icon: Microphone, accept: 'audio/*', limit: 1, maxMB: 50, tip: '音频（1 个，≤ 50MB）' },
  { type: 'video', icon: VideoCamera, accept: 'video/*', limit: 1, maxMB: 200, tip: '视频（1 个，≤ 200MB）' }
];

const inputRef = ref();
/** 正在 上传中的文件数，大于 0 时不允许发布，避免漏掉还没传完的附件 */
const uploading = ref(0);

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const draft = reactive<Draft>({ content: props.content, occurDate: props.occurDate || today(), files: [] });

// 父组件回填编辑内容时同步到本地
watch(
  () => [props.content, props.occurDate, props.modelValue],
  () => {
    draft.content = props.content;
    draft.occurDate = props.occurDate || today();
    draft.files = [...props.modelValue];
  },
  { immediate: true }
);

watch(
  () => draft.content,
  (v) => emit('update:content', v)
);
watch(
  () => draft.occurDate,
  (v) => emit('update:occurDate', v)
);

const placeholder = computed(() => (props.editing ? '修改这条记录…' : '今天发生了什么？'));

const countOf = (type: string) => draft.files.filter((f) => f.fileType === type).length;

const canSubmit = computed(() => {
  if (props.saving || uploading.value > 0) return false;
  return !!draft.content.trim() || draft.files.length > 0;
});

const beforeUpload = (group: Group, file: File) => {
  if (countOf(group.type) >= group.limit) {
    proxy?.$modal.msgWarning(group.type === 'image' ? '图片最多 9 张' : group.type === 'audio' ? '音频只能有 1 个' : '视频只能有 1 个');
    return false;
  }
  const sizeMB = file.size / 1024 / 1024;
  if (sizeMB > group.maxMB) {
    proxy?.$modal.msgError(`「${file.name}」超过 ${group.maxMB}MB 限制`);
    return false;
  }
  uploading.value++;
  return true;
};

const onSuccess = (group: Group, res: any, file: UploadFile) => {
  uploading.value = Math.max(0, uploading.value - 1);
  if (res.code !== 200) {
    proxy?.$modal.msgError(res.msg || '上传失败');
    return;
  }
  draft.files.push({
    ossId: res.data.ossId,
    url: res.data.url,
    fileName: res.data.fileName || file.name,
    fileType: group.type,
    sortOrder: draft.files.length
  });
  emit('update:modelValue', [...draft.files]);
};

const onProgress = () => {
  // 预留：需要逐个文件进度条时在这里更新
};

const onError = () => {
  uploading.value = Math.max(0, uploading.value - 1);
  proxy?.$modal.msgError('上传失败，请重试');
};

const removeFile = (index: number) => {
  draft.files.splice(index, 1);
  emit('update:modelValue', [...draft.files]);
};

/** 只允许记录今天及以前，避免误选未来日期 */
const isFuture = (date: Date) => date.getTime() > Date.now();

defineExpose({ focus: () => inputRef.value?.focus() });
</script>

<style scoped lang="scss">
.daily-composer {
  padding: 14px 16px 10px;
  border: 1px solid #ebeef5;
  border-radius: 12px;
  background: #fff;
  transition: box-shadow 0.2s;
  &:focus-within {
    border-color: #c6e2ff;
    box-shadow: 0 0 0 3px rgba(64, 158, 255, 0.08);
  }
  :deep(.el-textarea__inner) {
    box-shadow: none;
    padding: 4px 0;
    font-size: 15px;
    line-height: 1.7;
    background: transparent;
  }
}
.picked {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
}
.thumb {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 8px;
  overflow: hidden;
  background: #f5f7fa;
}
.thumb-img {
  width: 100%;
  height: 100%;
}
.thumb-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  font-size: 18px;
  color: #fff;
  background: rgba(0, 0, 0, 0.45);
  border-radius: 50%;
  cursor: pointer;
  &:hover {
    color: #f56c6c;
  }
}
.picked-media {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 320px;
  padding: 6px 28px 6px 12px;
  border-radius: 8px;
  background: #f5f7fa;
  font-size: 13px;
  color: #606266;
  &.uploading {
    color: #409eff;
  }
}
.picked-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.composer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
}
.composer-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}
.date-picker {
  width: 130px;
  margin-left: 6px;
}
.hint {
  margin-left: 8px;
  font-size: 12px;
  color: #c0c4cc;
}
</style>
