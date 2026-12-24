// 그리기와 전달만 한다. 접수 판단은 서버의 Rust가 한다.
import { uid } from "./uid.mjs";
const $ = (id) => document.getElementById(id);
const count = (event) => (window.dataLayer = window.dataLayer || []).push({ event });
const once = (event) => { let done = false; return () => { if (!done) { done = true; count(event); } }; };
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const last = (list) => list[list.length - 1];
// 소리를 못 불러오면 켜진 척하지 않는다. 사람이 멈춰서 끊긴 것은 잘못이 아니다.
let toastOff = 0;
function sorry() { silence(); const t = $("toast"); t.hidden = false; clearTimeout(toastOff); toastOff = setTimeout(() => { t.hidden = true; }, 5000); }
const sound = (m) => { m.play().catch((e) => { if (e.name !== "AbortError") sorry(); }); };

const film = $("film"), hold = $("hold"), loud = $("loud"), whole = $("whole"), watch = $("watch"), v1 = $("v1"), tune = $("tune"), voice = $("voice"), music = $("music"), was = $("was"), now = $("now");
const heard = once("video_sound_on"), ended = once("video_deck_end"), press = (b, on) => b.setAttribute("aria-pressed", String(on));

// 휴대폰 속 자막은 영상의 실제 시각을 따른다.
for (const v of document.querySelectorAll("[data-caps]")) { const caps = JSON.parse(v.dataset.caps), cap = v.parentElement.querySelector(".cap"); v.follow = () => { const said = last(caps.filter(([t]) => t <= v.currentTime)); cap.textContent = said ? said[1] : ""; }; }
const lane = document.querySelector(".lane"), head = lane.querySelector(".head"), cuts = [...lane.querySelectorAll("img")], CUTS = [0, 3.875, 8.833];
let drawing = 0;
function draw() { if (!current) return; if (current.contains(v1)) { v1.follow(); head.style.transform = `translateX(${(v1.currentTime / (v1.duration || 15.04)) * 100}%)`; const at = CUTS.filter((t) => t <= v1.currentTime).length - 1; cuts.forEach((c, i) => c.classList.toggle("here", i === at)); } if (current.contains(was)) (old() ? was : now).follow(); drawing = requestAnimationFrame(draw); }

// 덱: 제자리에 온 카드 하나만 진행한다. 지난 카드는 끝난 모습으로 뒤로 물러난다.
const cards = [...document.querySelectorAll(".card")], steps = [...document.querySelectorAll(".rail li")], passing = new Set();
let current = null, waiting = 0;
const old = () => was.parentElement.classList.contains("old");
function side(first, from = 0) { was.parentElement.classList.toggle("old", first); for (const v of [was, now]) { v.muted = true; v.pause(); } const v = first ? was : now; v.currentTime = from; if (!still) v.play().catch(() => {}); }
const PLAY = {
  c() { v1.currentTime = 0; if (!still) v1.play().catch(() => {}); },
  d(again) { if (again) return side(false); if (still) return side(false); side(true, 0.8); waiting = setTimeout(() => side(false), 2500); },
  e() { waiting = setTimeout(ended, 1200); if (whole.muted && !still) whole.play().catch(() => {}); },
};
// 손가락이 갈 곳을 실제 단추 자리에서 잰다.
function aim(card) { const hand = card.querySelector(".hand"), to = card.querySelector(".press"); if (!hand) return; let x = to.offsetWidth * 0.6, y = to.offsetHeight * 0.55; for (let e = to; e && e !== hand.parentElement; e = e.offsetParent) { x += e.offsetLeft; y += e.offsetTop; } for (const [k, v] of [["--x", x], ["--y", y], ["--x0", x + 90], ["--y0", y + 110]]) hand.style.setProperty(k, `${v}px`); }
function go(card, replay = false) {
  if (card === current && !replay) return;
  const from = cards.indexOf(current), to = cards.indexOf(card), back = !replay && to >= 0 && to < from;
  clearTimeout(waiting); silence();
  for (const m of [v1, was, now, whole]) m.pause();
  current = card;
  cards.forEach((c, i) => { c.classList.toggle("on", c === card); c.classList.toggle("under", i < to); c.style.setProperty("--k", Math.min(to - i, 3)); c.classList.toggle("seen", c === card && back); });
  steps.forEach((s, i) => { s.classList.toggle("here", i === to); s.classList.toggle("past", i < to); });
  if (!card) return;
  aim(card); PLAY[card.classList[1]]?.(back); cancelAnimationFrame(drawing); drawing = requestAnimationFrame(draw);
}
const inView = (c) => { const r = c.getBoundingClientRect(); const over = c.nextElementSibling?.getBoundingClientRect().top ?? Infinity; return Math.min(r.bottom, over) > innerHeight * 0.4 && r.top < innerHeight * 0.8; };
const listening = () => [v1, was, now, whole].some((v) => !v.muted && !v.paused) || !tune.paused;
const wide = matchMedia("(min-width: 1000px)");
let show;
function look() { show?.disconnect(); passing.clear(); show = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) passing.add(e.target); else passing.delete(e.target);
  // 듣고 있는 카드가 아직 보이면 자리를 빼앗지 않는다.
  if (current && listening() && inView(current)) return;
  const top = last(cards.filter((c) => passing.has(c)));
  if (top) go(top); else if (cards.every((c) => { const r = c.getBoundingClientRect(); return r.bottom < 0 || r.top > innerHeight; })) go(null);
}, { rootMargin: wide.matches ? "-35% 0px -64% 0px" : "-45% 0px -54% 0px" }); cards.forEach((c) => show.observe(c)); }
look(); if (wide.addEventListener) wide.addEventListener("change", look);
document.documentElement.classList.add("js");
// 가려진 카드의 단추가 초점을 받으면 그 카드를 앞으로 부른다.
$("deck").addEventListener("focusin", (e) => { const card = e.target.closest(".under"); if (!card) return; const list = card.parentElement, gap = parseFloat(getComputedStyle(list).rowGap) || 0; scrollTo(0, list.getBoundingClientRect().top + scrollY - 80 + cards.slice(0, cards.indexOf(card)).reduce((n, c) => n + c.offsetHeight + gap, 0)); });
// 글자를 크게 키워 카드가 화면보다 커지면 겹치지 않고 차례로 놓는다.
const fit = () => $("deck").classList.toggle("loose", cards.some((c) => c.offsetHeight > innerHeight - 70));
if (window.ResizeObserver) { const size = new ResizeObserver(fit); cards.forEach((c) => size.observe(c)); } addEventListener("resize", fit); fit();
cards.forEach((c) => c.querySelector(".again").addEventListener("click", () => { c.classList.remove("on"); void c.offsetWidth; go(c, true); }));

