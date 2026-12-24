// 그리기와 전달만 한다. 무엇을 써 줄지는 서버의 Rust가 정한다.
import "./analytics.mjs";
const $ = (id) => document.getElementById(id);
const OLD = { "#how": 1, "#workflow": 1, "#start": 1 };
if (OLD[location.hash]) location.replace(`/studio${location.search}${location.hash}`);
const EXAMPLES = JSON.parse($("examples").textContent), WAYS = ["거꾸로 말하기", "장면 떠올리기", "질문 던지기"], WAIT = window.LINES_WAIT || 45000;
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const what = $("what"), ask = $("ask"), door = $("door"), lit = $("lit"), loop = $("loop"), kinds = [...document.querySelectorAll("#kinds button")];
const START = { h: $("h").innerHTML, lead: $("lead").textContent };
let asking = null, shown = [], picked = null, turn = 0;

const text = (tag, words) => { const e = document.createElement(tag); e.textContent = words; return e; };
function light(parts, under) { lit.replaceChildren(...parts.map((p) => text("p", p))); $("under").textContent = under; loop.pause(); }
function speak(line, mine) {
  door.className = "door"; void door.offsetWidth; door.classList.add("on");
  light([line.hook, line.feel, line.answer], mine ? "사장님 제품으로 쓴 대본" : "예시 대본");
  picked = line;
  if (mine) remember();
}
// 접수로 가는 순간에 보이는 말과 제품만 들고 간다. 이 탭 안에만 둔다.
const put = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장이 막히면 빈 칸으로 간다 */ } };
function carry() { put("hiob-carry", { product: what.value.trim().replace(/\s+/g, " "), line: $("next").hidden ? "" : picked?.hook ?? "" }); }
document.addEventListener("click", (e) => { if (e.target.closest?.('a[href^="/first"]')) carry(); }, true);
addEventListener("pagehide", carry);
function remember() { if (shown.length) put("hiob-tried", { said: what.value.trim(), lines: shown, turn, at: shown.indexOf(picked) }); }
function pick(b, line, mine) { for (const x of $("picks").querySelectorAll("button")) x.setAttribute("aria-pressed", String(x === b)); speak(line, mine); }
function add(line, mine) {
  const li = document.createElement("li"), b = document.createElement("button"), wait = $("picks").querySelector(".wait");
  b.type = "button"; b.append(text("i", line.way ?? WAYS[shown.length]), text("b", line.hook)); const rest = text("span", `${line.feel} ${line.answer}`); rest.className = "rest"; b.append(rest); b.setAttribute("aria-pressed", "false");
  b.addEventListener("click", () => pick(b, line, mine)); li.append(b); shown.push(line);
  if (wait) wait.replaceWith(li); else $("picks").append(li);
  if (shown.length === 1) pick(b, line, mine);
}
/** 첫마디를 보일 자리를 연다. 아직 쓰는 중인 자리는 비워 둔다. */
function stage(mine, waiting, kind = "") {
  document.body.classList.remove("writing"); document.body.classList.toggle("shown", mine); document.body.classList.toggle("looking", !mine); shown = [];
  if (mine) { $("h").textContent = "이런 첫마디는 어떠세요?"; $("lead").textContent = "하나를 고르면 이어지는 말이 나옵니다. AI가 썼으니 사실과 다른 곳이 없는지 봐 주세요."; }
  $("kind").textContent = kind; $("kind").hidden = !kind;
  $("picks").replaceChildren(...Array.from({ length: waiting }, () => { const li = text("li", "쓰는 중"); li.className = "wait"; return li; }));
  $("picks").hidden = false; ask.hidden = $("kinds").hidden = $("free").hidden = mine; $("tools").hidden = $("next").hidden = !mine;
  // 적던 칸이 사라지므로 제목으로 옮겨 준다.
  if (mine && document.activeElement !== $("h")) $("h").focus({ preventScroll: true });
}
function show({ name, lines }, mine, at = 0) {
  stage(mine, 0, mine ? "" : `${name} 광고라면 이렇게 시작합니다. 예시로 쓴 대본입니다.`);
  for (const line of lines) add(line, mine);
  if (at > 0) $("picks").querySelectorAll("button")[at]?.click(); else if (mine) remember();
}
// 휴대폰에서는 바로 아래에 같은 영상이 있으니, 문에서 여러 가게의 첫마디를 차례로 보여 준다.
const narrow = matchMedia("(max-width: 860px)");
let teasing = 0;
function tease(n = 0) {
  clearTimeout(teasing); document.body.classList.toggle("teasing", narrow.matches);
  if (!narrow.matches || asking || shown.length) return;
  door.className = "door on"; light([EXAMPLES[n % EXAMPLES.length].lines[0].hook], `${EXAMPLES[n % EXAMPLES.length].name} 광고라면`);
  if (!still) teasing = setTimeout(() => { if (!asking && !shown.length) tease(n + 1); }, 3200);
}
narrow.addEventListener?.("change", () => { if (!asking && !shown.length) reset(); });
function reset() {
  asking?.abort(); asking = null; shown = []; picked = null;
  document.body.classList.remove("shown", "looking", "writing"); door.className = "door"; busy(false);
  $("h").innerHTML = START.h; $("lead").textContent = START.lead; $("under").textContent = "히옵이 AI로 만든 광고"; tease();
  $("kind").hidden = $("picks").hidden = $("tools").hidden = $("next").hidden = true; ask.hidden = $("kinds").hidden = $("free").hidden = false;
  for (const k of kinds) k.setAttribute("aria-pressed", "false");
  if (!still && !narrow.matches) loop.play().catch(() => {});
}
const up = () => { scrollTo({ top: 0, behavior: still ? "instant" : "smooth" }); };
kinds.forEach((k, i) => k.addEventListener("click", () => { reset(); problem(""); k.setAttribute("aria-pressed", "true"); show(EXAMPLES[i], false); }));
const forget = () => { try { sessionStorage.removeItem("hiob-tried"); } catch { /* 위와 같다 */ } };
$("again").addEventListener("click", () => { reset(); forget(); turn = 0; what.focus(); });
$("back").addEventListener("click", (e) => { e.preventDefault(); if (!$("next").hidden) return up(); reset(); up(); what.focus({ preventScroll: true }); });
$("more").addEventListener("click", () => { turn += 1; write(); });
// 휴대폰에서는 가족이나 동업자에게 바로 보낸다.
const sends = matchMedia("(pointer: coarse)").matches && Boolean(navigator.share);
if (sends) $("copy").textContent = "대본 보내기";
$("copy").addEventListener("click", async () => { if (!picked) return; const script = [picked.hook, picked.feel, picked.answer].join("\n"); if (sends) return void navigator.share({ text: script }).catch(() => {}); try { await navigator.clipboard.writeText(script); $("copy").textContent = "복사했습니다"; } catch { $("copy").textContent = "복사하지 못했습니다"; } setTimeout(() => { $("copy").textContent = "대본 복사"; }, 2000); });

