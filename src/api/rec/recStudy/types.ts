/**
 * 学习：字段与目标一致，额外带学习分类 category
 */
export interface RecStudyVO {
  /**
   * 主键ID
   */
  id: string | number;

  /**
   * 层级
   */
  level: number;

  /**
   * 顶层ID
   */
  topId: string | number;

  /**
   * 父学习
   */
  parentId: string | number;

  /**
   * 标题
   */
  title: string;

  /**
   * 内容
   */
  content: string;

  /**
   * 学习分类（字典 rec_study_category）
   */
  category: string;

  /**
   * 进度
   */
  progress: number;

  /**
   * 状态
   */
  status: string;

  /**
   * 截止日期
   */
  deadLine: string;

  /**
   * 排序
   */
  sortOrder: number;

  /**
   * 子对象
   */
  children: RecStudyVO[];
}

export interface RecStudyForm extends BaseEntity {
  /**
   * 主键ID
   */
  id?: string | number;

  /**
   * 父学习，0 表示一级（层级与顶层 ID 由后端按父级重算，前端不传）
   */
  parentId?: string | number;

  /**
   * 标题（唯一必填）
   */
  title?: string;

  /**
   * 内容
   */
  content?: string;

  /**
   * 学习分类
   */
  category?: string;

  /**
   * 进度
   */
  progress?: number;

  /**
   * 状态
   */
  status?: string;

  /**
   * 截止日期
   */
  deadLine?: string;

  /**
   * 排序
   */
  sortOrder?: number;
}

export interface RecStudyQuery extends PageQuery {
  /**
   * 标题
   */
  title?: string;

  /**
   * 学习分类（只作用于一级学习）
   */
  category?: string;

  /**
   * 状态
   */
  status?: string;
}
