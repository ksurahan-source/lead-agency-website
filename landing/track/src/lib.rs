//! 손님 행동 측정의 규칙. 이름, 보내도 되는 페이지, 쿠키, 주소 다듬기를 여기서만 정한다.
//! 브라우저 파일(landing/src/track.mjs)은 `rules()`가 만든 표를 읽어 그대로 따른다.
use serde::Serialize;

#[derive(Serialize, Clone, Copy)]
pub struct Act {
    pub key: &'static str,
    /// Meta에 보내는 이름. `own`이면 Meta가 정한 이름이 아니라 우리가 붙인 이름이다.
    pub meta: &'static str,
    pub own: bool,
    /// Google 측정에 남는 이름.
    pub google: &'static str,
    /// Meta에는 같은 묶음에서 페이지마다 가장 먼저 한 것 하나만 보낸다.
    pub group: &'static str,
    /// 광고의 목표로 셀 행동. 놓치지 않게 서버로도 보낸다.
    pub goal: bool,
    /// 브라우저가 막혀도 서버로 한 번 더 알린다.
    pub server: bool,
}
const fn act(key: &'static str, meta: &'static str, own: bool, google: &'static str, group: &'static str, goal: bool, server: bool) -> Act { Act { key, meta, own, google, group, goal, server } }
pub const ACTS: [Act; 10] = [
    act("arrive", "PageView", false, "page_view", "", false, true),
    act("half", "ViewContent", false, "scroll_depth", "interest", false, false),
    act("stay", "ViewContent", false, "stay_duration", "interest", false, false),
    act("watch", "ViewContent", false, "watch_film", "interest", false, false),
    act("press", "PressStart", true, "press_start", "", false, false),
    act("begin", "BeginForm", true, "begin_form", "", false, false),
    act("contact", "Contact", false, "Contact", "", true, true),
    act("lead", "Lead", false, "generate_lead", "", true, true),
    // 가입 칸을 보내 확인 메일이 나간 때. Google은 이때 센다.
    act("applied", "SignupSent", true, "sign_up", "", false, false),
    // 메일의 링크로 확인을 끝낸 때. Studio와 ERP의 서버가 알린다. 브라우저는 보내지 않는다.
    act("signup", "CompleteRegistration", false, "", "", true, true),
];

