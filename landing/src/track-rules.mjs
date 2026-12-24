import rules from "../track/rules.json" with { type: "json" };
// Rust가 정한 표를 찾아보기만 한다. 여기서 새로 정하지 않는다.
export const RULES = rules;
export function place(host, path) {
  const at = path.length > 1 ? path.replace(/\/+$/, "") || "/" : path;
  let best = null;
  for (const row of rules.places) if (row.host === host && (row.path === at || (!row.only && at.startsWith(`${row.path}/`))) && (!best || row.path.length >= best.path.length)) best = row;
  return best ? best.product : null;
}
export function clean(address) {
  const [at, tail] = address.split("#")[0].split(/\?(.*)/s);
  const kept = (tail ?? "").split("&").filter((p) => rules.tails.includes(p.split("=")[0]));
  return kept.length ? `${at}?${kept.join("&")}` : at;
}
