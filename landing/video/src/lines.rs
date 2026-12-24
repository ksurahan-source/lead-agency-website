//! 첫마디 쓰기의 판단: 무엇을 받을지(read), 어디까지 따라갈지(hop), 페이지에서 무엇을 읽을지(facts),
//! 모델에게 무엇을 시킬지(prompt), 그 답에서 무엇을 보여 줄지(judge), 하루 몇 번까지 쓸지(admit).
//! 페이지를 가져오고 모델을 부르는 일은 밖에서 한다.
use crate::order::{clean, untracked};
use serde_json::{Value, json};
use std::collections::HashSet;

/// 하루 전체 횟수. 한 번에 약 1원이라 다 써도 하루 천 원을 넘지 않는다.
const DAY_MOST: i64 = 600;
const WORDS_MOST: usize = 600;
const FACTS_MOST: usize = 2500;
/// 이보다 짧은 설명으로는 지어낼 수밖에 없다.
const WORDS_LEAST: usize = 10;
const PAGE_LEAST: usize = 40;
const WAYS: [&str; 3] = ["뒤집기", "장면", "질문"];

fn no(status: u16, code: &str, say: &str) -> Value { json!({"status":status,"error":{"code":code,"say":say}}) }
fn words_please() -> Value { no(422, "words", "그 페이지는 저희가 읽을 수 없었어요. 무엇을 파시는지 한 줄로 적어 주시면 그걸로 써 드릴게요.") }

pub fn handle(q: &Value) -> Value {
    let text = |k: &str| q[k].as_str().unwrap_or_default();
    match text("op") {
        "lines_read" => read(q),
        "lines_hop" => json!({"ok": address(text("url")).is_some()}),
        "lines_facts" => facts(text("html"), text("words")),
        "lines_prompt" => prompt(text("facts")),
        "lines_judge" => judge(q),
        "lines_admit" => if q["today"].as_i64().unwrap_or(0) < DAY_MOST { json!({"ok":true}) } else { no(429, "full", "오늘은 많은 분이 써 보셔서 여기까지예요. 아래 예시를 보시거나, 바로 맡겨 주시면 대본부터 보여 드릴게요.") },
        _ => no(400, "bad", "다시 한번 눌러 주세요."),
    }
}

// 받기
fn read(q: &Value) -> Value {
    let host = q["host"].as_str().unwrap_or_default();
    let from = q["origin"].as_str().and_then(|o| o.split_once("://")).map(|o| o.1);
    if host.is_empty() || from != Some(host) { return no(403, "bad", "히옵 홈페이지에서 다시 눌러 주세요."); }
    let body = q["body"].as_str().and_then(|s| serde_json::from_str::<Value>(s).ok()).unwrap_or_default();
    let what = untracked(&clean(body["what"].as_str().unwrap_or_default()));
    if what.is_empty() { return no(400, "empty", "제품 주소를 붙여 넣거나, 무엇을 파시는지 한 줄로 적어 주세요."); }
    if what.chars().count() > WORDS_MOST { return no(400, "long", "글이 조금 길어요. 주소 하나나 한두 문장만 적어 주세요."); }
    let mut url = None; let mut rest = vec![];
    for word in what.split(' ') {
        match address(word).filter(|_| url.is_none()) { Some(found) => url = Some(found), None => rest.push(word) }
    }
    let words = rest.join(" ");
    if let Some(url) = url { return json!({"url":url,"words":words}); }
    if what.contains("://") { return no(400, "address", "열 수 없는 주소예요. 누구나 볼 수 있는 제품이나 가게 주소를 넣어 주세요."); }
    if letters(&words) < WORDS_LEAST { return no(400, "more", "조금만 더 적어 주세요. 예: 부천에서 손만두를 팔아요. 새벽에 피를 직접 밀어요."); }
    json!({"facts":words})
}
/// 누구나 볼 수 있는 웹 주소만 돌려준다. 숫자 주소, 내부 이름, 다른 문(포트), 계정이 든 주소는 열지 않는다.
fn address(word: &str) -> Option<String> {
    let word = word.trim_matches(|c: char| matches!(c, '(' | ')' | '<' | '>' | '"' | '\'' | ','));
    let (scheme, rest) = match word.split_once("://") { Some((s, r)) if s.eq_ignore_ascii_case("http") => ("http", r), Some((s, r)) if s.eq_ignore_ascii_case("https") => ("https", r), Some(_) => return None, None => ("https", word) };
    let host = rest.split(['/', '?', '#']).next()?;
    let labels: Vec<&str> = host.split('.').collect();
    let named = |l: &str| !l.is_empty() && l.len() < 64 && !l.starts_with('-') && !l.ends_with('-') && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || ('가'..='힣').contains(&c));
    let top = labels.last()?;
    let public = labels.len() > 1 && host.len() < 254 && labels.iter().all(|l| named(l)) && top.chars().count() > 1 && (top.starts_with("xn--") || top.chars().all(|c| c.is_ascii_alphabetic()) || matches!(*top, "한국" | "닷컴" | "닷넷"))
        && !matches!(top.to_ascii_lowercase().as_str(), "local" | "localhost" | "internal" | "intranet" | "lan" | "home" | "corp" | "arpa" | "onion" | "test" | "invalid");
    public.then(|| format!("{scheme}://{rest}"))
}
fn letters(s: &str) -> usize { s.chars().filter(|c| c.is_alphanumeric()).count() }

