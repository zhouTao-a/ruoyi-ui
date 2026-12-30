/**
 * 目标 / 学习共用的树节点工具。
 * 两张表字段一致，只有「学习」多一个 category，因此页面层用同一个节点类型与同一套遍历、格式化逻辑。
 */

export interface TreeNodeVO {
  /** 新增时还没有 id，因此可选 */
  id?: string | number;
  level?: number;
  topId?: string | number;
  parentId?: string | number;
  title?: string;
  content?: string;
  category?: string;
  progress?: number;
  status?: string;
  deadLine?: string;
  sortOrder?: number;
  children?: TreeNodeVO[];
}

export type TreeMode = 'goal' | 'study';

/** 状态在 Element 标签中的语义色；逾期是展示层叠加出来的状态，不落库 */
const STATUS_TAG_TYPE: Record<string, { type: string; text: string }> = {
  pending: { type: 'info', text: '待处理' },
  in_progress: { type: 'primary', text: '进行中' },
  completed: { type: 'success', text: '已完成' },
  cancel: { type: 'danger', text: '已取消' },
  paused: { type: 'warning', text: '暂停中' }
};

export interface StatusMeta {
  /** 原始状态对应的标签文案，优先取字典 */
  text: string;
  type: string;
  /** 是否逾期：未完成且已过截止日期 */
  overdue: boolean;
}

const isSameId = (a?: string | number | null, b?: string | number | null) => a != null && b != null && String(a) === String(b);

const startOfToday = () => {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now;
};

/** 兼容 "2026-12-31" 与 ISO 时间串，避免 Safari 对 "2026-12-31" 解析失败 */
export const parseDate = (value?: string | number | Date) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value).replace(/-/g, '/'));
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDay = (value?: string | number | Date) => {
  const date = parseDate(value);
  if (!date) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

/**
 * 计算节点当前应展示的状态。
 * @param statusLabels 字典 task_status 的 [{value,label}]，用来显示后台维护的文案
 */
export const statusMeta = (node: TreeNodeVO, statusLabels: Array<{ value: string; label: string }> = []): StatusMeta => {
  const status = node.status || '';
  const dictLabel = statusLabels.find((item) => item.value === status)?.label;
  const fallback = STATUS_TAG_TYPE[status] || { type: 'info', text: status || '待处理' };
  const deadline = parseDate(node.deadLine);
  const overdue = !!deadline && isOpenStatus(status) && deadline < startOfToday();
  return { text: dictLabel || fallback.text, type: fallback.type, overdue };
};

/** 是否属于"还会逾期"的状态：只有待处理 / 进行中才可能逾期 */
const isOpenStatus = (status?: string) => !status || status === 'pending' || status === 'in_progress';

/** 截止日期的相对描述：剩 N 天 / 今天截止 / 逾期 N 天；已完成、已取消等不再计逾期 */
export const deadlineText = (node: TreeNodeVO) => {
  const deadline = parseDate(node.deadLine);
  if (!deadline) return '无截止';
  const day = formatDay(deadline);
  if (!isOpenStatus(node.status)) return `截止 ${day}`;
  const diff = Math.round((deadline.getTime() - startOfToday().getTime()) / 86400000);
  if (diff < 0) return `逾期 ${-diff} 天`;
  if (diff === 0) return '今天截止';
  return `剩 ${diff} 天`;
};

/** 把接口节点转成导图组件需要的形状 */
export const toGraphNode = (node: TreeNodeVO, statusLabels: Array<{ value: string; label: string }> = []) => {
  const meta = statusMeta(node, statusLabels);
  const deadline = parseDate(node.deadLine);
  const progress = Math.min(100, Math.max(0, Number(node.progress ?? 0)));
  return {
    id: node.id,
    title: node.title || '未命名',
    content: node.content || '',
    category: node.category || '',
    progress,
    statusText: meta.overdue ? `已逾期 · ${meta.text}` : meta.text,
    // 逾期的描边用红色，其余按原始状态取色，与导图里的 strokeOf 对齐
    statusClass: meta.overdue ? 'status-overdue' : `status-${node.status || 'pending'}`,
    hasDeadLine: !!deadline,
    formattedDate: deadline ? { year: deadline.getFullYear(), month: `${deadline.getMonth() + 1}月`, day: String(deadline.getDate()) } : undefined,
    deadlineText: deadlineText(node),
    childCount: node.children?.length || 0,
    children: (node.children || []).map((child) => toGraphNode(child, statusLabels))
  };
};

export const findNode = (nodes: TreeNodeVO[], id?: string | number | null): TreeNodeVO | undefined => {
  for (const node of nodes) {
    if (isSameId(node.id, id)) return node;
    const hit = node.children?.length ? findNode(node.children, id) : undefined;
    if (hit) return hit;
  }
  return undefined;
};

/** 从根到目标节点的路径，用于面包屑 */
export const findPath = (nodes: TreeNodeVO[], id?: string | number | null, trail: TreeNodeVO[] = []): TreeNodeVO[] => {
  for (const node of nodes) {
    const next = [...trail, node];
    if (isSameId(node.id, id)) return next;
    const hit = node.children?.length ? findPath(node.children, id, next) : undefined;
    if (hit) return hit;
  }
  return [];
};

export const collectIds = (nodes: TreeNodeVO[]): Array<string | number> =>
  nodes.flatMap((node) => [node.id, ...(node.children?.length ? collectIds(node.children) : [])].filter((id): id is string | number => id != null));

/** 直接与间接后代的数量，删除确认时提示用 */
export const countDescendants = (node: TreeNodeVO) => (node.children?.length ? collectIds(node.children).length : 0);

/** 周期筛选：按截止日期落在 [start, end]（含两端，YYYY-MM-DD）内筛选 */
export interface PeriodRange {
  start: string;
  end: string;
}

export interface TreeFilter {
  keyword?: string;
  status?: string;
  category?: string;
  range?: PeriodRange | null;
}

const inRange = (node: TreeNodeVO, range: PeriodRange) => {
  const day = formatDay(node.deadLine);
  // 没填截止日期的节点在周期筛选下不显示
  return !!day && day >= range.start && day <= range.end;
};

/**
 * 按条件裁剪树。
 * - 关键字 / 状态 / 分类：命中的节点保留，并带上它的全部祖先与全部后代，导图里能看到位置又不丢子树。
 * - 周期：截止日期命中的节点保留并带上祖先，没命中的子节点不显示。
 */
export const filterTree = (nodes: TreeNodeVO[], filter: TreeFilter): TreeNodeVO[] => {
  const keyword = filter.keyword?.trim();
  const hasBasic = !!(keyword || filter.status || filter.category);
  if (!hasBasic && !filter.range) return nodes;

  const match = (node: TreeNodeVO) => {
    if (keyword && !String(node.title || '').includes(keyword)) return false;
    if (filter.status && node.status !== filter.status) return false;
    if (filter.category && node.category !== filter.category) return false;
    return true;
  };
  const byBasic = (list: TreeNodeVO[]): TreeNodeVO[] =>
    list.flatMap((node) => {
      if (match(node)) return [node];
      const children = node.children?.length ? byBasic(node.children) : [];
      return children.length ? [{ ...node, children }] : [];
    });
  const byRange = (list: TreeNodeVO[]): TreeNodeVO[] =>
    list.flatMap((node) => {
      const self = inRange(node, filter.range!);
      const children = node.children?.length ? byRange(node.children) : [];
      return self || children.length ? [{ ...node, children: self ? node.children || [] : children }] : [];
    });

  let result = nodes;
  if (filter.range) result = byRange(result);
  if (hasBasic) result = byBasic(result);
  return result;
};

// ---------- 周期计算 ----------
const pad2 = (n: number) => String(n).padStart(2, '0');
const fmt = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const DAY = 86400000;

export type PeriodPreset = 'thisWeek' | 'thisMonth' | 'thisYear' | 'lastWeek' | 'lastMonth' | 'lastYear';

export const PERIOD_PRESETS: Array<{ value: PeriodPreset; label: string }> = [
  { value: 'thisWeek', label: '本周' },
  { value: 'thisMonth', label: '本月' },
  { value: 'thisYear', label: '本年' },
  { value: 'lastWeek', label: '上周' },
  { value: 'lastMonth', label: '上月' },
  { value: 'lastYear', label: '去年' }
];

/** 周一 ~ 周日 为一周 */
const weekRange = (any: Date): PeriodRange => {
  const day = (any.getDay() + 6) % 7;
  const start = new Date(any);
  start.setDate(any.getDate() - day);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: fmt(start), end: fmt(end) };
};

