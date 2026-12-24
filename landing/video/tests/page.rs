//! 값과 공개: 값은 offer.json 한 곳에서만 온다. 확정하지 않은 값이 있으면 공개용으로 만들지 않는다.
use hiob_video::{offer::Offer, page::{Mode, fill}};
fn offer() -> Offer { serde_json::from_str(include_str!("../offer.json")).unwrap() }
const T: &str = include_str!("../page.html");
#[test] fn nothing_undecided_goes_out() { let mut o = offer(); o.undecided = vec!["days".into()]; let e = fill(T, &o, Mode::Publish).unwrap_err(); assert!(e.contains("납품일"), "{e}"); o.undecided.clear(); assert!(fill(T, &o, Mode::Publish).is_ok()); }
#[test] fn a_draft_says_it_is_a_draft() { let mut o = offer(); o.undecided = vec!["packs".into()]; let h = fill(T, &o, Mode::Draft).unwrap(); assert!(h.contains("noindex") && h.contains("시안")); o.undecided.clear(); let h = fill(T, &o, Mode::Publish).unwrap(); assert!(!h.contains("noindex") && !h.contains("시안")); }
#[test] fn every_blank_is_filled_and_unknown_blanks_are_an_error() { let h = fill(T, &offer(), Mode::Draft).unwrap(); assert!(!h.contains("{{"), "{}", &h[h.find("{{").unwrap()..][..40]); assert!(fill("{{nope}}", &offer(), Mode::Draft).unwrap_err().contains("nope")); }
#[test] fn numbers_change_everywhere_at_once() { let mut o = offer(); o.first.won = 70_000; o.first.days = 5; let h = fill(T, &o, Mode::Draft).unwrap(); assert!(h.contains("7만원") && !h.contains("5만원"), "글에 직접 쓴 값이 남아 있다"); assert!(h.contains("영업일 5일") && !h.contains("영업일 3일")); }
#[test] fn money_reads_like_people_say_it() { use hiob_video::offer::won; for (n, s) in [(50_000, "5만원"), (190_000, "19만원"), (55_500, "55,500원"), (1_500_000, "150만원")] { assert_eq!(won(n), s); } }
#[test] fn a_bigger_pack_is_never_dearer_per_film() { let o = offer(); let each: Vec<u32> = o.packs.iter().map(|p| p.won / p.films).collect(); assert!(each.windows(2).all(|w| w[0] >= w[1]), "{each:?}"); let mut bad = o.clone(); bad.packs[1].films = 1; assert!(fill(T, &bad, Mode::Draft).unwrap_err().contains("한 편 값")); }
#[test] fn the_five_questions_have_one_place_each_in_order() { let h = fill(T, &offer(), Mode::Draft).unwrap(); let at: Vec<usize> = ["id=\"top\"", "id=\"deck\"", "id=\"real\"", "id=\"price\"", "id=\"order\""].iter().map(|s| { assert_eq!(h.matches(s).count(), 1, "{s}"); h.find(s).unwrap() }).collect(); assert!(at.is_sorted()); assert_eq!(h.matches("class=\"card ").count(), 5); }
#[test] fn it_sells_one_thing_and_promises_no_sales() { let h = fill(T, &offer(), Mode::Draft).unwrap(); for w in ["ERP", "EMQ", "Seedance", "Codex", "Claude", "월 50만원", "매출을 올", "최저가", "100%"] { assert!(!h.contains(w), "{w}"); } assert!(h.contains("매출은 보장하지 않습니다")); }
#[test] fn the_words_on_the_cards_are_the_words_in_the_film() { let h = fill(T, &offer(), Mode::Draft).unwrap(); let h: String = h.split('<').map(|p| p.split_once('>').map_or(p, |x| x.1)).collect(); for s in ["편집할 시간 없으면 AI로 영상 뽑지 마세요", "영상은 금방 나오는데 음성과 자막을 맞추다 하루가 다 가잖아요", "히옵은 대본부터 음성과 음악, 자막까지 한 곳에서 맞춰 MP4로 끝내요"] { assert!(h.contains(s), "{s}"); } }
#[test] fn the_consultant_is_offered_only_when_there_is_one() { let mut o = offer(); o.consult = None; assert!(!fill(T, &o, Mode::Draft).unwrap().contains("상담원")); o.consult = Some("https://cx.hi-ob.com".into()); assert!(fill(T, &o, Mode::Draft).unwrap().contains("https://cx.hi-ob.com")); }