// 페이지 읽기
fn facts(html: &str, words: &str) -> Value {
    let page = Page::read(html);
    let mut lines: Vec<String> = vec![]; let mut seen = HashSet::new();
    for part in std::iter::once(clean(words)).chain([page.title.clone()]).chain(page.said).chain(page.body) {
        if part.chars().count() > 3 && seen.insert(part.clone()) { lines.push(part); }
    }
    let all: String = lines.join("\n").chars().take(FACTS_MOST).collect();
    let hangul = all.chars().filter(|c| ('가'..='힣').contains(c)).count();
    let shut = ["에러", "오류", "just a moment", "access denied", "접근이 제한", "접속이 불가", "로그인이 필요", "페이지를 찾을 수 없", "404 not found", "captcha", "로봇이 아닙니다"];
    let head: String = lines.iter().take(4).cloned().collect::<Vec<_>>().join(" ").to_lowercase();
    if letters(words) >= WORDS_LEAST && (hangul < PAGE_LEAST || shut.iter().any(|s| head.contains(s))) { return json!({"facts":clean(words),"title":""}); }
    if hangul < PAGE_LEAST || shut.iter().any(|s| head.contains(s)) { return words_please(); }
    json!({"facts":all,"title":page.title.chars().take(40).collect::<String>()})
}
#[derive(Default)]
struct Page { title: String, said: Vec<String>, body: Vec<String> }
impl Page {
    fn read(html: &str) -> Self {
        let mut page = Self::default(); let low = html.to_ascii_lowercase(); let mut at = 0; let mut text = String::new();
        while let Some(open) = html[at..].find('<').map(|i| at + i) {
            text.push_str(&html[at..open]);
            if low[open..].starts_with("<!--") { at = low[open..].find("-->").map_or(html.len(), |i| open + i + 3); continue; }
            let Some(end) = tag_end(html, open) else { at = html.len(); break };
            let tag = &html[open + 1..end]; let name: String = low[open + 1..end].chars().take_while(char::is_ascii_alphanumeric).collect();
            at = end + 1;
            match name.as_str() {
                "script" | "style" | "noscript" | "svg" | "nav" | "footer" | "select" | "template" | "iframe" | "title" | "button" => {
                    let close = low[at..].find(&format!("</{name}")).map_or(html.len(), |i| at + i); let inside = &html[at..close];
                    if name == "title" && page.title.is_empty() { page.title = plain(inside).chars().take(120).collect(); }
                    if name == "script" && attribute(tag, "type").is_some_and(|t| t.eq_ignore_ascii_case("application/ld+json")) && let Ok(v) = serde_json::from_str::<Value>(inside.trim()) { tell(&v, &mut page.said, 0); }
                    at = close;
                }
                "meta" => {
                    let key = attribute(tag, "property").or_else(|| attribute(tag, "name")).unwrap_or_default().to_ascii_lowercase();
                    if matches!(key.as_str(), "og:title" | "og:description" | "description" | "product:brand") && let Some(c) = attribute(tag, "content") { page.said.push(plain(&c).chars().take(400).collect()); }
                }
                "a" | "b" | "strong" | "em" | "i" | "span" | "font" | "u" | "mark" | "" => {}
                _ => text.push('\n'),
            }
        }
        text.push_str(&html[at.min(html.len())..]);
        // 짧은 토막은 대개 메뉴와 단추다.
        page.body = text.split('\n').map(plain).filter(|l| letters(l) > 7).collect();
        page
    }
}
/// 따옴표 안의 >는 태그의 끝이 아니다.
fn tag_end(html: &str, open: usize) -> Option<usize> {
    let mut quote = None;
    for (i, c) in html[open..].char_indices().take(20_000) { match (quote, c) { (None, '>') => return Some(open + i), (None, '"' | '\'') => quote = Some(c), (Some(q), c) if q == c => quote = None, _ => {} } }
    html[open..].find('>').map(|i| open + i)
}
fn attribute(tag: &str, name: &str) -> Option<String> {
    let low = tag.to_ascii_lowercase(); let mut from = 0;
    while let Some(i) = low[from..].find(name).map(|i| from + i) {
        from = i + name.len();
        if !low[..i].ends_with(|c: char| c.is_whitespace() || c == '"' || c == '\'') { continue; }
        let Some(rest) = tag[from..].trim_start().strip_prefix('=').map(str::trim_start) else { continue };
        return Some(match rest.chars().next() { Some(q @ ('"' | '\'')) => rest[1..].split(q).next().unwrap_or_default().into(), _ => rest.split_whitespace().next().unwrap_or_default().into() });
    }
    None
}
/// 가게가 검색 엔진에 직접 적어 둔 설명
fn tell(v: &Value, out: &mut Vec<String>, deep: usize) {
    if deep > 5 || out.len() > 12 { return; }
    match v {
        Value::Array(a) => for x in a { tell(x, out, deep + 1); },
        Value::Object(o) => {
            if o.contains_key("@type") { for k in ["name", "description"] { if let Some(s) = o.get(k).and_then(Value::as_str) { out.push(plain(s).chars().take(400).collect()); } } }
            for k in ["@graph", "mainEntity", "itemListElement", "item"] { if let Some(x) = o.get(k) { tell(x, out, deep + 1); } }
        }
        _ => {}
    }
}
fn plain(s: &str) -> String {
    let mut out = String::new(); let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]); rest = &rest[i..];
        let Some(end) = rest.char_indices().take(10).find(|c| c.1 == ';').map(|c| c.0) else { out.push('&'); rest = &rest[1..]; continue };
        let name = &rest[1..end];
        let c = match name { "amp" => Some('&'), "lt" => Some('<'), "gt" => Some('>'), "quot" => Some('"'), "apos" => Some('\''), "nbsp" => Some(' '), "middot" => Some('·'), "hellip" => Some('…'),
            _ => name.strip_prefix('#').and_then(|n| n.strip_prefix(['x', 'X']).map_or_else(|| n.parse().ok(), |h| u32::from_str_radix(h, 16).ok())).and_then(char::from_u32) };
        if let Some(c) = c { out.push(c); }
        rest = &rest[end + 1..];
    }
    out.push_str(rest);
    // 두 번 싸인 태그가 풀려 나와도 자료의 울타리를 닫지 못한다.
    clean(&out).replace(['<', '>'], " ")
}

