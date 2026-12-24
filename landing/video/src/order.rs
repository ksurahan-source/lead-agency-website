//! 접수: 두 칸을 읽고(read), 받아도 되는지 보고(admit), 대표에게 보낼 편지를 쓰고(letter), 얼마나 둘지 말한다(keep).
use crate::offer::Offer;
use serde_json::{Value, json};
const FLOOD: i64 = 60; const HOUR_MOST: i64 = 1000; const SAME_MOST: i64 = 5; const LONGEST: usize = 2000;
const ELSE: &str = "지금은 접수를 받지 못했어요. support@hi-ob.com으로 제품 주소를 보내 주세요.";
fn no(status: u16, field: &str, say: &str) -> Value { json!({"status":status,"error":{"field":field,"say":say}}) }
pub fn handle(q: &Value) -> Value {
    match q["op"].as_str() {
        Some("read") => read(q), Some("admit") => admit(q), Some("letter") => letter(q), Some("digest") => digest(q),
        Some("keep") => json!({"flood":FLOOD,"months":serde_json::from_str::<Offer>(include_str!("../offer.json")).map_or(12, |o| o.first.months)}),
        Some(op) if op.starts_with("lines_") => crate::lines::handle(q),
        _ => no(400, "", ELSE),
    }
}
/// 눈에 보이지 않는 글자
fn unseen(c: char) -> bool { c.is_control() || matches!(c, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2060}'..='\u{206f}' | '\u{feff}') }
/// 전각 글자는 반각으로, 줄바꿈은 한 칸으로, 보이지 않는 글자는 없앤다.
pub(crate) fn clean(s: &str) -> String { s.replace(['\r', '\n', '\t'], " ").chars().filter(|c| !unseen(*c)).map(|c| match c { '！'..='～' => char::from_u32(c as u32 - 0xfee0).unwrap_or(c), _ => c }).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ") }
const TRACKERS: [&str; 16] = ["fbclid", "gclid", "igsh", "igshid", "NaPm", "nl-query", "nl-ts-pid", "nl-au", "n_media", "n_query", "n_rank", "n_ad_group", "n_ad", "n_keyword_id", "n_campaign_type", "n_match"];
/// 주소에 붙은 광고 꼬리표만 뗀다. 함께 적은 말과 상품 번호는 그대로 둔다.
pub(crate) fn untracked(s: &str) -> String {
    s.split(' ').map(|word| {
        let Some((at, tail)) = word.split_once('?').filter(|(a, _)| a.contains('.')) else { return word.to_string() };
        let rest: Vec<&str> = tail.split('&').filter(|p| { let k = p.split('=').next().unwrap_or_default(); !k.starts_with("utm_") && !TRACKERS.contains(&k) }).collect();
        if rest.is_empty() { at.to_string() } else { format!("{at}?{}", rest.join("&")) }
    }).collect::<Vec<_>>().join(" ")
}
fn read(q: &Value) -> Value {
    let host = q["host"].as_str().unwrap_or_default();
    let from = q["origin"].as_str().and_then(|o| o.split_once("://")).map(|o| o.1);
    if host.is_empty() || from != Some(host) { return no(403, "", ELSE); }
    let Some(b) = q["body"].as_str().and_then(|s| serde_json::from_str::<Value>(s).ok()).filter(Value::is_object) else { return no(400, "", ELSE) };
    let text = |k: &str| clean(b[k].as_str().unwrap_or_default());
    let id = text("id"); if id.len() != 36 || !id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') { return no(400, "", ELSE); }
    let product = untracked(&text("product")); let long = product.chars().count();
    if long == 0 || long == 1 && !product.chars().all(|c| ('가'..='힣').contains(&c)) { return no(400, "product", "제품이나 가게 주소를 붙여 넣어 주세요. 주소가 없으면 이름도 괜찮아요."); }
    if long > LONGEST { return no(400, "product", "글이 너무 길어요. 제품 주소 하나만 남겨 주세요."); }
    let said: String = text("reach").chars().take(300).collect();
    let (phone, email) = match reach(&said) { Ok(v) => v, Err(say) => return no(400, "reach", say) };
    if b["agree"] != json!(true) { return no(400, "agree", "연락드리려면 동의가 필요해요. 네모를 눌러 주세요."); }
    let bare = |s: &str| s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let note = if said.chars().any(char::is_alphabetic) && bare(&said) != bare(&format!("{phone}{email}")) { said } else { String::new() };
    // 숨은 칸이 채워졌으면 버리지 않고 표시만 한다. 자동 채우기로 채워진 진짜 손님일 수 있다.
    json!({"row":{"id":id,"product":product,"phone":phone,"email":email,"note":note,"line":text("line").chars().take(200).collect::<String>(),"odd":!text("trap").is_empty()}})
}
/// 연락처 한 칸에서 전화번호와 이메일을 찾아낸다.
fn reach(s: &str) -> Result<(String, String), &'static str> {
    let s: String = s.chars().map(|c| if matches!(c, '‐'..='―' | '−' | '·' | '・') { '-' } else { c }).collect();
    let (email, phone) = (mail(&s).unwrap_or_default(), dialled(&s).unwrap_or_default());
    if !phone.is_empty() || !email.is_empty() { return Ok((phone, email)); }
    Err(if s.contains('@') { "이메일 주소가 끝까지 적혔는지 봐 주세요. 예: boss@shop.co.kr" } else if s.chars().any(|c| c.is_ascii_digit()) { "번호의 숫자가 모자라거나 많아요. 예: 010-1234-5678" } else { "휴대폰 번호나 이메일을 적어 주세요. 예: 010-1234-5678" })
}
/// @ 앞뒤에서 메일에 쓸 수 있는 글자만 모은다.
fn mail(s: &str) -> Option<String> {
    s.match_indices('@').find_map(|(at, _)| {
        let name: String = s[..at].chars().rev().take_while(|c| c.is_ascii_alphanumeric() || "._%+-".contains(*c)).collect::<Vec<_>>().into_iter().rev().collect();
        let host: String = s[at + 1..].chars().take_while(|c| c.is_ascii_alphanumeric() || ".-".contains(*c)).collect();
        let (name, host) = (name.trim_matches('.'), host.trim_end_matches(['.', '-'])); let parts: Vec<&str> = host.split('.').collect();
        (!name.is_empty() && parts.len() > 1 && parts.iter().all(|p| !p.is_empty()) && parts.last().is_some_and(|t| t.len() > 1 && t.chars().all(|c| c.is_ascii_alphabetic())) && name.len() + host.len() < 200).then(|| format!("{name}@{host}").to_lowercase())
    })
}
/// 띄어 적은 숫자 묶음을 앞에서부터 이어 보며 전화번호 모양을 찾는다. 영문 아이디에 붙은 숫자는 휴대폰 번호 꼴일 때만 믿는다.
fn dialled(s: &str) -> Option<String> {
    let mut runs: Vec<(String, bool)> = vec![];
    for word in s.split([' ', '/', ',', '(', ')', ':']) {
        let mut digits = String::new(); let mut stuck = false; let mut before = false;
        for c in word.chars() { match c {
            '0'..='9' => { if digits.is_empty() { stuck = before; } digits.push(c); }
            '-' | '.' | '+' => {}
            _ => { if !digits.is_empty() { runs.push((std::mem::take(&mut digits), stuck || c.is_ascii_alphabetic() || matches!(c, '_' | '@'))); } before = c.is_ascii_alphabetic() || matches!(c, '_' | '@'); continue; }
        } before = false; }
        if !digits.is_empty() { runs.push((digits, stuck)); }
    }
    (0..runs.len()).find_map(|i| { let mut joined = String::new(); runs[i..].iter().take(5).find_map(|(d, stuck)| { joined.push_str(d); phone(&joined).filter(|p| !(*stuck || runs[i].1) || p.starts_with("010-")) }) })
}
fn phone(d: &str) -> Option<String> {
    let d = d.strip_prefix("0082").or_else(|| d.strip_prefix("82")).map_or_else(|| d.to_string(), |r| format!("0{}", r.trim_start_matches('0'))); let n = d.len();
    let head = match d.get(..3)? {
        _ if n == 8 && ["15", "16", "18"].iter().any(|p| d.starts_with(p)) => return Some(format!("{}-{}", &d[..4], &d[4..])),
        "010" if n == 11 => 3, "050" if (11..=12).contains(&n) => n - 8, "011" | "016" | "017" | "018" | "019" | "070" | "080" if (10..=11).contains(&n) => 3,
        p if p.starts_with("02") && (9..=10).contains(&n) => 2,
        "031" | "032" | "033" | "041" | "042" | "043" | "044" | "051" | "052" | "053" | "054" | "055" | "061" | "062" | "063" | "064" if (10..=11).contains(&n) => 3,
        _ => return None,
    };
    Some(format!("{}-{}-{}", &d[..head], &d[head..n - 4], &d[n - 4..]))
}
/// 몰려도 손님은 받고 표시만 한다. 한 사람이 되풀이하거나 감당할 수 없을 때만 돌려보낸다.
fn admit(q: &Value) -> Value { let (hour, same) = (q["hour"].as_i64().unwrap_or(HOUR_MOST), q["same"].as_i64().unwrap_or(SAME_MOST)); if hour >= HOUR_MOST || same >= SAME_MOST { no(429, "", ELSE) } else { json!({"ok":true,"odd":hour >= FLOOD}) } }
fn base64(b: &[u8]) -> String { const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; b.chunks(3).flat_map(|c| { let n = u32::from(c[0]) << 16 | u32::from(*c.get(1).unwrap_or(&0)) << 8 | u32::from(*c.get(2).unwrap_or(&0)); (0..4).map(move |i| if i <= c.len() { T[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' }) }).collect() }
fn person(r: &Value) -> String { let f = |k: &str| clean(r[k].as_str().unwrap_or_default()); format!("연락처: {}\n{}", [f("phone"), f("email")].iter().filter(|s| !s.is_empty()).cloned().collect::<Vec<_>>().join(", "), r["inquiry"].as_str().map_or_else(String::new, |s| s.lines().map(clean).collect::<Vec<_>>().join("\n"))) }
/// 대표에게 가는 편지. 손님이 쓴 글은 머리글에 넣지 않는다.
fn letter(q: &Value) -> Value { let id = clean(q["row"]["id"].as_str().unwrap_or_default()); post(q, &id, "새 접수: 첫 편", &format!("첫 편을 맡긴 분이 있습니다.\n\n{}\n\n접수 번호: {id}\n연락처가 든 메일입니다. 페이지에 적은 대로 {}개월 뒤에는 이 메일도 지워 주세요.\n", person(&q["row"]), handle(&json!({"op":"keep"}))["months"])) }
/// 한꺼번에 몰렸던 접수를 한 통으로 알린다.
fn digest(q: &Value) -> Value { let rows = q["rows"].as_array().cloned().unwrap_or_default(); post(q, &f_at(q, "id"), "몰렸던 접수 모음: 첫 편", &format!("한꺼번에 몰려 편지를 아꼈던 접수 {}건입니다. 가짜가 섞여 있을 수 있습니다.\n\n{}\n", rows.len(), rows.iter().map(person).collect::<Vec<_>>().join("\n\n"))) }
/// 내용이 다르면 다른 편지다. 같은 내용을 다시 보낸 것만 같은 편지로 보인다.
fn mark(s: &str) -> u64 { s.bytes().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)) }
fn post(q: &Value, id: &str, title: &str, text: &str) -> Value {
    let (from, to) = (f_at(q, "from"), f_at(q, "to"));
    if [from.as_str(), &to, id].iter().any(|s| s.is_empty() || !s.is_ascii()) { return no(400, "", "편지를 쓸 주소가 없습니다"); }
    let body: Vec<String> = base64(text.as_bytes()).as_bytes().chunks(76).map(|c| String::from_utf8_lossy(c).into_owned()).collect();
    json!({"raw":format!("From: {from}\r\nTo: {to}\r\nMessage-ID: <{id}.{:x}@hi-ob.com>\r\nSubject: =?UTF-8?B?{}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n{}\r\n", mark(text), base64(title.as_bytes()), body.join("\r\n"))})
}
fn f_at(q: &Value, k: &str) -> String { clean(q[k].as_str().unwrap_or_default()) }
