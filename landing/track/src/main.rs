//! `sh make.sh`가 rules.json, cases.json, 그리고 서버가 읽는 lib/measureRules.js를 만든다.
fn main() { println!("{}", match std::env::args().nth(1).as_deref() { Some("cases") => hiob_track::cases(), Some("server") => hiob_track::server(), _ => hiob_track::rules() }); }