// 모델에게 시키기
const ASK: &str = include_str!("ask.txt");
fn prompt(facts: &str) -> Value {
    let facts = facts.replace(['<', '>'], " ");
    json!({"messages":[{"role":"system","content":ASK},{"role":"user","content":format!("<자료>\n{facts}\n</자료>")}],"max_tokens":900,"temperature":0.8})
}

// 답 고르기
/// 근거가 있어도 이 자리에서 대신 말하지 않는 말
const NEVER: [&str; 34] = ["최고", "최상", "최초", "최저", "유일", "완벽", "1위", "일등", "1등", "넘버원", "프리미엄", "혁신", "기적", "보장", "100%", "효능", "효과", "치료", "완치", "예방", "개선", "부작용", "통증", "질병", "다이어트", "살이 빠", "살 빠", "체중", "미백", "수백", "수천", "수만", "만 명", "http"];
/// 자료에 그 말이 있을 때만 쓰는 말
const ONLY_SAID: [&str; 22] = ["무료", "할인", "세일", "공짜", "후기", "리뷰", "평점", "별점", "특허", "인증", "국내산", "수입", "유기농", "무첨가", "천연", "당일", "수제", "전통", "원조", "환불", "배송", "단골"];
const EXAMPLES: [&str; 3] = ["딸기잼 고를 때, 딸기 그림부터 보지 마세요", "빵은 다 먹었는데 잼만 남은 적 있으시죠", "이 잼, 딸기가 몇 번째로 적혀 있을까요"];
fn bare(s: &str) -> String { s.chars().filter(|c| c.is_alphanumeric()).collect() }
fn numbers(s: &str) -> HashSet<String> {
    let s: Vec<char> = s.chars().collect(); let mut out = HashSet::new(); let mut run = String::new();
    for (i, c) in s.iter().enumerate() {
        if c.is_ascii_digit() || (matches!(c, '.' | ',') && !run.is_empty() && s.get(i + 1).is_some_and(char::is_ascii_digit)) { if *c != ',' { run.push(*c); } } else if !run.is_empty() { out.insert(std::mem::take(&mut run)); }
    }
    if !run.is_empty() { out.insert(run); }
    out
}
/// 자료에 나온 말의 앞 두 글자. 어느 가게에나 있는 말은 뺀다.
fn roots(facts: &str) -> HashSet<String> {
    facts.split(|c: char| !c.is_alphanumeric()).filter(|w| w.chars().count() > 1 && !w.ends_with("니다") && !w.ends_with("세요")).map(|w| w.chars().take(2).collect()).filter(|r: &String| !["있는", "있어", "하는", "합니", "됩니", "우리", "저희", "제품", "상품", "가게", "구매", "주문", "오늘", "지금"].contains(&r.as_str())).collect()
}
fn sound(s: &str, least: usize, most: usize) -> bool {
    let n = s.chars().count(); let hangul = s.chars().filter(|c| ('가'..='힣').contains(c)).count();
    (least..=most).contains(&n) && hangul * 10 >= letters(s) * 6 && s.chars().all(|c| c.is_ascii_alphanumeric() || ('가'..='힣').contains(&c) || " .,?~'\"%()-·:/".contains(c)) && !NEVER.iter().any(|w| s.contains(w))
}
fn one(v: &Value, facts: &str, roots: &HashSet<String>, numbers_said: &HashSet<String>) -> Option<[String; 3]> {
    let part = |k: &str| clean(v[k].as_str().unwrap_or_default()).replace(['“', '”'], "\"").replace(['‘', '’'], "'");
    let [hook, feel, answer] = ["hook", "feel", "answer"].map(part); let all = format!("{hook} {feel} {answer}");
    let fine = sound(&hook, 5, 36) && sound(&feel, 6, 60) && sound(&answer, 8, 64)
        && numbers(&all).is_subset(numbers_said)
        && ONLY_SAID.iter().all(|w| !all.contains(w) || facts.contains(w))
        && roots.iter().any(|r| hook.contains(r.as_str()) || answer.contains(r.as_str()))
        && EXAMPLES.iter().all(|e| bare(e) != bare(&hook));
    fine.then_some([hook, feel, answer])
}
fn answer(raw: &str) -> Value { raw.find('{').zip(raw.rfind('}')).filter(|(a, b)| a < b).and_then(|(a, b)| serde_json::from_str(&raw[a..=b]).ok()).unwrap_or_default() }
fn judge(q: &Value) -> Value {
    let facts = q["facts"].as_str().unwrap_or_default(); let (roots, said) = (roots(facts), numbers(facts));
    let tries: Vec<Value> = ["raw", "more"].iter().filter_map(|k| q[*k].as_str()).map(answer).collect();
    let mut hooks = HashSet::new();
    let lines: Vec<Value> = WAYS.iter().enumerate().filter_map(|(i, way)| tries.iter().find_map(|t| { let [hook, feel, answer] = one(&t["lines"][i], facts, &roots, &said)?; hooks.insert(bare(&hook)).then(|| json!({"way":way,"hook":hook,"feel":feel,"answer":answer})) })).collect();
    let last = q["last"] == json!(true);
    if lines.len() < 3 && !last { return json!({"again":true,"lines":lines,"name":name(&tries, &roots)}); }
    if lines.len() < 2 { return no(422, "words", "자료가 모자라 지어내지 않고는 쓰기 어려웠어요. 무엇이 다른 제품인지 한 줄만 더 적어 주세요."); }
    json!({"name":name(&tries, &roots),"lines":lines})
}
fn name(tries: &[Value], roots: &HashSet<String>) -> String {
    tries.iter().filter_map(|t| t["name"].as_str()).map(clean).find(|n| sound(n, 2, 14) && roots.iter().any(|r| n.contains(r.as_str()))).unwrap_or_else(|| "내 제품".into())
}
