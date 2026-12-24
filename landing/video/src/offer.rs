//! 파는 것의 값. offer.json 한 곳에서만 온다.
use serde::Deserialize;
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct First { pub won: u32, pub times: u32, pub seconds: u32, pub days: u32, pub edits: u32, /// 접수 내용을 두는 달
    pub months: u32, /// 언제 결제하는지
    pub pay: String, /// 언제까지 연락하는지
    pub reply: String }
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pack { pub name: String, pub won: u32, pub films: u32, pub what: String }
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Offer { pub first: First, pub packs: Vec<Pack>, pub undecided: Vec<String>, pub consult: Option<String>, /// 하단에 보여야 하는 사업자등록번호
    #[serde(default)] pub seller: String }
const NAMES: [(&str, &str); 13] = [("won", "첫 편 값"), ("times", "업체당 횟수"), ("seconds", "영상 길이"), ("days", "납품일"), ("edits", "수정 횟수"), ("packs", "묶음 편수"), ("pay", "결제 시점"), ("reply", "연락 기한"), ("months", "개인정보 보관 기간"), ("letter", "접수 알림 메일이 도착하는지 확인"), ("privacy", "개인정보처리방침에 이 접수 넣기"), ("refund", "취소와 환불 조건"), ("seller", "판매 주체(하단 사업자 정보)")];
impl Offer {
    /// 대표가 아직 정하지 않은 값의 이름
    pub fn open(&self) -> Vec<&str> { self.undecided.iter().map(|u| NAMES.iter().find(|n| n.0 == u).map_or(u.as_str(), |n| n.1)).collect() }
    pub fn check(&self) -> Result<(), String> {
        if let Some(u) = self.undecided.iter().find(|u| NAMES.iter().all(|n| n.0 != *u)) { return Err(format!("undecided에 모르는 이름이 있습니다: {u}")); }
        let f = &self.first; if [f.won, f.times, f.seconds, f.days, f.months].contains(&0) || self.packs.iter().any(|p| p.films == 0 || p.won == 0) { return Err("0인 값이 있습니다".into()); }
        let each: Vec<u32> = self.packs.iter().map(|p| p.won / p.films).collect();
        if each.windows(2).any(|w| w[0] < w[1]) { return Err(format!("큰 묶음의 한 편 값이 더 비쌉니다: {each:?}")); }
        Ok(())
    }
}
fn comma(n: u32) -> String { let s = n.to_string(); s.char_indices().flat_map(|(i, c)| ((s.len() - i) % 3 == 0 && i > 0).then_some(',').into_iter().chain([c])).collect() }
/// 사람이 말하는 금액
pub fn won(n: u32) -> String { if n % 10_000 == 0 { format!("{}만원", comma(n / 10_000)) } else { format!("{}원", comma(n)) } }
/// 표에 적는 금액
pub fn full(n: u32) -> String { format!("{}원", comma(n)) }
/// 한 번, 두 번
pub fn times(n: u32) -> String { ["", "한", "두", "세", "네"].get(n as usize).filter(|s| !s.is_empty()).map_or_else(|| n.to_string(), |s| (*s).into()) + " 번" }
