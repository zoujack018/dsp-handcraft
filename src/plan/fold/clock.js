import {
  foldTimeScale, FOLD_SOON_MAX_MS, FOLD_SOON_MIN_MS, FOLD_SOON_FACTOR, FOLD_LATE_MAX_MS,
  FOLD_LATE_PER_CELL, FOLD_MS_MAX, FOLD_MS_MIN, FOLD_MS_FACTOR, FOLD_AGAIN_FACTOR,
} from '../tuning-live.js';

// 普通生成、没有候选时的延期、继续优化、已有达标图后的额外等待各自独立。
export const foldSoon = (first) => foldTimeScale * Math.min(FOLD_SOON_MAX_MS, Math.max(FOLD_SOON_MIN_MS, first * FOLD_SOON_FACTOR));
export const foldLate = (area) => Math.min(FOLD_LATE_MAX_MS, area * FOLD_LATE_PER_CELL);
export const foldMs = (first) => Math.min(FOLD_MS_MAX, Math.max(FOLD_MS_MIN, first * FOLD_MS_FACTOR));
export const foldAgain = (spent) => spent * FOLD_AGAIN_FACTOR;
