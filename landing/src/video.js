// 그리기와 전달만 한다. 접수 판단은 서버의 Rust가 한다.
import "./analytics.mjs";
const $ = (id) => document.getElementById(id);
const count = (event) => (window.dataLayer = window.dataLayer || []).push({ event });
const once = (event) => { let done = false; return () => { if (!done) { done = true; count(event); } }; };
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("js");

// 덱: 화면 가운데를 지나는 카드 가운데 맨 위에 놓인 하나만 진행한다.
const cards = [...document.querySelectorAll(".card")], middle = new Set(), ended = once("video_deck_end");
let now = null;
// 손가락이 갈 곳을 실제 단추 자리에서 잰다.
function aim(card) { const hand = card.querySelector(".hand"), to = card.querySelector(".press"); if (!hand) return; const s = hand.parentElement.getBoundingClientRect(), t = to.getBoundingClientRect(), x = t.left - s.left + t.width * 0.6, y = t.top - s.top + t.height * 0.55; for (const [k, v] of [["--x", x], ["--y", y], ["--x0", x + 90], ["--y0", y + 110]]) hand.style.setProperty(k, `${v}px`); }
function turn(card) { if (card === now) return; for (const c of cards) { const on = c === card; if (on) aim(c); c.classList.toggle("on", on); for (const v of c.querySelectorAll("video[loop]")) if (on && !still) v.play().catch(() => {}); else v.pause(); } now = card; if (card === cards.at(-1)) ended(); }
const show = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) middle.add(e.target); else middle.delete(e.target); const top = cards.filter((c) => middle.has(c)).at(-1); if (top) turn(top); else if (cards.every((c) => { const r = c.getBoundingClientRect(); return r.bottom < 0 || r.top > innerHeight; })) turn(null); }, { rootMargin: "-50% 0px -49% 0px" });
cards.forEach((c) => { show.observe(c); c.querySelector(".again").addEventListener("click", () => { turn(null); void c.offsetWidth; turn(c); }); });

// 첫 화면 영상: 글이 먼저 그려진 뒤 소리 없이 짧은 것만 되풀이한다. 소리를 켜면 전체를 처음부터 튼다.
const film = $("film"), hold = $("hold"), loud = $("loud"), whole = $("whole"), watch = $("watch"), heard = once("video_sound_on"), loop = film.getAttribute("src");
film.controls = false; film.parentElement.querySelector(".film-keys").hidden = false;
const mark = () => { hold.textContent = film.paused ? "보기" : "멈추기"; };
film.addEventListener("play", mark); film.addEventListener("pause", mark); mark();
hold.addEventListener("click", () => (film.paused ? film.play() : film.pause()));
function hush() { if (film.muted) return; film.muted = true; film.loop = true; film.src = loop; loud.textContent = "소리 켜고 전체 보기"; if (!still) film.play().catch(() => {}); }
loud.addEventListener("click", () => { if (!film.muted) return hush(); quiet(film); film.muted = false; film.loop = false; film.src = film.dataset.whole; film.play(); loud.textContent = "소리 끄기"; heard(); });
film.addEventListener("ended", hush);
if (!still) addEventListener("load", () => film.play().catch(() => {}), { once: true });

// 완성본: 단추가 자막을 가리지 않게, 틀기 시작하면 조작 줄을 보여 준다.
whole.controls = false; watch.hidden = false;
watch.addEventListener("click", () => { whole.controls = true; whole.play(); });
whole.addEventListener("play", () => { watch.hidden = true; quiet(whole); if (!whole.muted) heard(); });
whole.addEventListener("ended", () => { watch.hidden = false; whole.controls = false; });

// 휴대폰: 첫 단추가 지나가면 아래에 따라오고, 접수 칸에서는 비킨다.
const follow = $("follow"), seen = new Map();
const near = new IntersectionObserver((entries) => { for (const e of entries) seen.set(e.target, e.isIntersecting); follow.hidden = scrollY < 200 || [...seen.values()].some(Boolean); }, { threshold: 0 });
[document.querySelector(".hero .go"), $("order"), document.querySelector("footer")].forEach((e) => near.observe(e));

// 소리는 한 번에 하나만 난다.
const hear = [...document.querySelectorAll("[data-hear]")];
function quiet(but) { for (const m of document.querySelectorAll("audio,#whole")) if (m !== but) m.pause(); if (but !== film) hush(); }
for (const b of hear) { const a = $(b.dataset.hear); b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => { if (a.paused) { quiet(a); a.currentTime = 0; a.play(); } else a.pause(); });
  a.addEventListener("play", () => b.setAttribute("aria-pressed", "true")); for (const e of ["pause", "ended"]) a.addEventListener(e, () => b.setAttribute("aria-pressed", "false")); }

// 접수: 같은 접수는 다시 눌러도 같은 번호로 간다. 고쳐서 다시 보내면 서버가 바꿔 적는다.
const form = $("form"), button = form.querySelector("button");
const id = crypto.randomUUID?.() ?? [...crypto.getRandomValues(new Uint8Array(16))].map((b, i) => ([4, 6, 8, 10].includes(i) ? "-" : "") + b.toString(16).padStart(2, "0")).join("");
button.disabled = false;
const say = (field, text) => { const at = field && $(field); $(`${at ? field : "form"}-e`).textContent = text; if (at) { at.setAttribute("aria-invalid", "true"); at.focus(); } };
form.addEventListener("input", (e) => { e.target.removeAttribute("aria-invalid"); const m = $(`${e.target.id}-e`); if (m) m.textContent = ""; });
form.addEventListener("submit", async (event) => {
  event.preventDefault(); if (button.disabled) return;
  form.querySelectorAll(".err").forEach((e) => (e.textContent = "")); button.disabled = true;
  try {
    const r = await fetch("/first/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, product: form.product.value, reach: form.reach.value, agree: form.agree.checked, trap: form.trap.value }) });
    const answer = await r.json();
    if (!r.ok || answer.id !== id) return say(answer.error?.field, answer.error?.say || "접수를 확인하지 못했어요. 다시 눌러 주세요.");
    $("got-reach").textContent = answer.reach; $("got-id").textContent = id.slice(0, 8).toUpperCase();
    form.hidden = true; follow.remove(); $("got").hidden = false; $("got").focus({ preventScroll: true }); $("got").scrollIntoView({ block: "center" }); count("video_order");
  } catch { say("", "연결이 끊겼어요. 적으신 내용은 그대로 있으니 다시 눌러 주세요."); } finally { button.disabled = false; }
});
