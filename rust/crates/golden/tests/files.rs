//! 拿 JS 导出的标准答案（out/rust-golden/，没有就报该跑哪个脚本）核对：每个文件读进来再写回去一字不差
use std::path::PathBuf;

/// 多线程跑 f（文件多、调试版慢）
fn each_file(files: &[PathBuf], f: impl Fn(&PathBuf) + Sync) {
    let n = std::thread::available_parallelism()
        .map_or(4, |n| n.get())
        .min(8);
    let chunk = files.len().div_ceil(n).max(1);
    std::thread::scope(|s| {
        for part in files.chunks(chunk) {
            let f = &f;
            s.spawn(move || part.iter().for_each(f));
        }
    });
}

/// route 那份标准答案的每个文件（别的导出脚本的目录各自的测试管）
#[test]
fn every_file_roundtrips_as_text() {
    let files = golden::json_files(&golden::route::dir()); // 没有就报该跑哪个脚本
    assert!(!files.is_empty());
    let bytes = std::sync::atomic::AtomicUsize::new(0);
    each_file(&files, |p| {
        let text = std::fs::read_to_string(p).unwrap();
        let v = golden::parse(&text).unwrap_or_else(|e| panic!("{}：{e}", p.display()));
        let back = golden::to_text(&v);
        if back != text {
            let k = back
                .bytes()
                .zip(text.bytes())
                .take_while(|(a, b)| a == b)
                .count();
            let from = text.floor_char_boundary(k.saturating_sub(60));
            panic!(
                "{} 写回去不一样，第 {k} 字节起\n  文件 …{}\n  写回 …{}",
                p.display(),
                &text[from..text.ceil_char_boundary((k + 60).min(text.len()))],
                &back[back.floor_char_boundary(from)
                    ..back.ceil_char_boundary((k + 60).min(back.len()))]
            );
        }
        bytes.fetch_add(text.len(), std::sync::atomic::Ordering::Relaxed);
    });
    eprintln!(
        "{} 个文件、{:.1} MB 读进来再写回去一字不差",
        files.len(),
        bytes.into_inner() as f64 / 1e6
    );
}

/// 样本线的哈希和 bench.mjs 开头写的一样（导出脚本自己也查过，这里防清单被手改）
#[test]
fn manifest_hashes_match_bench() {
    let cases = golden::route::cases();
    let main: Vec<_> = cases.iter().filter(|c| !c.extra).collect();
    assert_eq!(main.len(), 7, "样本线应该有 7 条");
    for c in main {
        assert_eq!(c.bench_hash.as_deref(), Some(c.hash.as_str()), "{}", c.name);
        assert_eq!(c.states_total, 600, "{}", c.name);
        assert!(
            c.dumped > 0 && c.route_files().len() == c.dumped,
            "{}",
            c.name
        );
    }
}
