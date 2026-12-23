// order.wasm이 지금 소스로 만든 것인지 알아보는 표시
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
export async function sourceMark() {
  const hash = createHash("sha256");
  const files = (await readdir(new URL("./src/", import.meta.url))).sort().map((f) => `./src/${f}`);
  for (const f of [...files, "./Cargo.toml", "./Cargo.lock", "./offer.json", "./order.wasm"]) hash.update(f).update(await readFile(new URL(f, import.meta.url)));
  return hash.digest("hex");
}
if (process.argv[1] === new URL(import.meta.url).pathname) await writeFile(new URL("./order.wasm.mark", import.meta.url), `${await sourceMark()}\n`);
