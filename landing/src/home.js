// 그리기와 전달만 한다. 무엇을 써 줄지는 서버의 Rust가 정한다.
import "./analytics.mjs";
const $ = (id) => document.getElementById(id);
const OLD = { "#how": 1, "#workflow": 1, "#start": 1 };
if (OLD[location.hash]) location.replace(`/studio${location.hash}`);
const EXAMPLES = JSON.parse($("examples").textContent), WAYS = ["뒤집기", "장면", "질문"], WAIT = window.LINES_WAIT || 45000;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const what = $("what"), ask = $("ask"), door = $("door"), lit = $("lit"), loop = $("loop"), kinds = [...document.querySelectorAll("#kinds button")];
const START = { h: $("h").innerHTML, lead: $("lead").textContent };
let asking = null;

const text = (tag, words) => { const e = document.createElement(tag); e.textContent = words; return e; };
function light(parts, under) { lit.replaceChildren(...parts.map((p) => text("p", p))); $("under").textContent = under; loop.pause(); }
function speak(line, mine) {
  door.className = "door"; void door.offsetWidth; door.classList.add("on");
  light([line.hook, line.feel, line.answer], mine ? "사장님 제품으로 쓴 대본" : "예시 대본");
  if (mine) carry(line);
}
// 고른 말과 제품을 접수 칸으로 들고 간다. 이 탭 안에만 둔다.
function carry(line) { try { sessionStorage.setItem("hiob-carry", JSON.stringify({ product: what.value.trim(), line: line?.hook ?? "" })); } catch { /* 저장이 막히면 빈 칸으로 간다 */ } }
function show({ name, lines }, mine) {
  document.body.classList.add("shown");
  $("h").textContent = mine ? "이런 첫마디는 어떠세요?" : `${name} 광고라면, 이렇게 시작합니다`;
  $("lead").textContent = mine ? "하나를 고르면 이어지는 말이 나옵니다. AI가 썼으니 사실과 다른 곳이 없는지 봐 주세요." : "예시로 쓴 대본입니다. 이제 사장님 제품으로 해 보세요.";
  $("picks").replaceChildren(...lines.map((line, i) => {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button"; b.append(text("i", line.way ?? WAYS[i]), text("b", line.hook)); b.setAttribute("aria-pressed", String(!i));
    b.addEventListener("click", () => { for (const x of $("picks").querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b)); speak(line, mine); });
    li.append(b); return li;
  }));
  $("picks").hidden = false; $("next").hidden = !mine; ask.hidden = mine; $("kinds").hidden = mine; $("free").hidden = mine;
  speak(lines[0], mine);
}
function reset() {
  asking?.abort(); asking = null;
  document.body.classList.remove("shown"); door.className = "door"; busy(false);
  $("h").innerHTML = START.h; $("lead").textContent = START.lead; $("under").textContent = "히옵이 AI로 만든 광고";
  $("picks").hidden = $("next").hidden = true; ask.hidden = $("kinds").hidden = $("free").hidden = false;
  for (const k of kinds) k.setAttribute("aria-pressed", "false");
  if (!still) loop.play().catch(() => {});
}
const up = () => { scrollTo({ top: 0, behavior: still ? "instant" : "smooth" }); };
kinds.forEach((k, i) => k.addEventListener("click", () => { reset(); problem(""); k.setAttribute("aria-pressed", "true"); show(EXAMPLES[i], false); if ($("h").getBoundingClientRect().top < 0) up(); }));
$("again").addEventListener("click", () => { reset(); what.focus(); });
$("back").addEventListener("click", (e) => { e.preventDefault(); reset(); up(); what.focus({ preventScroll: true }); });

function problem(say, code) {
  const e = $("what-e"); e.textContent = say;
  if (say) what.setAttribute("aria-invalid", "true"); else what.removeAttribute("aria-invalid");
  if (["full", "later", "words"].includes(code) && what.value.trim()) { const a = text("a", "이대로 맡기고 대본 받기"); a.href = "/first#order"; a.addEventListener("click", () => carry()); e.append(" ", a); }
}
const button = ask.querySelector("button"), label = button.textContent;
function busy(on) { button.disabled = on; button.textContent = on ? "쓰는 중" : label; door.classList.toggle("busy", on); }
what.addEventListener("input", () => problem(""));
// 한 줄 칸처럼 쓴다. 한글을 조합하는 중의 엔터는 보내지 않는다.
what.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); ask.requestSubmit(); } });
ask.addEventListener("submit", async (event) => {
  event.preventDefault(); if (asking) return;
  const said = what.value.trim();
  if (!said) { problem("제품 주소를 붙여 넣거나, 무엇을 파시는지 한 줄로 적어 주세요."); what.focus(); return; }
  reset(); problem(""); busy(true);
  const mine = asking = new AbortController(), late = setTimeout(() => mine.abort(), WAIT);
  light(["읽고 있어요", "어떤 말로 시작할지 찾고 있습니다."], "몇 초 걸립니다");
  try {
    const r = await fetch("/lines", { method: "POST", signal: mine.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ what: said }) });
    let left = "", answer = null;
    for (const reader = r.body.pipeThrough(new TextDecoderStream()).getReader(); ;) {
      const { done, value } = await reader.read(); left += value ?? "";
      const rows = left.split("\n"); left = done ? "" : rows.pop();
      for (const row of rows) if (row.trim()) { const got = JSON.parse(row); if (got.read) light([got.read, "읽었습니다. 첫마디를 쓰고 있어요."], "몇 초 걸립니다"); else answer = got; }
      if (done) break;
    }
    if (asking !== mine) return;
    asking = null; busy(false);
    if (answer?.lines) { show(answer, true); $("h").focus({ preventScroll: true }); if ($("h").getBoundingClientRect().top < 0) up(); return; }
    reset(); problem(answer?.error?.say || "답을 받지 못했어요. 다시 눌러 주세요.", answer?.error?.code || "later"); what.focus();
  } catch {
    if (asking !== mine) return;
    reset(); problem("연결이 끊겼어요. 적으신 말은 그대로 있으니 다시 눌러 주세요.", "later");
  } finally { clearTimeout(late); }
});

// 첫 화면 영상은 글이 먼저 그려진 뒤 소리 없이 돈다.
if (!still && !navigator.connection?.saveData) addEventListener("load", () => { if (!document.body.classList.contains("shown") && !asking) loop.play().catch(() => {}); }, { once: true });
// 완성본은 눌렀을 때만 받아서 소리와 함께 튼다.
const film = $("film"), play = $("play"), rows = [...$("lines").children];
play.addEventListener("click", () => { if (!film.getAttribute("src")) film.src = film.dataset.src; if (film.paused) film.play().catch(() => { play.textContent = "다시 눌러 주세요"; }); else film.pause(); });
film.addEventListener("play", () => { play.textContent = "멈추기"; $("lines").classList.add("said"); });
film.addEventListener("pause", () => { play.textContent = film.ended ? "다시 보기" : "이어서 보기"; if (film.ended) { $("lines").classList.remove("said"); rows.forEach((p) => p.classList.remove("now")); } });
film.addEventListener("timeupdate", () => { if (film.ended) return; const n = film.currentTime > 8.8 ? 2 : film.currentTime > 3.8 ? 1 : 0; rows.forEach((p, i) => p.classList.toggle("now", i === n)); });
const menu = document.querySelector(".menu");
menu.addEventListener("click", (e) => { if (e.target.closest("a")) menu.open = false; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.open) { menu.open = false; menu.querySelector("summary").focus(); } });
document.addEventListener("click", (e) => { if (!menu.contains(e.target)) menu.open = false; });
