//! 틀의 빈칸을 값으로 채운다.
use crate::offer::{Offer, full, times, won};
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Mode { Draft, Publish }
/// 홈의 업종별 예시 대본
pub const EXAMPLES: &str = include_str!("../../home/examples.json");
fn examples() -> serde_json::Value { serde_json::from_str(EXAMPLES).unwrap_or_default() }
fn escape(s: &str) -> String { s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;").replace('"', "&quot;") }
fn value(name: &str, o: &Offer, mode: Mode) -> Option<String> {
    let f = &o.first;
    Some(match name {
        "kinds" => examples().as_array().into_iter().flatten().map(|e| format!("<button type=\"button\" aria-pressed=\"false\">{}</button>", escape(e["kind"].as_str().unwrap_or_default()))).collect(),
        "examples" => examples().to_string().replace('<', "\\u003c"),
        "price" => f.won.to_string(),
        "won" => won(f.won), "times" => times(f.times), "seconds" => f.seconds.to_string(), "days" => f.days.to_string(), "edits" => times(f.edits), "months" => f.months.to_string(), "pay" => escape(&f.pay), "reply" => escape(&f.reply),
        "next" => o.packs.iter().min_by_key(|p| p.won).map_or_else(String::new, |p| format!("{}편에 {}", p.films, won(p.won))),
        "packs" => o.packs.iter().map(|p| format!("<li><b>{}</b><span class=\"sum\">{}</span><span><strong>완성 영상 {}편.</strong> {}</span></li>", escape(&p.name), full(p.won), p.films, escape(&p.what))).collect(),
        "robots" if mode == Mode::Draft => "<meta name=\"robots\" content=\"noindex\">".into(),
        "draft" if mode == Mode::Draft => format!("<p class=\"draft\">시안입니다. 정하지 않은 값: {}</p>", if o.undecided.is_empty() { "없음".into() } else { o.open().join(", ") }),
        "robots" | "draft" => String::new(),
        "consult" => o.consult.as_ref().map_or_else(String::new, |u| format!("<p>궁금한 것은 새벽에도 물어보세요. <a href=\"{}\">AI 상담원</a>이 바로 답합니다.</p>", escape(u))),
        _ => return None,
    })
}
pub fn fill(template: &str, o: &Offer, mode: Mode) -> Result<String, String> {
    o.check()?;
    if mode == Mode::Publish && !o.undecided.is_empty() { return Err(format!("대표가 정하지 않은 값이 있어 공개용으로 만들지 않습니다: {}", o.open().join(", "))); }
    let mut parts = template.split("{{"); let mut out = parts.next().unwrap_or_default().to_string();
    for part in parts { let (name, rest) = part.split_once("}}").ok_or("닫히지 않은 빈칸")?; out += &value(name, o, mode).ok_or_else(|| format!("모르는 빈칸: {name}"))?; out += rest; }
    Ok(out)
}
