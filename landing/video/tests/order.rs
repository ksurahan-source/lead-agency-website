//! 접수: 두 칸을 받아 한 건으로 남긴다.
use hiob_video::order::handle;
use serde_json::{Value, json};
const ID: &str = "3f2b8c1e-5a77-4e0b-9d1f-0c2a4b6d8e10";
fn read(body: Value) -> Value { read_from("https://hi-ob.com", body) }
fn read_from(origin: &str, body: Value) -> Value { handle(&json!({"op":"read","origin":origin,"host":"hi-ob.com","body":body.to_string()})) }
fn good() -> Value { json!({"id":ID,"product":"smartstore.naver.com/shop/1","reach":"010-1234-5678","agree":true,"site":""}) }
fn with(k: &str, v: Value) -> Value { let mut b = good(); b[k] = v; b }
fn field(v: &Value) -> &str { v["error"]["field"].as_str().unwrap_or("") }

#[test] fn two_fields_make_one_row() { let v = read(good()); assert_eq!(v["row"]["id"], ID); assert_eq!(v["row"]["phone"], "010-1234-5678"); assert_eq!(v["row"]["email"], ""); assert_eq!(v["row"]["product"], "smartstore.naver.com/shop/1"); }
#[test] fn a_phone_is_kept_the_same_however_it_is_typed() { for p in ["01012345678", "010 1234 5678", "+82 10-1234-5678", "０１０-1234-5678", "010.1234.5678"] { assert_eq!(read(with("reach", json!(p)))["row"]["phone"], "010-1234-5678", "{p}"); } for (p, want) in [("0212345678", "02-1234-5678"), ("023456789", "02-345-6789"), ("0311234567", "031-123-4567"), ("07012345678", "070-1234-5678"), ("15881234", "1588-1234")] { assert_eq!(read(with("reach", json!(p)))["row"]["phone"], want); } }
#[test] fn an_email_is_enough_too() { let v = read(with("reach", json!(" Boss@Shop.co.kr "))); assert_eq!(v["row"]["email"], "boss@shop.co.kr"); assert_eq!(v["row"]["phone"], ""); }
#[test] fn a_product_name_is_enough_when_there_is_no_address() { assert_eq!(read(with("product", json!("수제 딸기잼")))["row"]["product"], "수제 딸기잼"); }
#[test] fn each_mistake_is_told_next_to_its_own_field() { for (k, v, say) in [("product", json!(""), "주소"), ("product", json!("ㅋ"), "주소"), ("reach", json!(""), "번호"), ("reach", json!("010-1234"), "숫자"), ("reach", json!("boss@shop"), "이메일"), ("reach", json!("전화주세요"), "번호"), ("agree", json!(false), "동의")] { let r = read(with(k, v.clone())); assert_eq!(field(&r), k, "{v}"); assert_eq!(r["status"], 400); assert!(r["error"]["say"].as_str().unwrap().contains(say), "{r}"); } }
#[test] fn control_marks_and_very_long_text_do_not_get_in() { let v = read(with("product", json!("a\u{0}b\r\nBcc: x@y.z"))); assert_eq!(v["row"]["product"], "ab Bcc: x@y.z"); assert_eq!(field(&read(with("product", json!("가".repeat(501))))), "product"); }
#[test] fn another_site_a_robot_and_garbage_are_refused() { assert_eq!(read_from("https://evil.example", good())["status"], 403); assert_eq!(read_from("", good())["status"], 403); let r = read(with("site", json!("http://spam"))); assert!(r["row"].is_null()); assert_eq!(r["status"], 200, "기계에게는 받은 것처럼 답하고 남기지 않는다"); for b in ["", "{", "[]", "null"] { assert_eq!(handle(&json!({"op":"read","origin":"https://hi-ob.com","host":"hi-ob.com","body":b}))["status"], 400); } assert_eq!(read(with("id", json!("1")))["status"], 400); }
#[test] fn too_many_are_stopped_with_another_way_in() { let ask = |hour, same| handle(&json!({"op":"admit","hour":hour,"same":same})); assert_eq!(ask(0, 0)["ok"], true); assert_eq!(ask(59, 4)["ok"], true); for r in [ask(60, 0), ask(0, 5)] { assert_eq!(r["status"], 429); assert!(r["error"]["say"].as_str().unwrap().contains("support@"), "{r}"); } }
#[test] fn the_letter_to_the_owner_carries_what_is_needed_and_nothing_can_be_slipped_in() { let v = handle(&json!({"op":"letter","from":"order@hi-ob.com","to":"o@x.kr","row":{"id":ID,"product":"딸기잼\r\nBcc: a@b.c","phone":"010-1234-5678","email":""}})); let raw = v["raw"].as_str().unwrap(); let head = raw.split("\r\n\r\n").next().unwrap(); assert!(!head.contains("Bcc")); assert!(head.contains("To: o@x.kr") && head.contains(ID)); assert!(head.is_ascii()); }
