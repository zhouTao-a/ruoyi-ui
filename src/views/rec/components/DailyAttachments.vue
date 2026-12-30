<template>
  <div class="daily-attachments">
    <!-- 图片：1 张撑满，多张九宫格 -->
    <div v-if="images.length" class="image-grid" :class="'n-' + Math.min(images.length, 9)">
      <el-image
        v-for="(img, index) in images"
        :key="img.ossId"
        :src="img.url"
        fit="cover"
        :preview-src-list="images.map((i) => i.url || '')"
        :initial-index="index"
        preview-teleported
        lazy
        class="grid-image"
      >
        <template #error><div class="media-fallback">图片加载失败</div></template>
      </el-image>
    </div>

    <!-- 音频：原生播放条，unsupported 时给下载链接 -->
    <div v-for="audio in audios" :key="audio.ossId" class="media-block">
      <div class="media-head">
        <el-icon><Microphone /></el-icon>
        <span class="media-name">{{ audio.fileName || '音频' }}</span>
      </div>
      <audio :src="audio.url" controls preload="none" class="audio-player">您的浏览器不支持音频播放</audio>
    </div>

    <!-- 视频 -->
    <div v-for="video in videos" :key="video.ossId" class="media-block">
      <video :src="video.url" controls preload="metadata" playsinline class="video-player">您的浏览器不支持视频播放</video>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { RecDailyFileVO } from '@/api/rec/recDaily/types';

/** 日常记录卡片里的附件展示：图片九宫格可预览，音频 / 视频用原生播放器 */
const props = defineProps<{ files: RecDailyFileVO[] }>();

const images = computed(() => props.files.filter((f) => f.fileType === 'image'));
const audios = computed(() => props.files.filter((f) => f.fileType === 'audio'));
const videos = computed(() => props.files.filter((f) => f.fileType === 'video'));
</script>

<style scoped lang="scss">
.image-grid {
  display: grid;
  gap: 6px;
  max-width: 420px;
  grid-template-columns: repeat(3, 1fr);
  &.n-1 {
    grid-template-columns: minmax(0, 320px);
  }
  &.n-2,
  &.n-4 {
    grid-template-columns: repeat(2, 1fr);
  }
}
.grid-image {
  width: 100%;
  aspect-ratio: 1 / 1;
  border-radius: 8px;
  overflow: hidden;
  background: #f5f7fa;
  cursor: zoom-in;
}
.media-block {
  max-width: 420px;
}
.media-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  font-size: 12px;
  color: #909399;
}
.media-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.audio-player {
  width: 100%;
  height: 40px;
}
.video-player {
  width: 100%;
  max-height: 360px;
  border-radius: 8px;
  background: #000;
}
.media-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 12px;
  color: #c0c4cc;
}
</style>
