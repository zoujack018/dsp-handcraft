// 种子查找器的后台线程：页面（seed-app.js）一段一段发来要查的种子，查完把满足条件的送回去；
// kind: 'prob' 对一段分散样本检查整组条件，只送回命中数。打包后内联进页面，用 Blob 开。
import { scanRange } from './seed-scan.js';
import { sampleMatches } from './seed-probability.js';

self.onmessage = (e) => {
  if (e.data.kind === 'prob') {
    const { key, from, count, starCount, wish } = e.data;
    const t0 = performance.now();
    const hits = sampleMatches(from, count, { starCount, wish });
    self.postMessage({ kind: 'prob', key, from, count, hits, ms: performance.now() - t0 });
    return;
  }
  const { run, id, from, count, starCount, wish } = e.data;
  self.postMessage({ run, id, found: scanRange(from, count, { starCount, wish }) });
};
