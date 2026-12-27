// 原图位于 web/guide-src/。crop 按原图像素记录 [x, y, 宽, 高]。
// 简中用原名，其他语言优先选带语言前缀的截图，plain- 只裁无语言文字的数字、图标等。
export const GUIDE_IMAGES = {
  'station-storage-en': [
    { name: 'en-min-load', crop: [36, 946, 536, 58] },
    { name: 'en-stack', crop: [36, 1002, 716, 34] },
  ],
  'station-priority-en': [
    { name: 'en-pair', crop: [38, 64, 360, 144] },
    { name: 'en-route', crop: [38, 216, 360, 172] },
    { name: 'en-groups', crop: [406, 64, 360, 260] },
    { name: 'en-mode', crop: [406, 332, 122, 54] },
  ],
  'station-output-en': [
    { name: 'en-output-picker', crop: [120, 4, 218, 216] },
  ],
  'station-monitor-en': [
    { name: 'en-monitor-rate', crop: [650, 102, 112, 80] },
    { name: 'en-monitor-period', crop: [636, 268, 124, 76] },
    { name: 'en-monitor-logic', crop: [184, 342, 570, 44] },
  ],
  'station-beacon-new': [
    { name: 'beacon-new', crop: [8, 8, 258, 100] },
  ],
  'station-beacon': [
    { name: 'plain-beacon-title', crop: [60, 140, 204, 32] },
    { name: 'plain-beacon-hydrogen', crop: [206, 226, 56, 30] },
    { name: 'beacon-title', crop: [8, 98, 258, 72] },
    { name: 'beacon-view', crop: [12, 508, 212, 66] },
    { name: 'beacon-hydrogen', crop: [10, 170, 326, 84] },
  ],
  'station-beacon-linked': [
    { name: 'plain-beacon-linked', crop: [224, 380, 108, 40] },
    { name: 'plain-beacon-green', crop: [690, 52, 214, 106] },
    { name: 'beacon-linked', crop: [12, 380, 320, 40] },
    { name: 'beacon-green', crop: [806, 52, 240, 100] },
  ],
  'station-output': [
    { name: 'plain-output-picker', crop: [194, 2, 218, 148] },
    { name: 'output-picker', crop: [194, 2, 218, 216] },
  ],
  'station-monitor': [
    { name: 'plain-monitor-rate', crop: [650, 102, 112, 46] },
    { name: 'plain-monitor-period', crop: [646, 268, 54, 76] },
    { name: 'plain-monitor-logic', crop: [646, 342, 110, 44] },
    { name: 'monitor-rate', crop: [650, 102, 112, 80] },
    { name: 'monitor-period', crop: [640, 268, 96, 76] },
    { name: 'monitor-logic', crop: [184, 342, 570, 44] },
  ],
  'station-storage': [
    { name: 'plain-min-load', crop: [240, 942, 330, 58] },
    { name: 'plain-stack', crop: [240, 998, 330, 32] },
    { name: 'min-load', crop: [32, 942, 536, 58] },
    { name: 'stack', crop: [32, 998, 536, 32] },
  ],
  'station-priority': [
    { name: 'plain-groups', crop: [382, 140, 210, 106] },
    { name: 'pair', crop: [6, 66, 360, 146] },
    { name: 'route', crop: [6, 218, 360, 174] },
    { name: 'groups', crop: [374, 68, 226, 112] },
    { name: 'mode', crop: [574, 254, 158, 130] },
  ],
};

const shots = new Map(Object.values(GUIDE_IMAGES).flat().map((item) => [item.name, item]));

// 构建时只写一种图片地址。没有对应译图时用无字局部，缺图的步骤仍有完整正文。
export function guideImage(name, lang) {
  if (lang === 'zh') return shots.get(name);
  return shots.get(`${lang}-${name}`) ?? shots.get(`plain-${name}`);
}

function shotHtml({ name, crop: [, , w, h] }, alt, up, esc) {
  return `<img class="guide-shot" src="${up}img/station-${name}.avif" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async">`;
}

export function stationGuide({ fig, a }, up, esc, lang) {
  if (fig.shot) {
    const shot = guideImage(fig.shot, lang);
    return shot ? `<figure class="guide-single">${shotHtml(shot, fig.alt, up, esc)}</figure>` : '';
  }
  return fig.steps.map(([name, title, alt], i) => {
    if (typeof a[i + 1] !== 'string') throw new Error(name + ' 缺少步骤说明');
    const body = `<h4>${esc(title)}</h4><p>${esc(a[i + 1])}</p>`;
    const shot = guideImage(name, lang);
    if (!shot) return `<div class="guide-step guide-wide">${body}</div>`;
    const wide = shot.crop[2] > 480;
    return `<figure class="guide-step${wide ? ' guide-wide' : ''}"><figcaption>${body}</figcaption>` +
      shotHtml(shot, alt, up, esc) + '</figure>';
  }).join('');
}

export const GUIDE_CSS = `
article .guide-step { display: grid; grid-template-columns: minmax(0,1fr) 45%; gap: 20px; align-items: center; margin: 0; padding: 16px 0; }
article .guide-wide { grid-template-columns: 100%; gap: 10px; }
article div.guide-step { display: block; }
.guide-step + .guide-step { border-top: 1px solid var(--line); }
.guide-step h4 { margin: 0 0 6px; color: var(--text); font: 600 15px/1.5 var(--ui); }
.guide-shot { display: block; justify-self: center; max-width: 100%; height: auto; border-radius: 5px; }
.guide-single .guide-shot { margin: 12px auto 16px; }
.guide-step + .t-table .scroll { width: 100%; }
.guide-step + .t-table table { width: 100%; min-width: 0; }
.guide-step + .t-table :is(th, td) { white-space: normal; background: none; vertical-align: top; }
.guide-step + .t-table :is(td, th + th) { padding-left: 12px; }
.guide-step + .t-table thead th { text-wrap: balance; }
.guide-step + .t-table tbody:lang(zh) :is(th, td) { white-space: nowrap; }
.guide-step + .t-table :is(th, td) > span { padding: 0; }
@media (max-width: 680px) {
  article .guide-step { grid-template-columns: 100%; gap: 10px; }
}
`;
