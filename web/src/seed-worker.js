// 种子查找器的后台线程：页面（seed-app.js）一段一段发来要查的种子，查完把满足条件的送回去。打包后内联进页面，用 Blob 开。
import { scanRange } from './seed-scan.js';

self.onmessage = (e) => {
  const { run, id, from, count, starCount, wish } = e.data;
  self.postMessage({ run, id, found: scanRange(from, count, { starCount, wish }) });
};
