import request from '@/utils/request';
import { AxiosPromise } from 'axios';
import { RecDailyVO, RecDailyForm, RecDailyQuery } from '@/api/rec/recDaily/types';

/**
 * 查询日常记录列表（按发生日期倒序，带附件）
 * @param query
 */
export const listRecDaily = (query?: RecDailyQuery): AxiosPromise<RecDailyVO[]> => {
  return request({
    url: '/rec/recDaily/list',
    method: 'get',
    params: query
  });
};

/**
 * 查询日常记录详细
 * @param id
 */
export const getRecDaily = (id: string | number): AxiosPromise<RecDailyVO> => {
  return request({
    url: '/rec/recDaily/' + id,
    method: 'get'
  });
};

/**
 * 新增日常记录
 * @param data
 */
export const addRecDaily = (data: RecDailyForm) => {
  return request({
    url: '/rec/recDaily',
    method: 'post',
    data: data
  });
};

/**
 * 修改日常记录（附件按提交列表做差量增删）
 * @param data
 */
export const updateRecDaily = (data: RecDailyForm) => {
  return request({
    url: '/rec/recDaily',
    method: 'put',
    data: data
  });
};

/**
 * 删除日常记录
 * @param id
 */
export const delRecDaily = (id: string | number | Array<string | number>) => {
  return request({
    url: '/rec/recDaily/' + id,
    method: 'delete'
  });
};
