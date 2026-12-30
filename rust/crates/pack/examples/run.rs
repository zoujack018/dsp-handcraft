//! run <活的夹子> <交到哪>：夹子里每份 packJob 装一回，写 { W, … }，报毫秒
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let mut files: Vec<_> = std::fs::read_dir(&a[1])
        .unwrap()
        .map(|e| e.unwrap().path())
        .collect();
    files.sort();
    let mut all = 0.0;
    for f in files {
        let job = pack::Job::from_v(&golden::parse(&std::fs::read_to_string(&f).unwrap()).unwrap())
            .unwrap();
        let t = std::time::Instant::now();
        let out = pack::pack(&job);
        let ms = t.elapsed().as_secs_f64() * 1e3;
        all += ms;
        let text = out.map_or("null".into(), |p| golden::to_text(&p.to_v()));
        std::fs::write(
            std::path::Path::new(&a[2]).join(f.file_name().unwrap()),
            text,
        )
        .unwrap();
        println!("{} {ms:.0}", f.file_name().unwrap().to_string_lossy());
    }
    println!("合计 {all:.0}");
}
