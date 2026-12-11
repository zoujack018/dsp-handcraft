// 种子查找器的后台线程：页面（seed-app.js）一段一段发来要查的种子，查完把满足条件的送回去；
// kind: 'feat' 是算概率用的，算一段种子各有哪些条件（seedFeatures）送回去。打包后内联进页面，用 Blob 开。
import { scanRange, seedFeatures, sampleSeed } from './seed-scan.js';

self.onmessage = (e) => {
  if (e.data.kind === 'feat') {
    const { from, count, starCount } = e.data;
    const recs = [];
    for (let i = from; i < from + count; i++) recs.push(seedFeatures(sampleSeed(i), starCount));
    self.postMessage({ kind: 'feat', from, starCount, recs });
    return;
  }
  const { run, id, from, count, starCount, wish } = e.data;
  self.postMessage({ run, id, found: scanRange(from, count, { starCount, wish }) });
};
