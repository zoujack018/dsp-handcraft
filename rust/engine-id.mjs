// 构建时生成接口号。开发仓库和发布副本都带 rust/、data/ 和 JS 桥，不依赖 git 或编译目录。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('../', import.meta.url));
const bridge = 'src/plan/rust-engine.js';
const declaration = /^const ABI = (\d+);$/gm;
// 这份源码已有可用的普通编译版 29。只保留这一份过渡映射，后续不登记新编号。
const legacy29 = 'fae690484bdc2095133cd853f344a5e121b37a58e60b4575e529d2c40e9e2687';

export function engineId(root = rootDir) {
  const read = name => fs.readFileSync(path.join(root, name), 'utf8').replaceAll('\r\n', '\n');
  const js = read(bridge);
  const matches = [...js.matchAll(declaration)];
  if (matches.length !== 1) throw Error('JS 桥应有一处 const ABI 声明');
  const current = Number(matches[0][1]);
  const sources = ['rust/Cargo.toml', 'rust/Cargo.lock', 'rust/rust-toolchain.toml', bridge,
    'src/plan/fold/whole.js', 'src/plan/fold/fast.js']; // 数值数组的打包、解包与小调用
  for (const f of fs.readdirSync(path.join(root, 'rust/crates'), { recursive: true })) {
    const name = f.split(path.sep).join('/');
    if (/^[^/]+\/(?:Cargo\.toml|build\.rs|src\/.+\.rs)$/.test(name)) sources.push('rust/crates/' + name);
  }
  for (const f of fs.readdirSync(path.join(root, 'data'))) if (f.endsWith('.json')) sources.push('data/' + f);
  const hash = createHash('sha256');
  for (const name of sources.sort()) {
    const text = name === bridge ? js.replace(declaration, 'const ABI = 0;') : read(name);
    hash.update(name).update('\0').update(text).update('\0');
  }
  const digest = hash.digest('hex');
  // dsp_abi 在 JS 里是有符号 i32。留出老编号，浏览器缓存另用成品摘要。
  const abi = digest === legacy29 ? 29 : 1024 + (parseInt(digest.slice(0, 8), 16) % (2 ** 31 - 1024));
  return { current, abi, digest };
}

export function checkEngineId(root = rootDir) {
  const { current, abi } = engineId(root);
  if (abi !== current) throw Error(`源码要求 ABI ${abi}，JS 桥仍为 ${current}，请运行 npm run build:wasm`);
  return abi;
}

// Cargo 也从这行取数。独立调参副本要装进未打补丁的冻结桥，沿用冻结编号，禁止当正式成品用。
export function prepareEngine(root = rootDir) {
  const id = engineId(root);
  const lib = fs.readFileSync(path.join(root, 'rust/crates/wasm/src/lib.rs'), 'utf8');
  const race = lib.includes('pub extern "C" fn race_set(') && lib.includes('pub extern "C" fn race_id(');
  if (!race && id.current !== id.abi) {
    const file = path.join(root, bridge);
    const before = fs.readFileSync(file, 'utf8');
    if ([...before.matchAll(declaration)].length !== 1) throw Error('ABI 声明已变动');
    fs.writeFileSync(file, before.replace(declaration, `const ABI = ${id.abi};`));
    checkEngineId(root);
    console.log(`引擎接口 ${id.current} → ${id.abi}，请一并提交 ${bridge}`);
  }
  return { abi: race ? id.current : id.abi, digest: id.digest, race };
}

// 改依赖（例如调参副本给 flow 加 jsmath）会更新 Cargo.lock。在拍下快照之前解析依赖。
export function prepareBuild(root = rootDir) {
  execFileSync('cargo', ['metadata', '--format-version', '1', '--filter-platform', 'wasm32-unknown-unknown'], {
    cwd: path.join(root, 'rust'), stdio: ['ignore', 'ignore', 'inherit'],
  });
  return prepareEngine(root);
}

if (process.argv[1] && fs.existsSync(process.argv[1]) && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3 || !['--write', '--check'].includes(process.argv[2])) throw Error('用 --check 检查或 --write 更新接口号');
  console.log('ABI', process.argv[2] === '--write' ? prepareBuild().abi : checkEngineId());
}
