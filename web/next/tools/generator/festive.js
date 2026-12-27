// 生成器的圣诞装饰（用到才下）：左栏、右栏的空处站几样摆件（每次打开随机挑），画布上沿挂一条松枝，工序图的卡片和左下角大按钮顶上盖着雪，天上下雪。画好的图纸上不挂灯
import { buttonSnow, cardSnow, columnSet, garland, snowfall } from '../../ui/xmas.js';

/** 返回一个函数，页面每次重画以后调：给新画的工序图补上雪 */
export function festive({ root, canvas }) {
  const $ = (s) => root.querySelector(s);
  canvas.classList.add('xm-band'); // 松枝单独占画布顶上一条，图和工序图都从它下面开始，放大了松枝也一直挂着（用户 12/25）
  snowfall(canvas);
  garland(canvas);
  columnSet($('.nx-left'), 0, () => $('.nx-left > .nx-scroll'), () => $('[data-slot="go"] > *')); // 站在左下角那块（生成蓝图、改配方那行）的顶上
  // 右栏生成前是「珍奇」和沉在栏底的「换配方」，站在换配方顶上（没有就站在栏底）；画好后是楼层和用电，站在栏底
  columnSet($('.gn-xside'), 1, () => $('.gn-xside > .nx-scroll'), () => $('.gn-xside > .nx-scroll > header.nx-head:nth-of-type(2)'));
  columnSet($('.gn-rail'), 1, () => $('.gn-rail [role=tabpanel]'));
  buttonSnow($('.nx-left'), 72, '[data-slot="go"] > :last-child');
  return () => {
    const g = $('.gn-xg');
    if (g && !g.querySelector('.xm-cap')) cardSnow([...g.querySelectorAll('.gn-xc')]);
  };
}
