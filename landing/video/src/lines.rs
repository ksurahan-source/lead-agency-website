//! 첫마디 쓰기의 판단: 무엇을 받을지(read), 어디까지 따라갈지(hop), 페이지에서 무엇을 읽을지(facts),
//! 모델에게 무엇을 시킬지(prompt), 그 답에서 무엇을 보여 줄지(judge), 하루 몇 번까지 쓸지(admit).
//! 페이지를 가져오고 모델을 부르는 일은 밖에서 한다.
use crate::order::{clean, untracked};
use serde_json::{Value, json};
use std::collections::HashSet;

/// 하루 전체 횟수. 한 번에 약 1원이라 다 써도 하루 천 원을 넘지 않는다.
const DAY_MOST: i64 = 600;
/// 페이지 읽기는 돈이 들지 않지만 끝없이 심부름시키지는 못하게 한다.
const LOOK_MOST: i64 = 3000;
const WORDS_MOST: usize = 600;
const FACTS_MOST: usize = 2500;
/// 이보다 짧은 설명으로는 지어낼 수밖에 없다.
// 진짜 모델로 재 보니 6자 이하(제품 이름만)는 없는 사실을 지어냈다
const WORDS_LEAST: usize = 7;
const PAGE_LEAST: usize = 40;
const TURNS: i64 = 2;
const WAYS: [&str; 3] = ["거꾸로 말하기", "장면 떠올리기", "질문 던지기"];

fn no(status: u16, code: &str, say: &str) -> Value { json!({"status":status,"error":{"code":code,"say":say}}) }
/// 다른 서비스가 읽지 못하게 막아 두는 곳. 이름을 말해 주면 사장님이 자기 잘못으로 여기지 않는다.
const SHUT: [(&str, &str); 6] = [("naver.com", "네이버는"), ("coupang.com", "쿠팡은"), ("instagram.com", "인스타그램은"), ("facebook.com", "페이스북은"), ("kakao.com", "카카오는"), ("oliveyoung.co.kr", "올리브영은")];
fn words_please(url: &str) -> Value {
    let host = url.split("://").nth(1).unwrap_or_default().split(['/', '?', '#']).next().unwrap_or_default().to_ascii_lowercase();
    let who = SHUT.iter().find(|(h, _)| host.strip_suffix(h).is_some_and(|r| r.is_empty() || r.ends_with('.'))).map_or("그 페이지는 저희가 읽을 수 없었어요.".to_string(), |(_, n)| format!("{n} 다른 서비스가 페이지를 읽지 못하게 막아 둡니다."));
    no(422, "words", &format!("{who} 무엇을 파시는지 한 줄만 이어서 적어 주세요. 그 말로 써 드리고, 주소는 맡기실 때 저희가 직접 봅니다."))
}

