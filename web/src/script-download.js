// 新版生成器两个入口共用。原站有进展时不抢带宽，断流或失败才试一次备用地址。
// 启用备用时，两路都对照页面构建时记录的完整 SHA-256，先验证再执行。
async function checked(url, signal, { digest, size }, progress) {
  const res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
  if (!res.ok || !res.body) throw Error('HTTP ' + res.status);
  const reader = res.body.getReader();
  const bytes = new Uint8Array(size);
  let length = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value.length) {
      if (length + value.length > size) {
        reader.cancel().catch(() => {});
        throw Error('计算代码长度不符');
      }
      bytes.set(value, length);
      length += value.length;
      progress?.();
    }
  }
  if (length !== size) throw Error('计算代码长度不符');
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  if (btoa(String.fromCharCode(...new Uint8Array(hash))) !== digest) throw Error('计算代码版本不符');
  return new TextDecoder().decode(bytes);
}

export async function downloadScript(primary, signal, backup) {
  if (!backup || !globalThis.crypto?.subtle || typeof ReadableStream === 'undefined') {
    const res = await fetch(primary, { signal });
    if (!res.ok) throw Error('HTTP ' + res.status);
    return res.text();
  }
  const ctrl = new AbortController();
  if (signal.aborted) throw signal.reason;
  let abort;
  let timer, started = false;
  try {
    // 即使备用先失败，也继续等原站。整次下载沿用外层时限。
    return await new Promise((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      let failures = 0;
      function failed(error) {
        if (ctrl.signal.aborted || ++failures === 2) reject(error);
        else startBackup();
      }
      function startBackup() {
        if (started || ctrl.signal.aborted) return;
        started = true;
        checked(backup.url, ctrl.signal, backup).then(resolve, failed);
      }
      function arm() {
        if (started) return;
        clearTimeout(timer);
        timer = setTimeout(startBackup, 2000);
      }
      arm();
      checked(primary, ctrl.signal, backup, arm).then(resolve, failed);
    });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
    ctrl.abort(); // 两条线路只执行较早校验通过的那一份
  }
}
