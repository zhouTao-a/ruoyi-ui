<template>
  <el-drawer
    :model-value="modelValue"
    :title="drawerTitle"
    size="440px"
    append-to-body
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-width="80px" label-position="top">
      <el-form-item label="父级" prop="parentId">
        <el-tree-select
          v-model="form.parentId"
          :data="parentOptions"
          :props="{ value: 'id', label: 'title', children: 'children' }"
          value-key="id"
          node-key="id"
          check-strictly
          filterable
          default-expand-all
          :placeholder="`不选则为一级${noun}`"
          style="width: 100%"
        />
      </el-form-item>
      <el-form-item label="标题" prop="title">
        <el-input ref="titleInputRef" v-model="form.title" :placeholder="`请输入${noun}标题`" maxlength="256" show-word-limit @keyup.enter="submit" />
      </el-form-item>
      <el-form-item label="内容" prop="content">
        <el-input v-model="form.content" type="textarea" :autosize="{ minRows: 4, maxRows: 10 }" :placeholder="`补充说明（选填）`" maxlength="2048" />
      </el-form-item>
      <el-form-item v-if="mode === 'study'" label="学习分类" prop="category">
        <el-select v-model="form.category" placeholder="请选择分类（选填）" clearable style="width: 100%">
          <el-option v-for="item in categoryOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态" prop="status">
        <el-radio-group v-model="form.status">
          <el-radio-button v-for="item in statusOptions" :key="item.value" :value="item.value">{{ item.label }}</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="进度" prop="progress">
        <!-- 非叶子节点的进度由子项平均而来，只能看不能改 -->
        <div v-if="autoProgress" class="progress-auto">
          <el-progress :percentage="Number(form.progress ?? 0)" :stroke-width="10" />
          <span class="form-tip">由 {{ props.node?.children?.length ?? 0 }} 个子项平均而来，改子项的进度即可</span>
        </div>
        <div v-else class="progress-row">
          <el-slider v-model="form.progress" :min="0" :max="100" :step="5" style="flex: 1" />
          <el-input-number v-model="form.progress" :min="0" :max="100" :step="5" controls-position="right" style="width: 110px" />
        </div>
      </el-form-item>
      <el-form-item label="截止日期" prop="deadLine">
        <el-date-picker
          v-model="form.deadLine"
          type="date"
          value-format="YYYY-MM-DD"
          placeholder="选填，不填表示无截止"
          clearable
          style="width: 100%"
        />
      </el-form-item>
      <el-form-item label="排序" prop="sortOrder">
        <el-input-number v-model="form.sortOrder" :min="0" :max="999" controls-position="right" style="width: 160px" />
        <span class="form-tip">同级内数值小的排在前面</span>
      </el-form-item>
    </el-form>
    <template #footer>
      <div class="drawer-footer">
        <el-button v-if="node && canRemove" type="danger" plain :disabled="!canRemove" @click="remove">删除</el-button>
        <el-button @click="emit('update:modelValue', false)">取 消</el-button>
        <el-button v-if="canEdit" type="primary" :loading="saving" @click="submit">保 存</el-button>
      </div>
    </template>
  </el-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { ElInput } from 'element-plus';
import { TreeNodeVO, TreeMode } from '@/views/rec/utils/treeNode';

/**
 * 目标 / 学习共用的右侧编辑抽屉。
 * 只负责表单与校验，保存和删除由父组件调用接口完成；仅标题必填。
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    mode: TreeMode;
    /** 编辑中的节点；为空表示新增 */
    node?: TreeNodeVO | null;
    /** 新增时的父级，0 表示一级 */
    parentId?: string | number;
    /** 完整树，用来生成父级下拉 */
    tree: TreeNodeVO[];
    statusOptions: Array<{ value: string; label: string }>;
    categoryOptions: Array<{ value: string; label: string }>;
    canEdit?: boolean;
    canRemove?: boolean;
    saving?: boolean;
  }>(),
  { node: null, parentId: 0, canEdit: true, canRemove: true, saving: false }
);

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  submit: [form: TreeNodeVO];
  remove: [node: TreeNodeVO];
}>();

const noun = computed(() => (props.mode === 'study' ? '学习' : '目标'));
/** 编辑中的节点已有子项 → 进度为自动汇总，不允许手填 */
const autoProgress = computed(() => !!props.node && !!props.node.children?.length);

const drawerTitle = computed(() => {
  if (props.node) return `编辑${noun.value}`;
  return Number(props.parentId) === 0 ? `添加一级${noun.value}` : `添加子${noun.value}`;
});

const formRef = ref<ElFormInstance>();
const titleInputRef = ref<InstanceType<typeof ElInput> | null>(null);

const form = ref<TreeNodeVO>({});
const rules = {
  title: [
    { required: true, message: '标题不能为空', trigger: 'blur' },
    { max: 256, message: '标题长度不能超过256个字符', trigger: 'blur' }
  ]
};

/** 编辑时不能把自己挂到自己或自己的后代下，直接从下拉里剔除这一支 */
const parentOptions = computed<TreeNodeVO[]>(() => {
  const exclude = (list: TreeNodeVO[]): TreeNodeVO[] =>
    list
      .filter((item) => !(props.node && String(item.id) === String(props.node.id)))
      .map((item) => ({ ...item, children: item.children?.length ? exclude(item.children) : [] }));
  return [{ id: 0, title: `无（一级${noun.value}）`, children: exclude(props.tree) }];
});

const resetForm = () => {
  formRef.value?.clearValidate();
  if (props.node) {
    form.value = { ...props.node, children: undefined };
    return;
  }
  form.value = {
    parentId: Number(props.parentId) === 0 ? 0 : props.parentId,
    status: 'pending',
    progress: 0,
    sortOrder: 0
  };
};

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return;
    resetForm();
    nextTick(() => titleInputRef.value?.input?.focus());
  }
);

const submit = () => {
  formRef.value?.validate((valid: boolean) => {
    if (!valid) return;
    // 后端按父级重算层级与顶层 ID，这里不传 level/topId，避免前端陈旧值覆盖
    const payload: TreeNodeVO = { ...form.value };
    delete payload.level;
    delete payload.topId;
    payload.parentId = Number(payload.parentId) === 0 ? 0 : payload.parentId;
    emit('submit', payload);
  });
};

const remove = () => {
  if (props.node) emit('remove', props.node);
};
</script>

<style scoped>
.drawer-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
/* 删除按钮靠左，和保存/取消拉开距离，避免误点 */
.drawer-footer .el-button--danger {
  margin-right: auto;
}
.progress-auto {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.progress-row {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
}
.form-tip {
  margin-left: 12px;
  font-size: 12px;
  color: #909399;
}
:deep(.el-form-item__label) {
  font-weight: 500;
  color: #606266;
  padding-bottom: 4px;
}
</style>