// 소리는 사람이 켤 때만, 한 번에 한 곳에서만 난다. 첫 버전의 목소리와 음악만 함께 들을 수 있다.
document.querySelectorAll(".solo,.hear").forEach((e) => (e.hidden = false));
const hear = [...document.querySelectorAll("[data-hear]")];
function silence(except) {
  if (except !== "mix") { v1.muted = true; tune.pause(); press(voice, false); press(music, false); }
  if (except !== "pair") { for (const v of [was, now]) { v.muted = true; v.loop = true; } hear.forEach((b) => press(b, false)); }
  if (except !== "whole") rest();
  if (except !== "film" && !film.muted) hush();
}
const mix = (b, on) => { silence("mix"); press(b, on); if (v1.paused) sound(v1); v1.muted = voice.getAttribute("aria-pressed") !== "true"; if (music.getAttribute("aria-pressed") === "true") { tune.currentTime = v1.currentTime; sound(tune); } else tune.pause(); if (on) heard(); };
for (const b of [voice, music]) b.addEventListener("click", () => { go(b.closest(".card")); mix(b, b.getAttribute("aria-pressed") !== "true"); });
v1.addEventListener("seeked", () => { if (!tune.paused) tune.currentTime = v1.currentTime; });
for (const b of hear) { const v = $(b.dataset.hear); b.addEventListener("click", () => { go(b.closest(".card")); const on = b.getAttribute("aria-pressed") !== "true"; clearTimeout(waiting); silence(); side(v === was); if (!on) return; press(b, true); v.muted = false; v.loop = false; sound(v); heard(); }); v.addEventListener("ended", () => { press(b, false); v.muted = true; v.loop = true; if (!still) v.play().catch(() => {}); }); }

// 첫 화면 영상: 글이 먼저 그려진 뒤 소리 없이 짧은 것만 되풀이한다. 소리를 켜면 전체를 처음부터 튼다.
const loop = film.getAttribute("src");
film.controls = false;
const mark = () => { hold.textContent = film.paused ? "보기" : "멈추기"; };
film.addEventListener("play", mark); film.addEventListener("pause", mark); mark();
hold.addEventListener("click", () => (film.paused ? film.play() : film.pause()));
function hush() { film.muted = true; film.loop = true; film.src = loop; loud.textContent = "소리 켜고 보기"; if (!still) film.play().catch(() => {}); }
loud.addEventListener("click", () => { if (!film.muted) return hush(); silence("film"); film.muted = false; film.loop = false; film.src = film.dataset.whole; sound(film); loud.textContent = "소리 끄기"; heard(); });
film.addEventListener("ended", hush);
if (!still) addEventListener("load", () => film.play().catch(() => {}), { once: true });

// 완성본: 소리 없이 짧게 돌다가, 누르면 처음부터 소리와 함께 전체를 튼다.
const short = whole.getAttribute("src");
whole.controls = false; whole.muted = true; whole.loop = true; watch.hidden = false;
function rest() { if (whole.muted) return; whole.muted = true; whole.loop = true; whole.controls = false; whole.src = short; watch.hidden = false; if (current === last(cards) && !still) whole.play().catch(() => {}); }
watch.addEventListener("click", () => { go(last(cards)); silence("whole"); whole.muted = false; whole.loop = false; whole.controls = true; whole.src = whole.dataset.whole; watch.hidden = true; sound(whole); heard(); });
whole.addEventListener("ended", rest);

