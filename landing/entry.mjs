// 배포 입구: Rust 판정과 편지 보내기를 붙인다. 나머지는 worker.mjs 그대로다.
import { EmailMessage } from "cloudflare:email";
import ORDER from "./video/order.wasm";
import worker from "./worker.mjs";
const live = (env) => ({ ...env, ORDER, TELL: env.MAIL && ((from, to, raw) => env.MAIL.send(new EmailMessage(from, to, raw))) });
const entry = {
  fetch: (request, env, ctx) => worker.fetch(request, live(env), ctx),
  scheduled: (event, env, ctx) => worker.scheduled(event, live(env), ctx),
};
export default entry;
