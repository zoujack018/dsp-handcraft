//! 报差用的路径：`$.legs[3].cells[0]`、`$.pos{"g3"}.x0`、`$.items{1201}`、Set 的第 i 个 `<i>`。
//! 忽略表用同样的写法，`*` 通配一段（`.*`、`[*]`、`{*}`、`<*>`）；忽略一条路径就连它下面的都不比
use crate::value::Value;
use crate::write::js_num;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Seg {
    /// 对象的键
    Key(String),
    /// 数组、类型数组的下标
    Index(usize),
    /// Map 的键（写成文字：字符串带引号，数照 JS 的写法）
    MapKey(String),
    /// Set 的第几个
    SetIdx(usize),
}

/// 忽略表里的一段：`None` 是通配
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Pat {
    Key(Option<String>),
    Index(Option<usize>),
    MapKey(Option<String>),
    SetIdx(Option<usize>),
}

/// Map 的键写成路径里的文字
pub fn map_key(v: &Value) -> String {
    match v {
        Value::Str(s) => quote(s),
        Value::Num(x) => js_num(*x),
        other => crate::write::to_text(other),
    }
}

fn quote(s: &str) -> String {
    let mut out = String::new();
    crate::write::write_str(&mut out, s);
    out
}

fn plain_key(k: &str) -> bool {
    let mut cs = k.chars();
    matches!(cs.next(), Some(c) if c.is_ascii_alphabetic() || c == '_' || c == '$')
        && cs.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '$')
}

/// 一段写成文字
pub fn seg_text(s: &Seg) -> String {
    match s {
        Seg::Key(k) if plain_key(k) => format!(".{k}"),
        Seg::Key(k) => format!("[{}]", quote(k)),
        Seg::Index(i) => format!("[{i}]"),
        Seg::MapKey(k) => format!("{{{k}}}"),
        Seg::SetIdx(i) => format!("<{i}>"),
    }
}

/// 整条路径写成文字（`$` 开头）
pub fn path_text(segs: &[Seg]) -> String {
    let mut out = String::from("$");
    for s in segs {
        out.push_str(&seg_text(s));
    }
    out
}

/// 读路径（不许通配）
pub fn parse(text: &str) -> Result<Vec<Seg>, String> {
    parse_pat(text)?
        .into_iter()
        .map(|p| match p {
            Pat::Key(Some(k)) => Ok(Seg::Key(k)),
            Pat::Index(Some(i)) => Ok(Seg::Index(i)),
            Pat::MapKey(Some(k)) => Ok(Seg::MapKey(k)),
            Pat::SetIdx(Some(i)) => Ok(Seg::SetIdx(i)),
            _ => Err(format!("路径 {text} 里不能有 *")),
        })
        .collect()
}

/// 读忽略表里的一条（可以有 `*`）
pub fn parse_pat(text: &str) -> Result<Vec<Pat>, String> {
    let bad = |why: &str| format!("路径 {text}：{why}");
    let s = text.strip_prefix('$').unwrap_or(text);
    let b = s.as_bytes();
    let mut i = 0;
    let mut out = Vec::new();
    while i < b.len() {
        match b[i] {
            b'.' => {
                let j = (i + 1..b.len())
                    .find(|&j| matches!(b[j], b'.' | b'[' | b'{' | b'<'))
                    .unwrap_or(b.len());
                let k = &s[i + 1..j];
                if k.is_empty() {
                    return Err(bad("点后面没有键"));
                }
                out.push(Pat::Key(if k == "*" { None } else { Some(k.to_string()) }));
                i = j;
            }
            b'[' => {
                if b.get(i + 1) == Some(&b'"') {
                    // ["键"]：JSON 字符串
                    let (k, used) = json_str(&s[i + 1..]).ok_or_else(|| bad("[\"…\"] 没写完"))?;
                    if b.get(i + 1 + used) != Some(&b']') {
                        return Err(bad("[\"…\"] 后面要 ]"));
                    }
                    out.push(Pat::Key(Some(k)));
                    i += used + 2;
                } else {
                    let j = s[i..]
                        .find(']')
                        .map(|j| i + j)
                        .ok_or_else(|| bad("[ 没配 ]"))?;
                    let t = &s[i + 1..j];
                    out.push(Pat::Index(if t == "*" {
                        None
                    } else {
                        Some(t.parse().map_err(|_| bad("[] 里要下标"))?)
                    }));
                    i = j + 1;
                }
            }
            b'{' => {
                let inner = &s[i + 1..];
                if inner.starts_with('"') {
                    let (k, used) = json_str(inner).ok_or_else(|| bad("{\"…\"} 没写完"))?;
                    if b.get(i + 1 + used) != Some(&b'}') {
                        return Err(bad("{\"…\"} 后面要 }"));
                    }
                    out.push(Pat::MapKey(Some(quote(&k))));
                    i += used + 2;
                } else {
                    let j = s[i..]
                        .find('}')
                        .map(|j| i + j)
                        .ok_or_else(|| bad("{ 没配 }"))?;
                    let t = &s[i + 1..j];
                    out.push(Pat::MapKey(if t == "*" {
                        None
                    } else {
                        Some(t.to_string())
                    }));
                    i = j + 1;
                }
            }
            b'<' => {
                let j = s[i..]
                    .find('>')
                    .map(|j| i + j)
                    .ok_or_else(|| bad("< 没配 >"))?;
                let t = &s[i + 1..j];
                out.push(Pat::SetIdx(if t == "*" {
                    None
                } else {
                    Some(t.parse().map_err(|_| bad("<> 里要下标"))?)
                }));
                i = j + 1;
            }
            _ => return Err(bad("每段要以 . [ { < 开头")),
        }
    }
    Ok(out)
}

/// 开头的 JSON 字符串：(内容, 占了几个字节)
fn json_str(s: &str) -> Option<(String, usize)> {
    let b = s.as_bytes();
    let mut j = 1;
    while j < b.len() {
        match b[j] {
            b'\\' => j += 2,
            b'"' => {
                return serde_json::from_str::<String>(&s[..=j])
                    .ok()
                    .map(|k| (k, j + 1))
            }
            _ => j += 1,
        }
    }
    None
}

/// 忽略表里的一条盖不盖这条路径（前缀匹配）
pub fn matches(pat: &[Pat], path: &[Seg]) -> bool {
    pat.len() <= path.len()
        && pat.iter().zip(path).all(|(p, s)| match (p, s) {
            (Pat::Key(None), Seg::Key(_))
            | (Pat::Index(None), Seg::Index(_))
            | (Pat::MapKey(None), Seg::MapKey(_))
            | (Pat::SetIdx(None), Seg::SetIdx(_)) => true,
            (Pat::Key(Some(a)), Seg::Key(b)) | (Pat::MapKey(Some(a)), Seg::MapKey(b)) => a == b,
            (Pat::Index(Some(a)), Seg::Index(b)) | (Pat::SetIdx(Some(a)), Seg::SetIdx(b)) => a == b,
            _ => false,
        })
}
