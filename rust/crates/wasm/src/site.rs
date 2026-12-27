//! 引擎在哪些地方跑（用户 2026/12/11 定的：Rust 引擎按 rust/LICENSE 只许在作者自己的网站上用）。地址由 JS 在建引擎时交进来
//! （host.rs 的 location：这个线程的 location.href，Node 里没有是空的），这里判，判不过的活一律不跑（lib.rs 的 RunError::Host，
//! dsp_run 返回 3），JS 那头照 JS 跑、按「host」记一次退回。能跑的：
//! - dspbp.com、www.dspbp.com；
//! - 本机：localhost、127.0.0.1、[::1]、*.localhost；file: 页面；
//! - Cloudflare Pages 的预览：dspbp.pages.dev 和 *.dspbp.pages.dev；
//! - Node（没有 location）。
//!
//! DSQ 嵌的页面（dsq.svlik.com）不跑，照旧用 JS（用户：只在自己的网站上）。
//!
//! 帮手线程是 blob: 地址（blob:https://dspbp.com/…），去掉 blob: 看里面那个。blob:null（file: 页面或者沙箱里的页面开的线程，分不出来）不跑。

/// 地址能不能跑引擎
pub fn allowed(href: &str) -> bool {
    let href = href.trim();
    if href.is_empty() {
        return true; // Node：没有 location
    }
    let inner = strip_ci(href, "blob:").unwrap_or(href);
    if strip_ci(inner, "file:").is_some() {
        return true;
    }
    let Some(rest) = strip_ci(inner, "https://").or_else(|| strip_ci(inner, "http://")) else {
        return false;
    };
    let authority = rest.split(['/', '\\', '?', '#']).next().unwrap_or("");
    let host_port = authority.rsplit('@').next().unwrap_or(""); // 去掉 user:pass@
    let host = if host_port.starts_with('[') {
        match host_port.find(']') {
            Some(i) => &host_port[..=i],
            None => return false,
        }
    } else {
        host_port.split(':').next().unwrap_or("")
    };
    let host = host.to_ascii_lowercase();
    let host = host.strip_suffix('.').unwrap_or(&host);
    matches!(
        host,
        "dspbp.com" | "www.dspbp.com" | "localhost" | "127.0.0.1" | "[::1]" | "dspbp.pages.dev"
    ) || host.ends_with(".localhost")
        || host.ends_with(".dspbp.pages.dev")
}

/// 不分大小写地去掉开头的 prefix（只比 ASCII）
fn strip_ci<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    let head = s.get(..prefix.len())?;
    head.eq_ignore_ascii_case(prefix)
        .then(|| &s[prefix.len()..])
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn allowed_sites() {
        for href in [
            "",
            "https://dspbp.com/",
            "https://dspbp.com/en/generator.html?engine=rust",
            "https://www.dspbp.com/ja/",
            "HTTPS://DSPBP.COM/",
            "https://dspbp.com./",
            "blob:https://dspbp.com/2b6e0f1c-6a58-4d2b-9d3a-0a1b2c3d4e5f",
            "blob:https://www.dspbp.com/2b6e0f1c",
            "http://localhost:5173/generator.html",
            "blob:http://localhost:5173/abc",
            "http://127.0.0.1:8080/",
            "http://[::1]:5173/",
            "http://app.localhost/",
            "file:///srv/dsp/web/dist/generator.html",
            "https://dspbp.pages.dev/",
            "https://3f2a9c1b.dspbp.pages.dev/generator.html",
            "blob:https://3f2a9c1b.dspbp.pages.dev/abc",
            "https://evil.example@dspbp.com/",
        ] {
            assert!(allowed(href), "该跑：{href:?}");
        }
    }

    #[test]
    fn refused_sites() {
        for href in [
            "https://example.com/",
            "https://dspbp.com.evil.example/",
            "https://notdspbp.com/",
            "https://evil.example/?u=https://dspbp.com/",
            "https://evil.example/#dspbp.com",
            "https://dspbp.com@evil.example/",
            "https://dspbp.pages.dev.evil.example/",
            "https://other-project.pages.dev/",
            "https://xdspbp.pages.dev/",
            "https://svlik.com/",
            "https://dsq.svlik.com/dsqnew/generator.html",
            "blob:https://dsq.svlik.com/abc",
            "https://127.0.0.1.evil.example/",
            "http://localhost.evil.example/",
            "blob:null/2b6e0f1c",
            "data:text/html,hello",
            "about:blank",
            "ftp://dspbp.com/",
            "https://[::2]/",
            "https://[::1/",
        ] {
            assert!(!allowed(href), "不该跑：{href:?}");
        }
    }
}