function problem(say, code) {
  const e = $("what-e"); e.textContent = say;
  if (say) what.setAttribute("aria-invalid", "true"); else what.removeAttribute("aria-invalid");
  // 막힌 주소 뒤에 바로 이어 적게 줄을 바꿔 둔다.
  if (code === "words" && /\S\.\S/.test(what.value) && !/\s\S/.test(what.value.trim())) { what.value = `${what.value.trim()}\n`; grow(); }
  if (["full", "later", "words"].includes(code) && what.value.trim()) { const a = text("a", "그대로 맡기고 대본부터 받기"); a.href = "/first#order"; e.append(" ", a); }
}
const button = ask.querySelector("button"), label = button.textContent;
function busy(on) { button.disabled = on; button.textContent = on ? "쓰는 중" : label; door.classList.toggle("busy", on); $("picks").setAttribute("aria-busy", String(on)); }
what.addEventListener("input", () => problem(""));
// 한 줄 칸처럼 쓴다. 한글을 조합하는 중의 엔터는 보내지 않는다.
what.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); ask.requestSubmit(); } });
// 줄이 늘면 칸도 늘어난다.
function grow() { what.style.height = "auto"; what.style.height = `${Math.min(160, Math.max(52, what.scrollHeight))}px`; }
what.addEventListener("input", grow);
ask.addEventListener("submit", (event) => {
  event.preventDefault(); if (asking) return;
  if (!what.value.trim()) { problem("무엇을 파시는지 한 줄로 적어 주세요. 예: 부천에서 손만두를 팔아요. 새벽에 피를 직접 밀어요."); what.focus(); return; }
  turn = 0; write();
});
async function* rowsOf(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader(); let left = "";
  for (;;) {
    const { done, value } = await reader.read(), rows = (left + (value ?? "")).split("\n");
    left = done ? "" : rows.pop();
    for (const row of rows) if (row.trim()) yield JSON.parse(row);
    if (done) return;
  }
}
async function write() {
  const said = what.value.trim(), last = shown.length > 1 && !$("next").hidden ? { lines: shown, turn: turn - 1 } : null;
  reset(); problem(""); busy(true); document.body.classList.add("writing"); if ($("h").getBoundingClientRect().top < 0 || innerWidth <= 860) up();
  const mine = asking = new AbortController(), late = setTimeout(() => mine.abort(), WAIT);
  light(last ? ["다시 쓰고 있어요", "이번에는 다른 데서 시작해 봅니다."] : ["읽고 있어요", "어떤 말로 시작할지 찾고 있습니다."], "몇 초 걸립니다");
  if (last) { stage(true, 3); $("tools").hidden = $("next").hidden = true; }
  const failed = (say, code) => { reset(); if (last) { turn = Math.max(0, last.turn); show({ lines: last.lines }, true); $("lead").textContent = say; } else { problem(say, code); what.focus(); } };
  try {
    const r = await fetch("/lines", { method: "POST", signal: mine.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ what: said, turn }) });
    let answer = null;
    for await (const got of rowsOf(r.body)) {
      if (asking !== mine) return;
      if (got.read) light([got.read, "읽었습니다. 첫마디를 쓰고 있어요."], "몇 초 걸립니다");
      else if (got.line) { if (!shown.length) stage(true, 3); add(got.line, true); } else answer = got;
    }
    if (asking !== mine) return;
    if (!answer?.lines) return failed(answer?.error?.say || "답을 받지 못했어요. 다시 눌러 주세요.", answer?.error?.code || "later");
    asking = null; const at = Math.max(0, answer.lines.findIndex((l) => l.hook === picked?.hook));
    // 이미 보인 말이 그대로면 다시 그리지 않는다. 보던 사람을 방해하지 않는다.
    if (shown.length === answer.lines.length && shown.every((l, i) => l.hook === answer.lines[i].hook)) { for (const w of $("picks").querySelectorAll(".wait")) w.remove(); remember(); } else show(answer, true, at);
    busy(false); $("more").hidden = turn >= 2;
  } catch {
    if (asking === mine) failed("연결이 끊겼어요. 적으신 말은 그대로 있으니 다시 눌러 주세요.", "later");
  } finally { clearTimeout(late); }
}
// 접수 페이지에 갔다가 돌아오거나 새로 고쳐도 쓴 것이 남아 있다. 이 탭을 닫으면 사라진다.
try { const t = JSON.parse(sessionStorage.getItem("hiob-tried")); if (t?.lines?.length) { what.value = t.said; turn = t.turn; show({ lines: t.lines }, true, t.at); $("more").hidden = turn >= 2; } } catch { /* 남은 것이 없다 */ }
if (!shown.length) tease();

// 첫 화면 영상은 글이 먼저 그려진 뒤 소리 없이 돈다.
if (!still && !navigator.connection?.saveData) addEventListener("load", () => { if (!narrow.matches && !document.body.classList.contains("shown") && !asking) loop.play().catch(() => {}); }, { once: true });
// 보이지 않는 영상은 돌리지 않는다.
if (!still && "IntersectionObserver" in window) new IntersectionObserver(([e]) => { if (!e.isIntersecting) loop.pause(); else if (loop.currentTime > 0 && !door.classList.contains("on") && !asking) loop.play().catch(() => {}); }).observe(door);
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
