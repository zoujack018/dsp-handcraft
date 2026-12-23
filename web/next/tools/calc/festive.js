// 计算器的圣诞装饰（用到才下）：原理图的方块积雪、连线挂灯；表下面空着的地方挂松枝、放圣诞树、姜饼屋和老人，下雪、隔一阵飘过一对驯鹿。
// 表和原理图每次改设置都重画，画完调一次
import { snowPath, hangLights, createScene, createGarland, corners, snowfall, startDeer, rectsIn, startLights } from '../../ui/xmas.js';

export function festive() {
  let frame = 0, chain = null, scene, garland, sky = null;
  corners(document.querySelector('.nx-shell'));
  startLights();
  startDeer(() => (chain?.isConnected ? sky : null));
  const place = () => {
    if (!chain?.isConnected) return;
    const title = rectsIn(chain, chain.querySelectorAll('.cl-chain-h .bl')), rects = rectsIn(chain, chain.querySelectorAll('.sc-stack, .sc-ore, .sc-t, .sc-v, .sc-ln, foreignObject'));
    garland(true, Math.max(0, ...title.map((r) => r[2])) + 20);
    scene.place([...title, ...rects]);
    sky = { host: chain, top: Math.max(28, ...title.map((r) => r[3] + 6)), bottom: Math.min(chain.offsetHeight / 2, ...rects.map((r) => r[1])) };
  };
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };
  addEventListener('resize', soon);
  return () => {
    chain = document.querySelector('.cl-chain');
    if (!chain || chain.querySelector('.xm-scene')) return soon();
    const svg = chain.querySelector('.nx-sc'), num = (r) => ['x', 'y', 'width', 'height'].map((k) => Number(r.getAttribute(k)));
    const boxes = [...svg.querySelectorAll('.sc-stack rect, .sc-ore rect')].map(num);
    // 叠着的几层只在最前面那层积雪（每组最后一个框）
    const snow = [...svg.querySelectorAll('.sc-stack rect:last-child')].map(num).map(([x, y, w], i) => snowPath(x, x + w, { base: () => y, u: 13, seed: i + 5 })).join('');
    svg.querySelector('.sc-ink').insertAdjacentHTML('beforeend', `<g class="xm px">${snow}</g>`);
    hangLights(svg, '.sc-ln', boxes);
    snowfall(chain);
    garland = createGarland(chain);
    scene = createScene(chain, chain, { lift: 18, house: true });
    soon();
  };
}