pub fn handle(q: &Value) -> Value {
    let text = |k: &str| q[k].as_str().unwrap_or_default();
    match text("op") {
        "lines_read" => read(q),
        "lines_hop" => json!({"ok": address(text("url")).is_some()}),
        "lines_facts" => facts(text("html"), text("words"), text("url")),
        "lines_prompt" => prompt(text("facts"), q["turn"].as_i64().unwrap_or(0)),
        "lines_part" => part(text("facts"), text("raw")),
        "lines_judge" => judge(q),
        "lines_admit" => if q["today"].as_i64().unwrap_or(0) < (if text("what") == "looked" { LOOK_MOST } else { DAY_MOST }) { json!({"ok":true}) } else { no(429, "full", "오늘은 많은 분이 써 보셔서 여기까지예요. 아래 예시를 보시거나, 바로 맡겨 주시면 대본부터 보여 드릴게요.") },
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
    if what.is_empty() { return no(400, "empty", "무엇을 파시는지 한 줄로 적어 주세요. 예: 부천에서 손만두를 팔아요. 새벽에 피를 직접 밀어요."); }
    if what.chars().count() > WORDS_MOST { return no(400, "long", "글이 조금 길어요. 주소 하나나 한두 문장만 적어 주세요."); }
    let mut url = None; let mut rest = vec![];
    for word in what.split(' ') {
        match address(word).filter(|_| url.is_none()) { Some(found) => url = Some(found), None => rest.push(word) }
    }
    let words = rest.join(" ");
    // 다시 써 보기는 두 번까지
    let turn = body["turn"].as_i64().unwrap_or(0).clamp(0, TURNS);
    if let Some(url) = url { return json!({"url":url,"words":words,"turn":turn}); }
    if what.contains("://") { return no(400, "address", "열 수 없는 주소예요. 누구나 볼 수 있는 제품이나 가게 주소를 넣어 주세요."); }
    if letters(&words) < WORDS_LEAST { return no(400, "more", "조금만 더 적어 주세요. 다른 집과 다른 점 하나면 됩니다. 예: 새벽에 피를 직접 밀어요."); }
    json!({"facts":words,"turn":turn})
}
const TOPS: [&str; 26] = ["kr", "com", "net", "org", "shop", "store", "io", "co", "me", "biz", "info", "site", "online", "app", "ai", "cafe", "xyz", "link", "page", "jp", "tv", "한국", "닷컴", "닷넷", "asia", "life"];
/// 말 속에서 누구나 볼 수 있는 웹 주소만 골라낸다. 숫자 주소, 내부 이름, 다른 문(포트), 계정이 든 주소는 열지 않는다.
fn address(word: &str) -> Option<String> {
    let low = word.to_ascii_lowercase();
    let (scheme, rest) = match low.find("://") {
        Some(at) if low[..at].ends_with("https") => ("https", &word[at + 3..]),
        Some(at) if low[..at].ends_with("http") => ("http", &word[at + 3..]),
        Some(_) => return None,
        None => ("", word.trim_start_matches(|c: char| !c.is_alphanumeric())),
    };
    let cut = rest.find(['/', '?', '#', '(', ',']).unwrap_or(rest.len());
    let (host, path) = rest.split_at(cut); let path = if path.starts_with(['(', ',']) { "" } else { path };
    // "저희는jam.co.kr"의 앞말을 뗀다.
    let host = if scheme.is_empty() { let first = host.split('.').next().unwrap_or_default(); first.find(|c: char| c.is_ascii_alphanumeric()).filter(|i| *i > 0).map_or(host, |i| &host[i..]) } else { host };
    let mut host = host.trim_end_matches(|c: char| !c.is_alphanumeric() && !matches!(c, ']' | ':' | '@'));
    // "jam.co.kr에서"의 조사를 뗀다.
    if let Some(dot) = host.rfind('.') { let top = &host[dot + 1..]; if top.starts_with(|c: char| c.is_ascii_alphabetic()) { host = &host[..dot + 1 + top.find(|c: char| !c.is_ascii() ).unwrap_or(top.len())]; } }
    let path = path.trim_end_matches(['.', ',', ')', '"', '\'', '>', '”']);
    let path = ["에서", "으로", "에", "로"].iter().find_map(|p| path.strip_suffix(p).filter(|r| r.ends_with(|c: char| c.is_ascii_alphanumeric() || c == '/'))).unwrap_or(path);
    let labels: Vec<&str> = host.split('.').collect();
    let named = |l: &str| !l.is_empty() && l.len() < 64 && !l.starts_with('-') && !l.ends_with('-') && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || ('가'..='힣').contains(&c));
    let top = labels.last()?.to_ascii_lowercase();
    let public = labels.len() > 1 && host.len() < 254 && labels.iter().all(|l| named(l)) && top.chars().count() > 1
        && if scheme.is_empty() { TOPS.contains(&top.as_str()) } else { top.starts_with("xn--") || top.chars().all(|c| c.is_ascii_alphabetic()) || TOPS.contains(&top.as_str()) }
        && !matches!(top.as_str(), "local" | "localhost" | "internal" | "intranet" | "lan" | "home" | "corp" | "arpa" | "onion" | "test" | "invalid")
        && !["nip.io", "sslip.io", "xip.io", "localtest.me", "lvh.me"].iter().any(|t| host.to_ascii_lowercase().ends_with(t));
    public.then(|| format!("{}://{host}{path}", if scheme.is_empty() { "https" } else { scheme }))
}
fn letters(s: &str) -> usize { s.chars().filter(|c| c.is_alphanumeric()).count() }

