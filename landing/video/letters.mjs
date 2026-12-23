// 접수 편지가 실제로 갈 수 있게 배포 설정이 채워졌는지 본다.
export function lettersReady(toml) {
  const has = (key) => new RegExp(`^${key}\\s*=\\s*"[^"\\s]+@[^"\\s]+"`, "m").test(toml);
  return /^\[\[send_email\]\][^[]*^name\s*=\s*"MAIL"/m.test(toml) && has("OWNER_MAIL") && has("ORDER_FROM");
}
