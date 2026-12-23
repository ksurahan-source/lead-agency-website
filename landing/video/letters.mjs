// 접수 편지가 실제로 갈 수 있게 배포 설정이 채워졌는지 본다.
export function lettersReady(toml) {
  const has = (key) => new RegExp(`^${key}\\s*=\\s*"[^"\\s]+@[^"\\s]+"`, "m").test(toml);
  return /^\[\[send_email\]\][^[]*^name\s*=\s*"MAIL"/m.test(toml) && has("OWNER_MAIL") && has("ORDER_FROM");
}
// 아직 대표가 정하지 않은 값. 있으면 이 페이지만 건너뛰고 홈페이지는 그대로 만든다.
export const openValues = (offer) => JSON.parse(offer).undecided;
// 하단 사업자 정보가 확정한 판매 주체의 것인지 본다.
export const sellerShown = (footer, number) => Boolean(number) && footer.includes(number);
