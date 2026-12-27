//! 从宿主（JS）导入的几样：钟、细的计时、panic 的消息、这个线程在哪个网址（site.rs 判能不能跑）。本机（测试）上换成 std 的。
//! 超越函数（exp、log、pow、三角）在 jsmath 里从宿主导入（模块名 jsmath），不在这里。

#[cfg(target_arch = "wasm32")]
mod imp {
    #[link(wasm_import_module = "env")]
    extern "C" {
        /// Date.now()：JS 搜索看时间上限用的就是它
        #[link_name = "now_ms"]
        fn host_now_ms() -> f64;
        /// performance.now()：只给 stats 记各段用时
        #[link_name = "perf_ms"]
        fn host_perf_ms() -> f64;
        /// panic 的消息（UTF-8），随后 wasm 会 trap
        #[link_name = "report_panic"]
        fn host_report_panic(ptr: *const u8, len: usize);
        /// 这个线程的 location.href（UTF-8，Node 里没有是空的）：写进 [ptr, ptr + cap)，返回整串的字节数（比 cap 长时只写了前面）
        #[link_name = "where_am_i"]
        fn host_where_am_i(ptr: *mut u8, cap: usize) -> usize;
        /// 实时预览的一次快照（标准 JSON，UTF-8）：JS 当场解码、交给钩子。里面不能再调这个实例的导出
        #[link_name = "snapshot"]
        fn host_snapshot(ptr: *const u8, len: usize);
    }

    pub fn now_ms() -> f64 {
        unsafe { host_now_ms() }
    }
    pub fn perf_ms() -> f64 {
        unsafe { host_perf_ms() }
    }
    pub fn report_panic(msg: &str) {
        unsafe { host_report_panic(msg.as_ptr(), msg.len()) }
    }
    pub fn snapshot(text: &str) {
        unsafe { host_snapshot(text.as_ptr(), text.len()) }
    }
    /// 这个线程在哪个网址（建引擎时问一次）
    pub fn location() -> String {
        let mut buf = vec![0u8; 256];
        let mut n = unsafe { host_where_am_i(buf.as_mut_ptr(), buf.len()) };
        if n > buf.len() {
            buf = vec![0u8; n];
            n = unsafe { host_where_am_i(buf.as_mut_ptr(), buf.len()) }.min(buf.len());
        }
        buf.truncate(n);
        String::from_utf8_lossy(&buf).into_owned()
    }
}

#[cfg(not(target_arch = "wasm32"))]
mod imp {
    use std::sync::OnceLock;
    use std::time::{Instant, SystemTime, UNIX_EPOCH};

    pub fn now_ms() -> f64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as f64)
            .unwrap_or(0.0)
    }
    pub fn perf_ms() -> f64 {
        static T0: OnceLock<Instant> = OnceLock::new();
        T0.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
    }
    pub fn report_panic(msg: &str) {
        eprintln!("dsp_engine panic：{msg}");
    }
    pub fn snapshot(_: &str) {}
    /// 本机（测试、命令行）同 Node：没有 location
    pub fn location() -> String {
        String::new()
    }
}

pub use imp::{location, now_ms, perf_ms, report_panic, snapshot};
