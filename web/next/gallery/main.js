// 组件样张页面里的点击：顶栏（深浅色、分享、旧版），表格点整行选上，增产剂三选一。
// 页面已经由打包画好（view.js），这里不重画整页，只换点到的那一块
import { wireTopbar } from '../ui/topbar.js';

wireTopbar(undefined, { tool: 'calc' });

const table = document.querySelector('.nx-table');
table?.addEventListener('click', (e) => {
  const opt = e.target.closest('[data-act="spray"]');
  if (opt) {
    // 三选一：同一行里只留一个选中
    for (const b of opt.parentElement.children) {
      const on = b === opt;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
    return;
  }
  const row = e.target.closest('.nx-tr');
  if (!row) return;
  // 点整行就选（没有勾选框）
  const on = !row.classList.contains('on');
  row.classList.toggle('on', on);
  row.setAttribute('aria-selected', String(on));
});
