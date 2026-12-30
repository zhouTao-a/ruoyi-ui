export interface RecDailyFileVO {
  id?: string | number;
  dailyId?: string | number;
  /** 对象存储文件ID */
  ossId: string | number;
  /** image / audio / video */
  fileType: 'image' | 'audio' | 'video' | string;
  fileName?: string;
  sortOrder?: number;
  /** 访问地址，服务端按 ossId 回填 */
  url?: string;
}

export interface RecDailyVO {
  id: string | number;
  content?: string;
  /** 发生日期 yyyy-MM-dd */
  occurDate: string;
  createTime?: string;
  userId?: string | number;
  files: RecDailyFileVO[];
}

export interface RecDailyForm extends BaseEntity {
  id?: string | number;
  content?: string;
  occurDate?: string;
  files: RecDailyFileVO[];
}

export interface RecDailyQuery extends PageQuery {
  beginOccurDate?: string;
  endOccurDate?: string;
}
