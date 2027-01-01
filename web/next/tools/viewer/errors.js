// 解不开时给页面的两行字：键是解码器报的错（src/vendor/codec/parser.js、src/codec/sphere.js）
const ERRORS = {
  'Invalid start': ['这不是蓝图字符串', '从游戏里复制蓝图字符串，再贴进来'],
  'Checksum not found': ['蓝图不完整', '复制整段再贴'],
  'Checksum mismatch': ['蓝图不完整', '复制整段再贴'],
  'Header too short': ['蓝图不完整', '复制整段再贴'],
};
/** 解不开时给页面的两行字 */
export const errorOf = (e) => ERRORS[e?.message] ?? ['解不开这段蓝图', '复制整段再贴'];
