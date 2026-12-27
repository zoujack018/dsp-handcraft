// dump-data 与轻量测试用同一份清单。按完整导出名登记，不能给整个目录或模块开通配符。
import fs from 'node:fs';
import jsOnly from './js-only.json' with { type: 'json' };

const rules = new URL('../../../../src/rules/', import.meta.url);
export async function loadRules() {
  const modules = {};
  for (const file of fs.readdirSync(rules).sort()) {
    if (file.endsWith('.js')) modules[file.slice(0, -3)] = await import(new URL(file, rules));
  }
  return modules;
}

function valueType(v) {
  if (v === null) return 'null';
  if (typeof v !== 'object') return typeof v;
  return Object.getPrototypeOf(v) === Object.prototype ? 'object' : 'other';
}

export function inventory(game, rules) {
  const modules = { gamedata: game };
  for (const [name, module] of Object.entries(rules)) modules['rules/' + name] = module;
  const pending = new Set(Object.keys(jsOnly));
  const exportsList = {};
  const constants = {};
  for (const [module, entries] of Object.entries(modules)) {
    exportsList[module] = Object.entries(entries).map(([key, value]) => {
      const name = module + '.' + key;
      const kind = typeof value === 'function' ? 'fn' : 'const';
      const only = pending.delete(name);
      if (only && valueType(value) !== jsOnly[name]) {
        throw new Error(`${name} 类型变化，登记为 ${jsOnly[name]}，实际为 ${valueType(value)}`);
      }
      // restack 从未参与 Rust 常数对拍。保留原来导出的 SORTER_PORTS，兼容逐字节比对。
      if (module === 'rules/restack' && !only) throw new Error(`${name} 未登记`);
      if (kind === 'const' && module !== 'rules/restack') constants[name] = value;
      return only ? [key, kind, 'js-only'] : [key, kind];
    });
  }
  if (pending.size) throw new Error(`JS 专有登记过期：${[...pending].join('、')}`);
  return { exportsList, constants };
}