const monthRange = (year: number, month: number): PeriodRange => {
  const start = new Date(year, month, 1);
  const end = new Date(year, month + 1, 0);
  return { start: fmt(start), end: fmt(end) };
};

export const presetRange = (preset: PeriodPreset, today = new Date()): PeriodRange => {
  const y = today.getFullYear();
  const m = today.getMonth();
  switch (preset) {
    case 'thisWeek':
      return weekRange(today);
    case 'lastWeek': {
      const last = new Date(today);
      last.setDate(today.getDate() - 7);
      return weekRange(last);
    }
    case 'thisMonth':
      return monthRange(y, m);
    case 'lastMonth':
      return m === 0 ? monthRange(y - 1, 11) : monthRange(y, m - 1);
    case 'thisYear':
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    case 'lastYear':
      return { start: `${y - 1}-01-01`, end: `${y - 1}-12-31` };
  }
};

/** 自定义：年（YYYY）/ 月（YYYY-MM）/ 周（传这一周里的任意一天） */
export const customRange = (type: 'year' | 'month' | 'week', value: string): PeriodRange | null => {
  if (!value) return null;
  if (type === 'year') {
    const y = Number(value.slice(0, 4));
    return Number.isNaN(y) ? null : { start: `${y}-01-01`, end: `${y}-12-31` };
  }
  if (type === 'month') {
    const [y, m] = value.split('-').map(Number);
    if (!y || !m) return null;
    return monthRange(y, m - 1);
  }
  const d = parseDate(value);
  return d ? weekRange(d) : null;
};

/** 两个日期相差天数（a - b），用于把截止日期换算成时间轴上的位置 */
export const diffDays = (a: string | number | Date, b: string | number | Date) => {
  const da = parseDate(a);
  const db = parseDate(b);
  return da && db ? Math.round((da.getTime() - db.getTime()) / DAY) : null;
};

/** 是否叶子节点：只有叶子的进度可以手填，父节点由子节点平均而来 */
export const isLeaf = (node: TreeNodeVO) => !node.children || node.children.length === 0;

/** 树内所有出现过的年份（按截止日期），供时间轴切换年份 */
export const yearsInTree = (nodes: TreeNodeVO[]): number[] => {
  const set = new Set<number>();
  const walk = (list: TreeNodeVO[]) =>
    list.forEach((node) => {
      const d = parseDate(node.deadLine);
      if (d) set.add(d.getFullYear());
      if (node.children?.length) walk(node.children);
    });
  walk(nodes);
  const now = new Date().getFullYear();
  set.add(now);
  return Array.from(set).sort((a, b) => b - a);
};

export const permKey = (mode: TreeMode, action: string) => `rec:${mode === 'study' ? 'recStudy' : 'recGoal'}:${action}`;