// 페이지 읽기
fn facts(html: &str, words: &str, url: &str) -> Value {
    let page = Page::read(html);
    let mut lines: Vec<String> = vec![]; let mut seen = HashSet::new();
    for part in std::iter::once(clean(words)).chain([page.title.clone()]).chain(page.said).chain(page.body) {
        if part.chars().count() > 3 && seen.insert(part.clone()) { lines.push(part); }
    }
    let all: String = lines.join("\n").chars().take(FACTS_MOST).collect();
    let hangul = all.chars().filter(|c| ('가'..='힣').contains(c)).count();
    let shut = ["에러페이지", "시스템오류", "시스템 오류", "오류가 발생", "에러가 발생", "just a moment", "access denied", "접근이 제한", "접속이 불가", "로그인이 필요", "페이지를 찾을 수 없", "존재하지 않는 페이지", "404 not found", "captcha", "로봇이 아닙니다", "보안문자", "임시 보호", "human visitor"];
    let head: String = lines.iter().take(4).cloned().collect::<Vec<_>>().join(" ").to_lowercase();
    if letters(words) >= WORDS_LEAST && (hangul < PAGE_LEAST || shut.iter().any(|s| head.contains(s))) { return json!({"facts":clean(words),"title":""}); }
    if hangul < PAGE_LEAST || shut.iter().any(|s| head.contains(s)) { return words_please(url); }
    json!({"facts":all,"title":page.title.chars().take(40).collect::<String>()})
}
#[derive(Default)]
struct Page { title: String, said: Vec<String>, body: Vec<String> }
impl Page {
    fn read(html: &str) -> Self {
        let mut page = Self::default(); let low = html.to_ascii_lowercase(); let mut at = 0; let mut text = String::new(); let mut open_ended: HashSet<String> = HashSet::new();
        while let Some(open) = html[at..].find('<').map(|i| at + i) {
            text.push_str(&html[at..open]);
            if low[open..].starts_with("<!--") { at = low[open..].find("-->").map_or(html.len(), |i| open + i + 3); continue; }
            let Some(end) = tag_end(html, open) else { at = html.len(); break };
            let tag = &html[open + 1..end]; let name: String = low[open + 1..end].chars().take_while(char::is_ascii_alphanumeric).collect();
            at = end + 1;
            match name.as_str() {
                "script" | "style" | "noscript" | "svg" | "nav" | "footer" | "select" | "template" | "iframe" | "title" | "button" => {
                    let raw = matches!(name.as_str(), "script" | "style" | "title");
                    if (tag.ends_with('/') || open_ended.contains(&name)) && !raw { continue; }
                    // 닫지 않은 단추 하나 때문에 남은 글을 버리지 않는다.
                    let close = match low[at..].find(&format!("</{name}")) { Some(i) => at + i, None if raw => html.len(), None => { open_ended.insert(name); continue } }; let inside = &html[at..close];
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
fn prompt(facts: &str, turn: i64) -> Value {
    let facts = facts.replace(['<', '>'], " ");
    let again = match turn { 1 => "이번에는 자료에서 가장 눈에 띄는 사실 말고 두 번째, 세 번째 사실에서 출발한다.\n", 2 => "이번에는 손님이 사고 나서 겪을 순간에서 출발한다.\n", _ => "" };
    json!({"messages":[{"role":"system","content":ASK},{"role":"user","content":format!("{again}<자료>\n{facts}\n</자료>")}],"max_tokens":900,"temperature":0.8})
}

// 답 고르기
/// 근거가 있어도 이 자리에서 대신 말하지 않는 말
const NEVER: [&str; 60] = ["최고", "최상", "최초", "최저", "완벽", "1위", "일등", "1등", "넘버원", "프리미엄", "혁신", "보장", "100%", "제일 맛", "가장 맛", "제일 좋은", "가장 좋은", "으뜸", "소화", "효능", "효과", "치료", "완치", "예방", "개선", "부작용", "통증", "질병", "면역", "혈압", "혈당", "당뇨", "관절", "염증", "변비", "숙취", "항암", "항산화", "노화", "주름", "피로 회복", "피로회복", "다이어트", "살이 빠", "살 빠", "체중", "미백", "만 명", "http", "안 보셔도", "안 봐도", "확인하지 마", "묻지 마", "확인 안 ", "팩 더", "더 드려", "더 드립", "더 드릴", "덤으로", "몸에 좋"];
/// 먹어 보거나 만져 보지 않고는 모르는 말. 자료에 있을 때만 쓴다.
const SENSES: [&str; 14] = ["쫀득", "쫄깃", "촉촉", "바삭", "달콤", "달달", "고소", "담백", "신선", "싱싱", "부드", "아삭", "향긋", "일품"];
/// 손님이 꼭 봐야 하는 것을 보지 말라고 하지 않는다.
const PAPERS: [&str; 16] = ["진맥", "검사", "진료", "처방", "상담", "복용", "서류", "기록", "날짜", "유통기한", "소비기한", "성분", "원산지", "계약", "설명서", "라벨"];
const BLIND: [&str; 6] = ["받지 마", "보지 마", "보지 않아도", "확인하지", "신경 쓰지 마", "따지지 마"];
/// "가격만 보지 마시고 원산지를 보세요"는 괜찮다. 가려진 것이 서류일 때만 막는다.
fn blinds(s: &str) -> bool { PAPERS.iter().flat_map(|p| s.match_indices(p)).any(|(at, _)| { let next: String = s[at..].chars().take(16).collect(); BLIND.iter().any(|b| next.contains(b)) }) }
/// 보기로 준 말을 낱말만 바꿔 되풀이했는가. 셋 가운데 둘이 같으면 그렇다고 본다.
fn alike(a: &str, b: &str) -> bool {
    let two = |s: &str| { let c: Vec<char> = bare(s).chars().collect(); c.windows(2).map(<[char]>::to_vec).collect::<HashSet<_>>() };
    let (a, b) = (two(a), two(b)); a.intersection(&b).count() * 3 > a.len().min(b.len()) * 2
}
/// 낱말이 시작하는 곳에서만 걸리는 말. "우유일까요", "국수만", "정기적"은 괜찮다.
const NEVER_FIRST: [&str; 5] = ["유일", "수백", "수천", "수만", "기적"];
/// 걸리는 말이 들어 있지만 다른 뜻인 낱말
const FINE: [&str; 5] = ["1등급", "효과음", "보장구", "최고기온", "주름치마"];
/// 자료에 그 말이 있을 때만 쓰는 말
const ONLY_SAID: [&str; 33] = ["평생", "수십", "몇십", "몇백", "사흘", "나흘", "열흘", "보름", "무료", "할인", "세일", "공짜", "반값", "후기", "리뷰", "평점", "별점", "특허", "인증", "국내산", "국산", "수입", "유기농", "무첨가", "천연", "당일", "수제", "전통", "원조", "환불", "배송", "교환", "단골"];
fn starts(s: &str, word: &str) -> bool { s.match_indices(word).any(|(i, _)| s[..i].chars().next_back().is_none_or(|c| !c.is_alphanumeric())) }
fn claims(s: &str) -> bool { let s = FINE.iter().fold(s.to_string(), |s, w| s.replace(w, "")); NEVER.iter().any(|w| s.contains(w)) || NEVER_FIRST.iter().any(|w| starts(&s, w)) }
fn denies(s: &str) -> bool { ["안 ", "않", "없", "못", "불가"].iter().any(|w| s.contains(w)) }
/// 된다와 안 된다가 뒤집히면 큰일 나는 약속
const PROMISES: [&str; 8] = ["무료", "할인", "세일", "반값", "환불", "교환", "배송", "당일"];
const TERMS: [&str; 6] = ["이상", "이하", "한해", "한정", "이내", "사시면"];
/// 그 말이 자료에 있고, 같은 문장의 다른 말도 함께 쓰였고, 된다와 안 된다가 뒤집히지 않았고, 조건을 빼먹지 않았는가.
fn said_so(all: &str, facts: &str, word: &str) -> bool {
    let promise = PROMISES.contains(&word);
    let ours = all.split_inclusive(['.', '?', ',']).filter(|p| if promise { p.contains(word) } else { starts(p, word) }).collect::<String>();
    if ours.is_empty() { return true; }
    facts.split(['.', '\n', '!', '?']).filter(|f| f.contains(word)).any(|f| {
        if !promise { return true; }
        let near: Vec<String> = roots(f).into_iter().filter(|r| !word.contains(r.as_str()) && !r.contains(word)).collect();
        denies(f) == denies(&ours) && (near.is_empty() || near.iter().any(|r| all.contains(r.as_str()))) && TERMS.iter().all(|t| !f.contains(t) || all.contains(t))
    })
}
const EXAMPLES: [&str; 3] = ["딸기잼 고를 때, 딸기 그림부터 보지 마세요", "빵은 다 먹었는데 잼만 남은 적 있으시죠", "이 잼, 딸기가 몇 번째로 적혀 있을까요"];
fn bare(s: &str) -> String { s.chars().filter(|c| c.is_alphanumeric()).collect() }
const UNITS: [&str; 49] = ["시간", "개월", "주년", "주일", "번째", "가지", "그릇", "마리", "세대", "차례", "켤레", "상자", "봉지", "인분", "등급", "시", "년", "명", "개", "달", "배", "대", "분", "일", "주", "곳", "종", "병", "팩", "판", "원", "장", "권", "층", "평", "살", "잔", "줄", "벌", "월", "호", "인", "kg", "ml", "cm", "mm", "g", "l", "%"];
type Amount = (String, String);
/// 글 속의 수와 바로 뒤의 단위. 5시와 05:00, 다섯 시는 같고 5시간은 다르다. 1만 2천 원과 12,000원도 같다.
fn numbers(s: &str) -> HashSet<Amount> {
    let c: Vec<char> = s.to_lowercase().chars().collect(); let mut out = HashSet::new(); let mut i = 0;
    while i < c.len() {
        let fresh = i == 0 || !c[i - 1].is_alphanumeric();
        let found = if c[i].is_ascii_digit() { Some(arabic(&c, i)) } else if fresh { spoken(&c, i) } else { None };
        let Some((n, next)) = found else { i += 1; continue };
        let (unit, after) = unit(&c, next); i = next;
        // 시각은 낮밤과 분까지 맞춘다.
        if n.contains(':') || unit == "시" { let (clock, end) = clock(&c, &n, if n.contains(':') { next } else { after }, i); out.insert((clock, half(&c, &n, next))); i = end.max(i); } else { out.insert((n, unit)); }
    }
    out
}
fn unit(c: &[char], at: usize) -> (String, usize) {
    let mut at = at; if c.get(at) == Some(&'여') { at += 1; } if c.get(at) == Some(&' ') { at += 1; }
    let rest: String = c.iter().skip(at).take(4).collect();
    UNITS.iter().find(|u| rest.starts_with(**u)).map_or((String::new(), at), |u| ((*u).to_string(), at + u.chars().count()))
}
/// 17:00과 오후 5시를 같게, 10:30과 10시 30분과 10시 반을 같게 적는다.
fn clock(c: &[char], n: &str, after: usize, from: usize) -> (String, usize) {
    let (hour, mut minute) = n.split_once(':').map_or((n, String::new()), |(h, m)| (h, m.trim_start_matches('0').to_string())); let mut end = from;
    if !n.contains(':') {
        let at = after + usize::from(c.get(after) == Some(&' ')); let rest: String = c.iter().skip(at).take(4).collect(); let digits: String = rest.chars().take_while(char::is_ascii_digit).collect();
        if !digits.is_empty() && rest[digits.len()..].starts_with('분') { minute = digits.trim_start_matches('0').to_string(); end = at + digits.len() + 1; } else if rest.starts_with('반') { minute = "30".into(); }
    }
    let hour = hour.parse::<f64>().unwrap_or(0.0); (format!("{}시{minute}", if hour > 12.0 { hour - 12.0 } else { hour }), end)
}
fn half(c: &[char], n: &str, next: usize) -> String {
    if n.split(':').next().and_then(|h| h.parse::<f64>().ok()).is_some_and(|h| h > 12.0) { return "낮밤:뒤".into(); }
    let before: String = c[next.saturating_sub(9)..next].iter().collect();
    if ["새벽", "오전", "아침"].iter().any(|w| before.contains(w)) { "낮밤:앞".into() } else if ["오후", "저녁", "밤"].iter().any(|w| before.contains(w)) { "낮밤:뒤".into() } else { "낮밤".into() }
}
fn arabic(c: &[char], from: usize) -> (String, usize) {
    let (mut i, mut total) = (from, 0.0); let mut any = false;
    loop {
        let start = i; let mut run = String::new();
        while let Some(d) = c.get(i) { if d.is_ascii_digit() { run.push(*d); } else if matches!(d, '.' | ',') && !run.is_empty() && c.get(i + 1).is_some_and(char::is_ascii_digit) { if *d == '.' { run.push('.'); } } else { break; } i += 1; }
        let Ok(n) = run.parse::<f64>() else { i = start; break };
        if !any && c.get(i) == Some(&':') && c.get(i + 1).is_some_and(char::is_ascii_digit) { let minute: String = c[i + 1..].iter().take_while(|d| d.is_ascii_digit()).collect(); return (format!("{n}:{minute}"), i + 1 + minute.len()); }
        any = true;
        let by = match c.get(i) { Some('만') => 10_000.0, Some('천') => 1000.0, Some('백') => 100.0, _ => { total += n; break; } };
        total += n * by; i += 1;
        let next = i + usize::from(c.get(i) == Some(&' ')); if c.get(next).is_some_and(char::is_ascii_digit) { i = next; } else { break; }
    }
    (total.to_string(), i.max(from + 1))
}
/// 다섯 시, 삼십 년. "한 번"처럼 수를 자랑하지 않는 말은 세지 않는다.
fn spoken(c: &[char], from: usize) -> Option<(String, usize)> {
    const OURS: [(&str, u32); 24] = [("스물", 20), ("스무", 20), ("서른", 30), ("마흔", 40), ("쉰", 50), ("예순", 60), ("일흔", 70), ("여든", 80), ("아흔", 90), ("열", 10), ("다섯", 5), ("여섯", 6), ("일곱", 7), ("여덟", 8), ("아홉", 9), ("하나", 1), ("한", 1), ("둘", 2), ("두", 2), ("셋", 3), ("세", 3), ("넷", 4), ("네", 4), ("석", 3)];
    let word: String = c[from..].iter().take(12).collect();
    // "두시고", "세일", "천장", "백일 잔치", "천 주머니"는 수가 아니다. 단위가 거기서 끝나야 하고, 한 글자 수는 띄어 쓴 단위만 믿는다.
    let counted = |at: usize, short: bool| {
        let (unit, after) = unit(c, at); if unit.is_empty() { return false; }
        let ends = c.get(after).is_none_or(|n| !n.is_alphanumeric() || "에이은는을를의만도까부쯤간째씩로동반전후짜가과와입넘정".contains(*n));
        ends && (!short || c.get(at) == Some(&' ') || unit == "시" && c.get(after).is_none_or(|n| !n.is_alphanumeric() || "에까부쯤반".contains(*n)))
    };
    let (mut total, mut len) = (0, 0);
    while let Some((w, n)) = OURS.iter().find(|(w, _)| word.chars().skip(len).collect::<String>().starts_with(w)) { total += n; len += w.chars().count(); if *n < 10 { break; } }
    if total > 1 && counted(from + len, len == 1) { return Some((total.to_string(), from + len)); }
    let (mut sum, mut section, mut digit, mut big, mut n) = (0u64, 0u64, 0u64, false, 0);
    for ch in word.chars() {
        if let Some(d) = "일이삼사오육칠팔구".chars().position(|x| x == ch) { digit = d as u64 + 1; } else if let Some(by) = match ch { '십' => Some(10), '백' => Some(100), '천' => Some(1000), _ => None } { section += digit.max(1) * by; digit = 0; big = true; } else if ch == '만' { sum += (section + digit).max(1) * 10_000; section = 0; digit = 0; big = true; } else { break; }
        n += 1;
    }
    (big && counted(from + n, n == 1)).then(|| ((sum + section + digit).to_string(), from + n))
}
/// 우리 말의 수가 모두 자료에 있는가. 낮밤을 적지 않은 시각은 어느 쪽과도 맞는다.
fn backed(all: &str, facts: &HashSet<Amount>) -> bool {
    numbers(all).iter().all(|(n, u)| facts.iter().any(|(fn_, fu)| fn_ == n && (fu == u || u.is_empty() || u.starts_with("낮밤") && (u == "낮밤" || fu == "낮밤"))))
}
/// 가게를 알아볼 수 있는 말 조각. 조사를 떼고 두 글자씩 본다. 어느 가게에나 있는 말은 뺀다.
fn roots(facts: &str) -> HashSet<String> {
    let mut out = HashSet::new();
    for w in facts.split(|c: char| !c.is_alphanumeric()) {
        // "꽃집이에요"에서 꽃집을 남긴다.
        let named = ["이에요", "이예요", "예요", "에요", "입니다"].iter().find_map(|e| w.strip_suffix(e).filter(|r| r.chars().count() > 1)); let w = named.unwrap_or(w);
        if named.is_none() && ["니다", "세요", "어요", "아요", "해요", "려요", "봐요", "이다", "한다", "민다", "하고", "해서"].iter().any(|e| w.ends_with(e)) { continue; }
        let bare = ["에서", "으로", "까지", "부터", "에게", "은", "는", "이", "가", "을", "를", "도", "에", "의", "로", "와", "과", "만"].iter().find_map(|p| w.strip_suffix(p).filter(|r| !r.is_empty())).unwrap_or(w);
        let c: Vec<char> = bare.chars().collect();
        if let [one] = c[..] { if bare != w && ('가'..='힣').contains(&one) { out.insert(format!(" {one}")); } }
        for pair in c.windows(2) { out.insert(pair.iter().collect()); }
    }
    out.retain(|r| !["있는", "있어", "하는", "합니", "됩니", "니다", "우리", "저희", "제품", "상품", "가게", "구매", "주문", "오늘", "지금", "직접", "미리", "그날", "드려", "려요", "드릴", "해드", "보세", "있고", "없이", " 저", " 이", " 그", " 한"].contains(&r.as_str()));
    out
}
fn sound(s: &str, least: usize, most: usize) -> bool {
    let n = s.chars().count(); let hangul = s.chars().filter(|c| ('가'..='힣').contains(c)).count();
    (least..=most).contains(&n) && hangul * 10 >= letters(s) * 6 && s.chars().all(|c| c.is_ascii_alphanumeric() || ('가'..='힣').contains(&c) || " .,?~'\"%()-·:/".contains(c)) && !claims(s)
}
fn one(v: &Value, facts: &str, roots: &HashSet<String>, numbers_said: &HashSet<Amount>) -> Option<[String; 3]> {
    let part = |k: &str| clean(v[k].as_str().unwrap_or_default()).replace(['“', '”'], "\"").replace(['‘', '’'], "'");
    let [hook, feel, answer] = ["hook", "feel", "answer"].map(part); let all = format!("{hook} {feel} {answer}");
    let fine = sound(&hook, 5, 36) && sound(&feel, 6, 60) && sound(&answer, 8, 64)
        && backed(&all, numbers_said)
        && ONLY_SAID.iter().all(|w| said_so(&all, facts, w))
        && known(&format!(" {hook} {answer}"), roots)
        && SENSES.iter().all(|w| !all.contains(w) || facts.contains(w))
        && !blinds(&hook) && !blinds(&answer)
        && !EXAMPLES.iter().any(|e| alike(e, &hook));
    fine.then_some([hook, feel, answer])
}
/// 아직 다 오지 않은 답에서 끝난 편만 골라낸다.
fn part(facts: &str, raw: &str) -> Value {
    let (roots, said) = (roots(facts), numbers(facts)); let mut hooks = HashSet::new();
    let lines: Vec<Value> = finished(raw).iter().enumerate().take(3).filter_map(|(i, v)| { let [hook, feel, answer] = one(v, facts, &roots, &said)?; hooks.insert(bare(&hook)).then(|| json!({"i":i,"way":WAYS[i],"hook":hook,"feel":feel,"answer":answer})) }).collect();
    json!({"lines":lines})
}
fn finished(raw: &str) -> Vec<Value> {
    let Some(from) = raw.find("\"lines\"").and_then(|i| raw[i..].find('[').map(|j| i + j + 1)) else { return vec![] };
    let (mut out, mut deep, mut start, mut quoted, mut skip) = (vec![], 0, 0, false, false);
    for (i, c) in raw[from..].char_indices() {
        if skip { skip = false; continue; }
        match c {
            '\\' if quoted => skip = true, '"' => quoted = !quoted, _ if quoted => {}
            '{' => { if deep == 0 { start = i; } deep += 1; }
            '}' => { deep -= 1; if deep == 0 { out.push(serde_json::from_str(&raw[from + start..=from + i]).unwrap_or_default()); } if deep < 0 { break; } }
            ']' if deep == 0 => break, 'n' if deep == 0 => out.push(Value::Null), _ => {}
        }
    }
    out
}
/// 이 가게의 말이 하나라도 있는가. 한 글자 낱말은 낱말의 시작에서만 본다.
fn known(s: &str, roots: &HashSet<String>) -> bool { roots.iter().any(|r| s.contains(r.as_str())) }
fn answer(raw: &str) -> Value { raw.find('{').zip(raw.rfind('}')).filter(|(a, b)| a < b).and_then(|(a, b)| serde_json::from_str(&raw[a..=b]).ok()).unwrap_or_default() }
fn judge(q: &Value) -> Value {
    let facts = q["facts"].as_str().unwrap_or_default(); let (roots, said) = (roots(facts), numbers(facts));
    let raws: Vec<&str> = ["raw", "more"].iter().filter_map(|k| q[*k].as_str()).collect(); let tries: Vec<Vec<Value>> = raws.iter().map(|r| finished(r)).collect();
    let told = q["told"].as_array().cloned().unwrap_or_default();
    let mut hooks: HashSet<String> = told.iter().filter_map(|t| t["hook"].as_str()).map(bare).collect();
    let lines: Vec<Value> = WAYS.iter().enumerate().filter_map(|(i, way)| {
        if let Some(t) = told.iter().find(|t| t["i"] == json!(i)) { return Some(json!({"way":way,"hook":t["hook"],"feel":t["feel"],"answer":t["answer"]})); }
        tries.iter().find_map(|t| { let [hook, feel, answer] = one(t.get(i)?, facts, &roots, &said)?; hooks.insert(bare(&hook)).then(|| json!({"way":way,"hook":hook,"feel":feel,"answer":answer})) })
    }).collect();
    let name = name(&raws.iter().map(|r| answer(r)).collect::<Vec<_>>(), &roots);
    if lines.len() < 3 && q["last"] != json!(true) { return json!({"again":true,"lines":lines,"name":name}); }
    if lines.len() < 2 { return no(422, "words", "이 내용만으로는 쓰기 어려웠어요. 다른 집과 다른 점을 하나만 더 적어 주세요. 예: 새벽에 피를 직접 밀어요."); }
    json!({"name":name,"lines":lines})
}
fn name(tries: &[Value], roots: &HashSet<String>) -> String {
    tries.iter().filter_map(|t| t["name"].as_str()).map(clean).find(|n| sound(n, 2, 14) && known(&format!(" {n}"), roots)).unwrap_or_else(|| "내 제품".into())
}