/// 한 줄이 한 자리다. 가장 길게 맞는 줄을 따른다. `product`가 없으면 재지 않는다.
#[derive(Serialize)]
pub struct Place { host: &'static str, path: &'static str, only: bool, product: Option<&'static str> }
const fn on(host: &'static str, path: &'static str, only: bool, product: &'static str) -> Place { Place { host, path, only, product: Some(product) } }
const fn off(host: &'static str, path: &'static str) -> Place { Place { host, path, only: false, product: None } }
const SITE: &str = "hi-ob.com"; const STUDIO: &str = "studio.hi-ob.com"; const ERP: &str = "erp.hi-ob.com";
pub const PLACES: [Place; 18] = [
    on(SITE, "", false, "ads"), on(SITE, "/", true, "home"), on(SITE, "/erp", true, "erp"), on(SITE, "/studio", true, "studio"), on(SITE, "/first", true, "video"),
    on(SITE, "/blog", false, "blog"), on(SITE, "/help", false, "help"), on(SITE, "/mcp", true, "help"), on(SITE, "/watch", false, "home"),
    on(SITE, "/privacy", true, "home"), on(SITE, "/terms", true, "home"),
    off(SITE, "/admin"), off(SITE, "/agent"), off(SITE, "/api"),
    // Studio와 ERP는 적힌 곳만 잰다. 로그인한 뒤의 화면에는 고객 회사의 자료가 있다.
    on(STUDIO, "/welcome", true, "studio"), on(STUDIO, "/pricing", true, "studio"), on(STUDIO, "/studio/signup", true, "studio"),
    on(ERP, "/signup", true, "erp"),
];
fn tidy(path: &str) -> &str { if path.len() > 1 { path.trim_end_matches('/') } else { path } }
pub fn place(host: &str, path: &str) -> Option<&'static str> {
    let path = tidy(path);
    PLACES.iter().filter(|p| p.host == host && (p.path == path || !p.only && path.strip_prefix(p.path).is_some_and(|rest| rest.starts_with('/'))))
        .max_by_key(|p| p.path.len()).and_then(|p| p.product)
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Answer { None, Yes, No }
/// 동의했고 브라우저가 추적을 거부하지 않을 때만 보낸다.
pub fn may_send(answer: Answer, refused: bool) -> bool { answer == Answer::Yes && !refused }

/// 주소에 남겨도 되는 광고 꼬리. 나머지는 모두 뗀다.
pub const TAILS: [&str; 27] = [
    "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "utm_id", "fbclid", "gclid", "gbraid", "wbraid", "gad_source", "gad_campaignid", "srsltid", "ttclid",
    "NaPm", "n_media", "n_query", "n_rank", "n_ad_group", "n_ad", "n_keyword_id", "n_keyword", "n_campaign_type", "n_match", "nl-query", "nl-au", "plan",
];
/// 광고를 누른 번호. 주소가 길어도 이것만은 온전히 지킨다.
pub const CLICKS: [&str; 8] = ["fbclid", "gclid", "gbraid", "wbraid", "ttclid", "gad_source", "gad_campaignid", "NaPm"];
/// 바깥 태그가 도는 격리 창의 주소. 우리 페이지와 달라야 페이지 안을 볼 수 없다.
pub const FRAME: &str = "https://tags.hi-ob.com";
pub fn clean(address: &str) -> String {
    let bare = address.split('#').next().unwrap_or_default();
    let Some((at, tail)) = bare.split_once('?') else { return bare.to_string() };
    let kept: Vec<&str> = tail.split('&').filter(|p| TAILS.contains(&p.split('=').next().unwrap_or_default())).collect();
    if kept.is_empty() { at.to_string() } else { format!("{at}?{}", kept.join("&")) }
}

/// 누르면 "시작하려는 뜻"으로 보는 곳. 앞부분이 맞으면 된다.
pub const STARTS: [&str; 7] = ["https://hi-ob.com/first", "https://hi-ob.com/lead", "https://hi-ob.com/growth", "https://studio.hi-ob.com/studio/signup", "https://studio.hi-ob.com/start", "https://erp.hi-ob.com/signup", "https://studio.hi-ob.com/pricing"];
/// 누르면 "연락"으로 보는 곳과 그 이름.
pub const CONTACTS: [(&str, &str); 5] = [("tel:", "phone"), ("mailto:", "mail"), ("sms:", "phone"), ("https://open.kakao.com/", "kakao"), ("https://pf.kakao.com/", "kakao")];
/// 답, 눌러 온 광고, 손님 번호를 담는 쿠키의 이름.
pub const COOKIE: &str = "hiob-cookies"; pub const SOURCE: &str = "hiob_src"; pub const VISITOR: &str = "hiob_v";
/// "안 함"의 표시. 서버는 이 쿠키를 다시 적지 않으므로, 늦게 온 응답이 "안 함"을 되돌리지 못한다.
pub const REFUSED: &str = "hiob-no";
/// 동의한 채로 한 접수의 번호. 동의를 거두면 그 접수의 결제도 알리지 않게 하는 데만 쓴다.
pub const ORDERS: &str = "hiob_o";
pub const STAY_SECONDS: u32 = 180; pub const HALF: u32 = 50; pub const COOKIE_DAYS: u32 = 180;

/// 한글 이름에서 성을 가르는 표. 표에 없는 글자로 시작하면 사람 이름으로 보지 않는다(가게 이름일 수 있다).
pub const FAMILY: &str = "김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민나진지엄채원천방공현함변염여추도소석선설마길연위왕금옥육인맹제모탁어은";
/// 두 글자 성.
pub const FAMILY_TWO: [&str; 8] = ["남궁", "황보", "제갈", "선우", "독고", "사공", "서문", "동방"];

#[derive(Serialize)]
struct Rules { frame: &'static str, clicks: &'static [&'static str], acts: Vec<Act>, places: &'static [Place], tails: &'static [&'static str], starts: &'static [&'static str], contacts: &'static [(&'static str, &'static str)], stay: u32, half: u32, cookie: Cookie, source: &'static str, visitor: &'static str, refused: &'static str, orders: &'static str }
#[derive(Serialize)]
struct Cookie { name: &'static str, domain: &'static str, days: u32 }
pub fn rules() -> String {
    serde_json::to_string_pretty(&Rules { frame: FRAME, clicks: &CLICKS, acts: ACTS.to_vec(), places: &PLACES, tails: &TAILS, starts: &STARTS, contacts: &CONTACTS, stay: STAY_SECONDS, half: HALF, cookie: Cookie { name: COOKIE, domain: SITE, days: COOKIE_DAYS }, source: SOURCE, visitor: VISITOR, refused: REFUSED, orders: ORDERS }).unwrap_or_default()
}
/// 브라우저 파일이 같은 답을 내는지 대조할 문제와 답.
pub fn cases() -> String {
    let hosts = [SITE, STUDIO, ERP, "make.hi-ob.com"]; let paths = ["/", "/erp", "/erp/", "/erp/x", "/first", "/first/x", "/lead", "/blog", "/blog/a", "/help/a/b", "/mcp", "/watch/hiob", "/admin", "/admin/x", "/administrator", "/agent", "/api/x", "/welcome", "/pricing", "/pricing/x", "/studio", "/studio/signup", "/studio/login", "/signup", "/signup/", "/signupx", "/login", "/project/1"];
    let places: Vec<_> = hosts.iter().flat_map(|h| paths.iter().map(move |p| serde_json::json!([h, p, place(h, p)]))).collect();
    let addresses: Vec<_> = ["https://hi-ob.com/", "https://hi-ob.com/lead?token=a&utm_source=m&fbclid=F&email=a@b.kr#x", "https://studio.hi-ob.com/studio/signup?next=/p", "https://hi-ob.com/?gclid=G&&x"].iter().map(|a| serde_json::json!([a, clean(a)])).collect();
    serde_json::to_string(&serde_json::json!({"places": places, "addresses": addresses})).unwrap_or_default()
}
/// 기록 서버(lib/measureRules.js)가 받아 줄 이름과 남길 꼬리.
pub fn server() -> String {
    let named = |keep: fn(&Act) -> bool| ACTS.iter().filter(|a| a.server && keep(a)).map(|a| a.meta).collect::<Vec<_>>();
    let mut products: Vec<&str> = Vec::new();
    for p in PLACES.iter().filter_map(|p| p.product) { if !products.contains(&p) { products.push(p) } }
    let lists = [("EVENTS", named(|_| true)), ("WITH_CONTACT", named(|a| a.goal && a.key != "contact")), ("OURS_ONLY", named(|a| a.google.is_empty())), ("PRODUCTS", products), ("HOSTS", vec![SITE, STUDIO, ERP]), ("TAILS", TAILS.to_vec()), ("FAMILY_TWO", FAMILY_TWO.to_vec())];
    let words = [("COOKIE", COOKIE), ("SOURCE", SOURCE), ("VISITOR", VISITOR), ("REFUSED", REFUSED), ("FAMILY", FAMILY)];
    let mut out = String::from("// landing/track의 Rust가 만든 파일. 고치지 말고 landing/track/make.sh를 돌린다.\n");
    for (name, list) in lists { out += &format!("export const {name} = {};\n", serde_json::to_string(&list).unwrap_or_default()); }
    for (name, word) in words { out += &format!("export const {name} = \"{word}\";\n"); }
    out
}