// 심화 1차
#[test] fn the_seller_the_payment_and_the_keeping_time_are_the_owners_to_decide() { let mut o = offer(); for (k, n) in [("seller", "판매 주체"), ("pay", "결제 시점"), ("months", "개인정보 보관 기간"), ("privacy", "개인정보처리방침"), ("refund", "취소와 환불")] { o.undecided = vec![k.into()]; assert!(fill(T, &o, Mode::Publish).unwrap_err().contains(n)); } o.first.months = 6; assert!(fill(T, &o, Mode::Draft).unwrap().contains("6개월")); }
#[test] fn it_says_plainly_what_happens_and_what_it_does_not_have() { let h = fill(T, &offer(), Mode::Draft).unwrap(); for s in ["지금은 결제하지 않습니다", "히옵 광고도 같은 순서로", "고객 제품으로 만든 광고는 아직", "예시로 쓴 대본입니다", "제품 주소만 보내 주세요", "묶음으로, 3편에 19만원부터", "인터넷 주소 또는 가게 이름", "필라테스"] { assert!(h.contains(s), "{s}"); } for s in ["맞장구", "고르기만", "실제 제품 사진을 씁니다", "세로 영상 MP4"] { assert!(!h.contains(s), "{s}"); } }
#[test] fn a_name_not_in_the_list_of_open_values_is_a_mistake() { let mut o = offer(); o.undecided = vec!["dayz".into()]; assert!(fill(T, &o, Mode::Draft).unwrap_err().contains("dayz")); }
#[test] fn nothing_is_free_or_zero_by_mistake() { type Break = fn(&mut Offer); let breaks: [Break; 6] = [|o| o.first.won = 0, |o| o.first.times = 0, |o| o.first.seconds = 0, |o| o.first.days = 0, |o| o.first.months = 0, |o| o.packs[0].won = 0]; for b in breaks { let mut o = offer(); b(&mut o); assert!(fill(T, &o, Mode::Draft).is_err()); } }
#[test] fn letters_must_reach_the_owner_before_it_opens() { let mut o = offer(); o.undecided = vec!["letter".into()]; assert!(fill(T, &o, Mode::Publish).unwrap_err().contains("알림")); }
// 심화 2차
#[test] fn the_fault_is_shown_before_it_is_fixed() { let h = fill(T, &offer(), Mode::Draft).unwrap(); let at = |s: &str| h.find(s).unwrap_or_else(|| panic!("{s}")); let (c, d) = (&h[at("class=\"card c\"")..at("class=\"card d\"")], &h[at("class=\"card d\"")..at("class=\"card e\"")]); assert!(c.contains("컷은 금방인데") && !c.contains("영상은 금방 나오는데"), "고치기 전에 답이 먼저 나온다"); assert!(d.contains("컷은 금방인데") && d.contains("영상은 금방 나오는데")); assert_eq!(h.matches("class=\"phone").count(), 5); }
#[test] fn the_confirmed_refund_terms_stand_in_the_open_and_follow_the_values() {
    let mut o = offer(); assert!(!o.undecided.contains(&"refund".to_string())); o.first.days = 5; o.first.edits = 2;
    let h = fill(T, &o, Mode::Draft).unwrap(); let at = h.find("취소와 환불</h3>").expect("no refund terms"); let part = &h[at..at + h[at..].find("</ul>").unwrap()];
    for say in ["결제하시기 전에는 언제든 취소", "만들기 시작하기 전에는 전액", "마음이 바뀌어도 환불되지 않습니다", "영업일 5일 안에 완성하지 못하면", "두 번"] { assert!(part.contains(say), "{say}: {part}"); }
    assert!(h[..at].matches("<details").count() == h[..at].matches("</details>").count(), "hidden in a fold");
}
#[test] fn what_is_agreed_to_is_told_beside_the_box() {
    let mut o = offer(); o.first.months = 7; let h = fill(T, &o, Mode::Draft).unwrap();
    let form = &h[h.find("<form id=\"form\"").unwrap()..]; let told = &form[form.find("<details class=\"told\"").expect("nothing is told")..]; let told = &told[..told.find("</details>").unwrap()];
    for say in ["받는 것", "휴대폰 번호나 이메일", "쓰는 곳", "대본 안내, 주문 진행", "7개월 뒤 삭제", "동의하지 않으면"] { assert!(told.contains(say), "{say}"); }
}

// 새 홈
const HOME: &str = include_str!("../../home/page.html");
#[test] fn the_home_takes_its_price_from_the_same_place() { let mut o = offer(); o.first.won = 70_000; o.first.days = 5; let h = fill(HOME, &o, Mode::Publish).unwrap(); assert!(h.contains("7만원") && h.contains("\"price\":\"70000\"") && h.contains("영업일 5일")); assert!(!h.contains("5만원") && !h.contains("영업일 3일") && !h.contains("{{")); }
#[test] fn the_home_speaks_to_a_shop_owner() { let h = fill(HOME, &offer(), Mode::Publish).unwrap(); for w in ["MCP", "REST", "API", "JSON-RPC", "Codex", "객체", "워크스페이스", "LLM", "OpenAPI"] { assert!(!h.contains(w), "{w}"); } let at: Vec<usize> = ["id=\"what\"", "id=\"real\"", "class=\"steps\"", "id=\"price\"", "class=\"wrap erp\"", "class=\"wrap faq\"", "class=\"end\""].iter().map(|s| h.find(s).unwrap_or_else(|| panic!("{s}"))).collect(); assert!(at.windows(2).all(|w| w[0] < w[1]), "{at:?}"); }
#[test] fn the_examples_keep_the_rules_we_hold_the_machine_to() { let e: serde_json::Value = serde_json::from_str(hiob_video::page::EXAMPLES).unwrap(); let e = e.as_array().unwrap(); assert_eq!(e.len(), 4); for k in e { let l = k["lines"].as_array().unwrap(); assert_eq!(l.len(), 3); for x in l { for p in ["hook", "feel", "answer"] { let s = x[p].as_str().unwrap(); assert!(s.chars().count() < 45, "{s}"); for w in ["최고", "완벽", "효과", "보장", "!", "할인"] { assert!(!s.contains(w), "{s}"); } } } assert!(T.contains(l[0]["hook"].as_str().unwrap()), "/first와 같은 첫 예시"); } }
