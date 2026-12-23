// 그리기와 전달만 한다. 접수 판단은 서버의 Rust가 한다.
import "./analytics.mjs";
const $ = (id) => document.getElementById(id);
const count = (event) => (window.dataLayer = window.dataLayer || []).push({ event });
const once = (event) => { let done = false; return () => { if (!done) { done = true; count(event); } }; };
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("js");

// 덱: 들어오면 진행하고, 완전히 나갔다가 다시 오면 처음부터 보여 준다.
const cards = [...document.querySelectorAll(".card")];
const ended = once("video_deck_end");
const show = new IntersectionObserver((entries) => { for (const e of entries) {
  const on = e.intersectionRatio >= 0.35;
  if (on) e.target.classList.add("on"); else if (!e.isIntersecting) e.target.classList.remove("on");
  for (const v of e.target.querySelectorAll("video[loop]")) if (on && !still) v.play().catch(() => {}); else v.pause();
  if (on && e.target === cards.at(-1)) ended();
} }, { threshold: [0, 0.35] });
cards.forEach((c) => show.observe(c));

// 첫 화면 영상: 글이 먼저 그려진 뒤 소리 없이 시작한다.
const film = $("film"), hold = $("hold"), loud = $("loud"), heard = once("video_sound_on");
film.controls = false; film.parentElement.querySelector(".film-keys").hidden = false;
const mark = () => { hold.textContent = film.paused ? "보기" : "멈추기"; };
film.addEventListener("play", mark); film.addEventListener("pause", mark); mark();
hold.addEventListener("click", () => (film.paused ? film.play() : film.pause()));
loud.addEventListener("click", () => { const on = film.muted; film.muted = !on; if (on) { quiet(film); film.currentTime = 0; film.play(); heard(); } loud.textContent = on ? "소리 끄기" : "소리 켜고 처음부터"; });
if (!still) addEventListener("load", () => film.play().catch(() => {}), { once: true });
$("whole").addEventListener("play", () => { quiet($("whole")); heard(); });

// 소리는 한 번에 하나만 난다.
const hear = [...document.querySelectorAll("[data-hear]")];
function quiet(but) { for (const m of document.querySelectorAll("audio,#whole")) if (m !== but) m.pause(); if (but !== film && !film.muted) { film.muted = true; loud.textContent = "소리 켜고 처음부터"; } }
for (const b of hear) { const a = $(b.dataset.hear); b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => { if (a.paused) { quiet(a); a.currentTime = 0; a.play(); } else a.pause(); });
  a.addEventListener("play", () => b.setAttribute("aria-pressed", "true")); for (const e of ["pause", "ended"]) a.addEventListener(e, () => b.setAttribute("aria-pressed", "false")); }

// 접수: 같은 접수는 다시 눌러도 같은 번호로 간다.
const form = $("form"), id = crypto.randomUUID(), button = form.querySelector("button");
const say = (field, text) => { const at = field && $(field); $(`${at ? field : "form"}-e`).textContent = text; if (at) { at.setAttribute("aria-invalid", "true"); at.focus(); } };
form.addEventListener("input", (e) => { e.target.removeAttribute("aria-invalid"); const m = $(`${e.target.id}-e`); if (m) m.textContent = ""; });
form.addEventListener("submit", async (event) => {
  event.preventDefault(); if (button.disabled) return;
  form.querySelectorAll(".err").forEach((e) => (e.textContent = "")); button.disabled = true;
  try {
    const r = await fetch("/video/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, product: form.product.value, reach: form.reach.value, agree: form.agree.checked, site: form.site.value }) });
    const answer = await r.json();
    if (!r.ok) return say(answer.error.field, answer.error.say);
    $("got-reach").textContent = form.reach.value.trim(); $("got-id").textContent = id.slice(0, 8);
    form.hidden = true; $("got").hidden = false; $("got").focus(); count("video_order");
  } catch { say("", "연결이 끊겼어요. 적으신 내용은 그대로 있으니 다시 눌러 주세요."); } finally { button.disabled = false; }
});
