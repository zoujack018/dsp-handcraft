// 两种参考图要星际站和极速带，氢靠图里自己的两台集装机叠到 4 层，不看物流站出货叠几层。不放供电时照用参考图，拿掉电塔（cover.js 的 dropPower）。
// 没带科技参数的旧调用仍走原图。
export const needsGroundLoop = (o) => o.station === '' || o.station === 'pls' || Number(o.belt) < 3;
