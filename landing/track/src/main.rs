//! `cargo run -- rules > rules.json`, `cargo run -- cases > cases.json`
fn main() { println!("{}", if std::env::args().nth(1).as_deref() == Some("cases") { hiob_track::cases() } else { hiob_track::rules() }); }
