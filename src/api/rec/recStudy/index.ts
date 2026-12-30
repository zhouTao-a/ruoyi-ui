import request from '@/utils/request';
import { AxiosPromise } from 'axios';
import { RecStudyVO, RecStudyForm, RecStudyQuery } from '@/api/rec/recStudy/types';

/**
 * 查询学习列表（一级分页 + 其下全部子学习，前端自行拼树）
 * @param query
 */
export const listRecStudy = (query?: RecStudyQuery): AxiosPromise<RecStudyVO[]> => {
  return request({
    url: '/rec/recStudy/list',
    method: 'get',
    params: query
  });
};

/**
 * 查询学习详细
 * @param id
 */
export const getRecStudy = (id: string | number): AxiosPromise<RecStudyVO> => {
  return request({
    url: '/rec/recStudy/' + id,
    method: 'get'
  });
};

/**
 * 新增学习
 * @param data
 */
export const addRecStudy = (data: RecStudyForm) => {
  return request({
    url: '/rec/recStudy',
    method: 'post',
    data: data
  });
};

/**
 * 修改学习
 * @param data
 */
export const updateRecStudy = (data: RecStudyForm) => {
  return request({
    url: '/rec/recStudy',
    method: 'put',
    data: data
  });
};

/**
 * 删除学习（后端会连同子学习级联删除）
 * @param id
 */
export const delRecStudy = (id: string | number | Array<string | number>) => {
  return request({
    url: '/rec/recStudy/' + id,
    method: 'delete'
  });
};

/**
 * 批量修改学习状态
 */
export const batchUpdateRecStudyStatus = (ids: Array<string | number>, status: string) => {
  return request({
    url: '/rec/recStudy/batchStatus',
    method: 'put',
    data: { ids, status }
  });
};
