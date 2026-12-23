//! 접수: 두 칸을 읽고(read), 받아도 되는지 보고(admit), 대표에게 보낼 편지를 쓴다(letter).
use serde_json::{Value, json};
const HOUR_MOST: i64 = 60; const SAME_MOST: i64 = 5; const LONGEST: usize = 500;
const ELSE: &str = "지금은 접수를 받지 못했어요. support@hi-ob.com으로 제품 주소를 보내 주세요.";
fn no(status: u16, field: &str, say: &str) -> Value { json!({"status":status,"error":{"field":field,"say":say}}) }
pub fn handle(q: &Value) -> Value {
    match q["op"].as_str() { Some("read") => read(q), Some("admit") => admit(q), Some("letter") => letter(q), _ => no(400, "", ELSE) }
}
/// 줄바꿈은 한 칸으로, 보이지 않는 글자는 없앤다.
fn clean(s: &str) -> String { s.replace(['\r', '\n', '\t'], " ").chars().filter(|c| !c.is_control()).collect::<String>().split_whitespace().collect::<Vec<_>>().join(" ") }
fn read(q: &Value) -> Value {
    let host = q["host"].as_str().unwrap_or_default();
    let from = q["origin"].as_str().and_then(|o| o.split_once("://")).map(|o| o.1);
    if host.is_empty() || from != Some(host) { return no(403, "", ELSE); }
    let Some(b) = q["body"].as_str().and_then(|s| serde_json::from_str::<Value>(s).ok()).filter(Value::is_object) else { return no(400, "", ELSE) };
    let text = |k: &str| clean(b[k].as_str().unwrap_or_default());
    if !text("site").is_empty() { return json!({"status":200}); }
    let id = text("id"); if id.len() != 36 || !id.chars().all(|c| c.is_ascii_hexdigit() || c == '-') { return no(400, "", ELSE); }
    let product = text("product"); let long = product.chars().count();
    if long < 2 { return no(400, "product", "제품 주소를 붙여 넣어 주세요. 주소가 없으면 제품 이름도 괜찮아요."); }
    if long > LONGEST { return no(400, "product", "글이 너무 길어요. 제품 주소 하나만 남겨 주세요."); }
    let (phone, email) = match reach(&text("reach")) { Ok(v) => v, Err(say) => return no(400, "reach", say) };
    if b["agree"] != json!(true) { return no(400, "agree", "연락드리려면 동의가 필요해요. 네모를 눌러 주세요."); }
    json!({"row":{"id":id,"product":product,"phone":phone,"email":email}})
}
/// 연락처 한 칸에서 전화번호나 이메일을 알아듣는다.
fn reach(s: &str) -> Result<(String, String), &'static str> {
    if s.contains('@') { return mail(s).map(|m| (String::new(), m)).ok_or("이메일 주소가 끝까지 적혔는지 봐 주세요. 예: boss@shop.co.kr"); }
    let digits: String = s.chars().filter_map(|c| match c { '0'..='9' => Some(c), '０'..='９' => char::from_u32(c as u32 - '０' as u32 + '0' as u32), _ => None }).collect();
    if digits.is_empty() { return Err("휴대폰 번호나 이메일을 적어 주세요. 예: 010-1234-5678"); }
    phone(&digits).map(|p| (p, String::new())).ok_or("번호의 숫자가 모자라거나 많아요. 예: 010-1234-5678")
}
fn mail(s: &str) -> Option<String> { let s = s.to_lowercase(); let (a, b) = s.split_once('@')?; let dot = b.rfind('.')?; (!a.is_empty() && dot > 0 && b.len() - dot > 2 && !b.contains('@') && !s.contains(' ') && s.len() < 200).then_some(s) }
fn phone(d: &str) -> Option<String> {
    let d = d.strip_prefix("82").map_or_else(|| d.to_string(), |r| format!("0{}", r.trim_start_matches('0'))); let n = d.len();
    let head = if d.starts_with("02") && (9..=10).contains(&n) { 2 } else if d.starts_with("010") && n == 11 || d.starts_with('0') && !d.starts_with("010") && !d.starts_with("02") && (10..=11).contains(&n) { 3 } else if d.starts_with('1') && n == 8 { return Some(format!("{}-{}", &d[..4], &d[4..])) } else { return None };
    Some(format!("{}-{}-{}", &d[..head], &d[head..n - 4], &d[n - 4..]))
}
fn admit(q: &Value) -> Value { if q["hour"].as_i64().unwrap_or(HOUR_MOST) >= HOUR_MOST || q["same"].as_i64().unwrap_or(SAME_MOST) >= SAME_MOST { no(429, "", ELSE) } else { json!({"ok":true}) } }
fn base64(b: &[u8]) -> String { const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; b.chunks(3).flat_map(|c| { let n = u32::from(c[0]) << 16 | u32::from(*c.get(1).unwrap_or(&0)) << 8 | u32::from(*c.get(2).unwrap_or(&0)); (0..4).map(move |i| if i <= c.len() { T[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' }) }).collect() }
/// 대표에게 가는 편지. 고객이 쓴 글은 머리글에 넣지 않는다.
fn letter(q: &Value) -> Value {
    let r = &q["row"]; let f = |k: &str| clean(r[k].as_str().unwrap_or_default()); let (from, to, id) = (clean(q["from"].as_str().unwrap_or_default()), clean(q["to"].as_str().unwrap_or_default()), f("id"));
    if from.is_empty() || to.is_empty() || !id.is_ascii() || !from.is_ascii() || !to.is_ascii() { return no(400, "", "편지를 쓸 주소가 없습니다"); }
    let text = format!("첫 편을 맡긴 분이 있습니다.\n\n제품: {}\n연락처: {}{}\n\n접수 번호: {id}\n", f("product"), f("phone"), f("email"));
    let body: Vec<String> = base64(text.as_bytes()).as_bytes().chunks(76).map(|c| String::from_utf8_lossy(c).into_owned()).collect();
    json!({"raw":format!("From: {from}\r\nTo: {to}\r\nMessage-ID: <{id}@hi-ob.com>\r\nSubject: =?UTF-8?B?{}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n{}\r\n", base64("새 접수: 첫 편".as_bytes()), body.join("\r\n"))})
}
