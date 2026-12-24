// 쿠키를 묻는 창. 페이지의 모양에 물들지 않게 따로 둔다.
const WORDS = {
  ko: ["쿠키를 써도 될까요?", "동의하시면 방문 기록을 Meta와 Google에, 접수나 가입하신 이름과 연락처를 암호화해 Meta에 보내 광고 성과를 확인합니다. 동의하지 않아도 모두 이용하실 수 있습니다.", "자세히", "동의 안 함", "동의", "방문 기록을 Meta와 Google에, 남기신 이름과 연락처는 암호화해 Meta에 보내 광고 성과를 봅니다."],
  en: ["May we use cookies?", "If you agree, we send your visit to Meta and Google, and an encrypted copy of the name and contact you leave to Meta, to see which ads work. Everything works without it.", "Details", "No thanks", "Agree", "We send your visit to Meta and Google, and an encrypted copy of your name and contact to Meta, to see which ads work."],
};
const LOOK = `:host{all:initial}section{position:fixed;z-index:2147483000;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));width:min(420px,calc(100vw - 32px));box-sizing:border-box;padding:20px;border-radius:18px;background:#fffdf8;color:#1c1917;box-shadow:0 16px 64px #0007;font:15px/1.5 "Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all}h2{font-size:18px;line-height:1.35;margin:0 0 6px}p{margin:0;color:#55504b}a{color:#1c1917}div{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:14px}button{min-height:44px;border:1px solid #8d857b;border-radius:12px;background:none;color:inherit;font-family:inherit;font-size:16px;font-weight:600;line-height:1.2;cursor:pointer}button:hover{border-color:#1c1917}.yes{background:#f06a43;border-color:#f06a43;color:#171717}:focus-visible{outline:3px solid #1c1917;outline-offset:2px}.brief{display:none}@media(max-width:599px){section{left:0;right:0;bottom:0;width:100%;padding:10px 14px calc(10px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0;font-size:13px;line-height:1.4}h2{font-size:15px;margin:0 0 2px}div{margin-top:8px}.full{display:none}.brief{display:inline}}`;
const PHONE = 599, FIELD = "input:not([type=checkbox]):not([type=radio]),textarea";
let quiet = null;
export function hush() { quiet?.abort(); quiet = null; for (const e of document.querySelectorAll("hiob-cookies,hiob-cookies-room")) e.remove(); }
// 휴대폰: 적는 동안에는 비켜서 칸을 가리지 않는다. 맨 아래 글도 읽히게 그만큼 자리를 더 둔다.
function makeRoom(host, box) {
  quiet = new AbortController(); const { signal } = quiet, room = document.createElement("hiob-cookies-room");
  room.style.cssText = `display:block;height:${innerWidth <= PHONE ? box.offsetHeight : 0}px`; document.body.append(room);
  document.addEventListener("focusin", (e) => { if (innerWidth <= PHONE && e.target.matches?.(FIELD)) host.style.display = "none"; }, { signal });
  document.addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement?.matches?.(FIELD)) host.style.display = ""; }, 200), { signal });
}
// opener: "쿠키 설정"을 눌러 열었으면 그 단추. 창으로 초점을 옮기고, 답하면 돌려준다.
export function ask(say, opener) {
  hush();
  const [title, body, more, no, yes, brief] = WORDS[location.pathname.split("/")[1] === "en" ? "en" : "ko"];
  const host = document.createElement("hiob-cookies"), root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>${LOOK}</style><section role="dialog" aria-modal="false" aria-labelledby="t" aria-describedby="d" tabindex="-1"><h2 id="t">${title}</h2><p id="d"><span class="full">${body}</span><span class="brief">${brief}</span> <a href="https://hi-ob.com/privacy" target="_blank" rel="noopener">${more}</a></p><div><button type="button" class="no">${no}</button><button type="button" class="yes">${yes}</button></div></section>`;
  for (const said of ["no", "yes"]) root.querySelector(`.${said}`).addEventListener("click", () => { hush(); opener?.focus(); say(said); });
  // 답하지 않고 닫으면 전에 한 답이 그대로 남는다.
  root.addEventListener("keydown", (e) => { if (e.key === "Escape") { hush(); opener?.focus(); } });
  // 맨 앞에 두어 키보드와 화면 낭독기가 먼저 만난다. 모양은 화면 아래 그대로다.
  document.body.prepend(host);
  makeRoom(host, root.querySelector("section"));
  if (opener) root.querySelector("section").focus();
}
