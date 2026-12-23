//! 페이지 만들기: page <틀> <값> draft|publish. 채운 페이지를 밖으로 쓴다.
use hiob_video::{offer::Offer, page::{Mode, fill}};
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let run = || -> Result<String, String> {
        let [t, v, m] = a.as_slice() else { return Err("쓰기: page <틀> <값> draft|publish".into()) };
        let read = |p: &str| std::fs::read_to_string(p).map_err(|e| format!("{p}: {e}"));
        let mode = match m.as_str() { "draft" => Mode::Draft, "publish" => Mode::Publish, _ => return Err("draft 또는 publish".into()) };
        fill(&read(t)?, &serde_json::from_str::<Offer>(&read(v)?).map_err(|e| e.to_string())?, mode)
    };
    match run() { Ok(h) => print!("{h}"), Err(e) => { eprintln!("{e}"); std::process::exit(1) } }
}
