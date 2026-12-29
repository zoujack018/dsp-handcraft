// 网页后台（web/src/worker.js）的一段：按需下载的几块代码（../parts.js）。
import { part } from '../parts.js';

// 消耗页阵列、分馏塔阵列、一塔一物、无带这四块代码（parts.js）：下面这些同名函数第一次调用时才取那一块（网站上第一次取要下载）
const lazy = (name) => new Proxy({}, { get: (_, k) => (...a) => part(name)[k](...a) });
export const { dishArray, dishBest, checkDishArray, ejectorArray, ejectorModel, siloArray, siloModel, checkLaunchArray, receiverArray, receiverModel, checkReceiverArray, checkExchangerArray, solarRing, solarModel, checkSolarRing, windArray, windModel, checkWindArray, fuelArray, fuelModel, checkFuelArray, gridArray, gridModel, checkGridArray, turretArray, turretModel, checkTurretArray, collectorRing, collectorModel, checkCollectorRing, exchangerArray, exchangerModel, ringArray, ringBest, ringFlat, ringFrom, ringKey, checkRingArray } = lazy('launch');
export const { fractionatorArray, checkArray, arrayModel, annealedFit, annealedEstimate, coverFar, dropPower, restackArray } = lazy('fractionate');
export const { oneTower, fullStations } = lazy('tower');
export const { beltlessBlueprint, dsqInput, beltlessPlan } = lazy('beltless');