// 휴대폰: 읽는 곳에서만 단추가 아래에 따라온다. 덱과 접수 칸에서는 비킨다.
const follow = $("follow"), seen = new Map();
const near = new IntersectionObserver((entries) => { for (const e of entries) seen.set(e.target, e.isIntersecting); follow.hidden = scrollY < 200 || [...seen.values()].some(Boolean); });
[document.querySelector(".hero"), $("deck"), $("order"), document.querySelector("footer")].forEach((e) => near.observe(e));

// 접수: 같은 접수는 다시 눌러도 같은 번호로 간다. 고쳐서 다시 보내면 서버가 바꿔 적는다.
// 측정 파일에는 접수 번호만 맡긴다. 연락처는 서버가 목록에서 찾는다.
const told = (order) => { const go = () => window.hiobTrack.lead({ id: order }); if (window.hiobTrack) go(); else document.addEventListener("hiob-track", go, { once: true }); };
const form = $("form"), button = form.querySelector("button");
const id = uid();
button.disabled = false;
// 먼저 적은 주소를 접수 칸으로 옮기고 연락처만 묻는다.
for (const start of document.querySelectorAll(".start")) start.addEventListener("submit", (event) => { event.preventDefault(); const typed = start.querySelector("input").value.trim(); if (typed) { changed(); form.product.value = typed; form.product.removeAttribute("aria-invalid"); $("product-e").textContent = ""; count("video_address"); } $("carried").hidden = !typed; $("order").scrollIntoView(); $(typed ? "reach" : "product").focus({ preventScroll: true }); });
// 홈에서 고른 첫마디와 제품을 가져온다. 돌아가 다시 고르고 왔을 수 있어 보일 때마다 새로 읽는다.
let picked = "";
const plainNote = $("carried").textContent;
function bring() {
  let c = null; try { c = JSON.parse(sessionStorage.getItem("hiob-carry")); } catch { /* 들고 온 것이 없다 */ }
  if (!c?.product || form.hidden || (c.product === form.product.value && (c.line || "") === picked)) return;
  form.product.value = c.product; picked = c.line || "";
  $("carried").textContent = picked ? `고르신 첫마디 “${picked}”와 적으신 내용을 옮겨 왔습니다. 연락처와 동의만 남았습니다.` : plainNote; $("carried").hidden = false;
  if (location.hash === "#order") { form.scrollIntoView({ block: "start" }); $("reach").focus({ preventScroll: true }); }
}
addEventListener("pageshow", bring);
// 제품을 바꾸면 먼저 고른 첫마디는 남의 말이 된다.
function changed() { try { sessionStorage.removeItem("hiob-carry"); } catch { /* 위와 같다 */ } if (picked) { picked = ""; $("carried").hidden = true; } $("carried").textContent = plainNote; }
form.product.addEventListener("input", changed);
const say = (field, text) => { const at = field && $(field); $(`${at ? field : "form"}-e`).textContent = text; if (at) { at.setAttribute("aria-invalid", "true"); at.focus(); } };
form.addEventListener("input", (e) => { e.target.removeAttribute("aria-invalid"); const m = $(`${e.target.id}-e`); if (m) m.textContent = ""; });
form.addEventListener("submit", async (event) => {
  event.preventDefault(); if (button.disabled) return;
  form.querySelectorAll(".err").forEach((e) => (e.textContent = "")); button.disabled = true;
  const label = button.textContent, stop = new AbortController(), late = setTimeout(() => stop.abort(), window.ORDER_WAIT || 15000); button.textContent = "보내는 중";
  try {
    const r = await fetch("/first/ask", { method: "POST", signal: stop.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ id, product: form.product.value, reach: form.reach.value, agree: form.agree.checked, line: picked, trap: form.trap.value }) });
    const answer = await r.json();
    if (!r.ok || answer.id !== id) return say(answer.error?.field, answer.error?.say || "접수를 확인하지 못했어요. 다시 눌러 주세요.");
    try { sessionStorage.removeItem("hiob-carry"); } catch { /* 위와 같다 */ } $("got-reach").textContent = answer.reach; $("got-id").textContent = id.slice(0, 8).toUpperCase();
    form.hidden = true; follow.remove(); $("turn").hidden = true; $("o").textContent = "이제 히옵 차례입니다"; document.querySelectorAll(".start").forEach((s) => (s.hidden = true)); $("got").hidden = false; $("got").focus({ preventScroll: true }); $("got").scrollIntoView({ block: "center" }); count("video_order"); told(id);
  } catch { say("", "연결이 끊겼어요. 적으신 내용은 그대로 있으니 다시 눌러 주세요."); } finally { clearTimeout(late); button.disabled = false; button.textContent = label; }
});
