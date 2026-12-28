// 消耗页阵列（src/launch）里网页后台用到的函数：哪块代码分在哪一份、怎么下载见 web/src/parts.js。
// 后台一开就要的数（用电、炮和发电建筑的表、喷涂）在 src/launch/specs.js，不在这里
export { ejectorArray, ejectorModel } from '../../../src/launch/ejector.js';
export { siloArray, siloModel } from '../../../src/launch/silo.js';
export { checkLaunchArray } from '../../../src/launch/check.js';
export { receiverArray, receiverModel } from '../../../src/launch/receiver.js';
export { checkReceiverArray, checkExchangerArray } from '../../../src/launch/receiver-check.js';
export { solarRing, solarModel, checkSolarRing } from '../../../src/launch/solar.js';
export { windArray, windModel, checkWindArray } from '../../../src/launch/wind.js';
export { fuelArray, fuelModel, checkFuelArray, perUnit as fuelPerUnit } from '../../../src/launch/fuel.js';
export { gridArray, gridModel, checkGridArray } from '../../../src/launch/grid.js';
export { turretArray, turretModel, checkTurretArray, ammoPerMin } from '../../../src/launch/turret.js';
export { collectorRing, collectorModel, checkCollectorRing } from '../../../src/launch/collector.js';
export { dishArray, dishBest } from '../../../src/launch/dish.js';
export { ringArray, ringBest, ringFlat, ringFrom, ringKey } from '../../../src/launch/ring.js';
export { checkRingArray } from '../../../src/launch/ring-check.js';
export { checkDishArray } from '../../../src/launch/dish-check.js';
export { exchangerArray, exchangerModel } from '../../../src/launch/exchanger.js';
