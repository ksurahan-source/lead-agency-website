//! 파는 것의 값. offer.json 한 곳에서만 온다.
use serde::Deserialize;
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct First { pub won: u32, pub times: u32, pub seconds: u32, pub days: u32, pub edits: u32 }
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Pack { pub name: String, pub won: u32, pub films: u32, pub what: String }
#[derive(Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Offer { pub first: First, pub packs: Vec<Pack>, pub undecided: Vec<String>, pub consult: Option<String> }
const NAMES: [(&str, &str); 6] = [("won", "첫 편 값"), ("times", "업체당 횟수"), ("seconds", "영상 길이"), ("days", "납품일"), ("edits", "수정 횟수"), ("packs", "묶음 편수")];
impl Offer {
    /// 대표가 아직 정하지 않은 값의 이름
    pub fn open(&self) -> Vec<&str> { self.undecided.iter().map(|u| NAMES.iter().find(|n| n.0 == u).map_or(u.as_str(), |n| n.1)).collect() }
    pub fn check(&self) -> Result<(), String> {
        if self.packs.iter().any(|p| p.films == 0) { return Err("묶음에 영상이 0편입니다".into()); }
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
