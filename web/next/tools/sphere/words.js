// 这一页的外语：词典单独一份（web/src/i18n/<语言>/sphere.js），图案、配色的名字不混进别的页。繁体按字形转，不用词典
import { LANG, moreWords } from '../../ui/lang.js';

const OWN = {
  en: () => import('../../../src/i18n/en/sphere.js'),
  fr: () => import('../../../src/i18n/fr/sphere.js'),
  de: () => import('../../../src/i18n/de/sphere.js'),
  ja: () => import('../../../src/i18n/ja/sphere.js'),
  ko: () => import('../../../src/i18n/ko/sphere.js'),
  es: () => import('../../../src/i18n/es/sphere.js'),
  ru: () => import('../../../src/i18n/ru/sphere.js'),
};
let sample = '戴森球';
/** 定制还没打字、没放图的时候，拿这几个字做样子 */
export const sampleText = () => sample;
/** 量几到几：中日韩用波浪号，别的用短横 */
export const span = (a, b, lang = LANG) => `${a}${/^(zh|ja)/.test(lang) ? '～' : lang === 'ko' ? '~' : '–'}${b}`;
/** 画在球上的字用哪种字体：汉字照这种语言的字形 */
export const FACES = { 'zh-hant': '"PingFang TC", "Microsoft JhengHei", sans-serif', ja: '"Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif', ko: '"Apple SD Gothic Neo", "Malgun Gothic", sans-serif' };
export const face = FACES[LANG] ?? '"PingFang SC", "Microsoft YaHei", sans-serif';

if (OWN[LANG]) moreWords(async () => {
  const [own, en] = await Promise.all([OWN[LANG](), OWN.en()]);
  sample = own.sample;
  return { dicts: [own.default], scoped: own.scoped, back: [en.default] };
});
