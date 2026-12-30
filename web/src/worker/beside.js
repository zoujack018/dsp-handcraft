// 网页后台（web/src/worker.js）的一段：整条线排着，过了 BESIDE_MS 还没有一张能用的，就让切块在旁边先开工。
// 整条线有了能用的就停掉切块，交出来的和不开它时一样；切块先排好了就用切块那张；整条线没排成，切块已经做了一截，接着做完。
// 只有赤道的，线程多出来 BESIDE_LANES 个以上才开：高纬度的要排好几张，太高、跨线都算在里面，看不出成没成。
import { BESIDE_MS } from '../../../src/plan/tuning-live.js';
import { bigBeside } from './big.js';
import { quitRun } from './progress.js';
import { hub } from './state.js';
import { drawnOk } from './upgrade.js';

/**
 * whole()：排整条线；good(d)：整条线这张能交。slow 这台机器比参照机慢几倍。own：切块先排好了也等整条线认输。
 * 返回 { d 整条线的结果 } 或 { cut 切块先排好的那张 }；整条线没排成时多一项 side，切块还在做：side.finish() 等它做完，出错的是 null
 */
export async function wholeOrCut(p, id, whole, good, slow, own = false) {
  let side = null;
  let timer = null;
  let over = false;
  let hold = null;
  const drop = () => {
    over = true;
    clearTimeout(timer);
    clearTimeout(hold);
    if (hub.onFit === drop) hub.onFit = null; // 取消了的那条收尾晚，这时可能已经是下一条线的了
    side?.quit();
    side = null;
  };
  const first = new Promise((ok) => {
    timer = setTimeout(() => {
      if (over) return;
      side = bigBeside(p, id);
      const mine = side;
      mine?.done.then((cut) => {
        if (own || side !== mine || !cut || !drawnOk(cut)) return;
        const use = () => {
          if (side !== mine) return;
          if (hub.pausedId === id) hold = setTimeout(use, 200); // 页面正问要不要接着排：等玩家选
          else ok({ cut });
        };
        use();
      });
    }, BESIDE_MS * slow);
  });
  hub.onFit = drop;
  const job = whole();
  try {
    const got = await Promise.race([job.then((d) => ({ d })), first]);
    over = true;
    if (got.cut) {
      console.info('[dsp-handcraft] 整条线还没有能用的，旁边切块的先排好了');
      await quitRun(id, job);
      side = null;
      return got;
    }
    if (good(got.d) || !side) return got;
    const mine = side;
    side = null;
    return { ...got, side: { finish: async () => {
      const from = performance.now();
      mine.take();
      try {
        const cut = await mine.done;
        return cut?.ms > 0 ? { ...cut, ms: performance.now() - from } : cut; // 接手以前的算在整条线那段里
      } finally {
        mine.end();
      }
    }, quit: mine.quit } };
  } finally {
    drop();
  }
}
