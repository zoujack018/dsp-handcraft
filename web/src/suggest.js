// 选好极速带和星际站（两档高科技都是，app.js 的 TUNE_HIGH；手调到这两项也算）、要 100 台以上时，还没生成就建议一次。
// 浮在最上层，不占图纸的地方；开始排图、改回小线就收起。
const KEY = 'dsphc-line-hint';
let shown = false;
let waiting = null;
let close = null;

/** 开始排图：收起来，等着的也不等了 */
export function endSuggest() {
  waiting?.disconnect();
  close?.();
}

export function suggest(params, machines) {
  waiting?.disconnect();
  if (!(machines >= 100) || params.belt !== '3' || params.station !== 'ils') return close?.();
  if (shown) return;
  try {
    if (localStorage.getItem(KEY)) return;
  } catch {}

  const $ = (id) => document.getElementById(id);
  const rows = [];
  function add(name, title, note) {
    const field = $(name + '-field');
    const input = field?.querySelector('input[value="1"]');
    if (!input || field.hidden || field.disabled || input.checked) return;
    rows.push({ name, title, note, input });
  }
  if (typeof WebAssembly !== 'undefined') add('rust', 'Rust 加速', '排图用时少四到五成，要下载约 0.6 MB');
  add('beacon', '全息信标', '远远就能看到产量，出货够亮绿、不够亮红');
  if (!rows.length) return;

  // 语言条也在下面：等它收起来，再核对开关和其他标签页的记录。
  if ($('lang-hint')) {
    waiting = new MutationObserver(() => {
      if (!$('lang-hint')) suggest(params, machines);
    });
    waiting.observe(document.body, { childList: true });
    return;
  }

  const card = document.createElement('div');
  card.id = 'line-hint';
  card.innerHTML = '<strong>这条线很大，建议打开</strong><button type="button" class="hint-x" aria-label="关闭">×</button>' +
    rows.map(({ name, title, note }) => `<div><span><b id="hint-${name}">${title}</b> <span>${note}</span></span><button type="button" class="hint-go" aria-describedby="hint-${name}">打开</button></div>`).join('');
  close = () => {
    availability.disconnect();
    $('spec').removeEventListener('change', sync);
    card.remove();
    close = null;
  };
  const buttons = card.querySelectorAll('.hint-go');
  function sync() {
    rows.forEach(({ input }, i) => {
      const button = buttons[i];
      button.parentElement.hidden = input.matches(':disabled');
      button.disabled = input.checked;
      button.textContent = input.checked ? '已打开' : '打开';
    });
    if (rows.every(({ input }) => input.checked || input.matches(':disabled'))) close?.();
  }
  card.querySelector('.hint-x').onclick = () => close?.();
  // 走左栏原有的 change 处理（下载、存设置、刷新预告等），左栏自己改了也同步。
  buttons.forEach((button, i) => button.onclick = () => rows[i].input.click());
  // Rust 下载失败时左栏会直接禁用这项，不发 change。
  const availability = new MutationObserver(sync);
  if ($('rust-field')) availability.observe($('rust-field'), { attributes: true, attributeFilter: ['disabled'] });
  $('spec').addEventListener('change', sync);
  document.body.append(card);
  shown = true;
  try { localStorage.setItem(KEY, '1'); } catch {}
  // 翻完只念一次，随后按钮状态的变化不用再念整张卡。
  window.dsphcFlush?.();
  $('line-notice').textContent = [...card.querySelectorAll('strong, div > span')].map((el) => el.textContent).join(' ');
}
