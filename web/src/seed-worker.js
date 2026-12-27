// 两版的「往后找」共用。只在用户开始搜索后接收种子范围。
import { scanRange } from './seed-scan.js';

self.onmessage = (e) => {
  const { run, id, from, count, starCount, wish } = e.data;
  self.postMessage({ run, id, found: scanRange(from, count, { starCount, wish }) });
};
