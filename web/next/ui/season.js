// 现在是不是圣诞季（页面开头那段 ui/xmas-boot.js 写在 <html data-xmas>）。单独一个小文件：首屏的代码只问这一句，装饰本身（ui/xmas.js）用到才下
export const xmasOn = () => globalThis.document?.documentElement?.getAttribute?.('data-xmas') === 'on';
