const ROWS_A_DAY = 2000;
// Names an advertiser gives: letters, numbers and common marks. Anything that could be an address or a phone number is left out.
const name = (value) => (/^[\p{L}\p{N} _.|:+~#&/()[\]-]{1,80}$/u.test(value ?? '') && !/\d{9,}|\d{3}-\d{3,4}-\d{4}/.test(value) ? value : '');
const page = (address) => { const { pathname } = new URL(address); return /^\/[a-z0-9/_-]{0,100}$/i.test(pathname) && !/\d{9,}/.test(pathname) ? pathname : '(그 밖)'; };

// Our own daily counts: numbers only, no person. A fault here must never stop the measuring.
// Made-up addresses can fill a day's rows, so a row that exists and an order or a signup are always counted.
export async function countAct(DB, { event, product, address, campaign, ad, goal, told }) {
  const row = [event, product, page(address), name(campaign), name(ad)], one = told ? 1 : 0;
  try {
    const kept = await DB.prepare("UPDATE acts SET n = n + 1, told = told + ? WHERE day = date('now', '+9 hours') AND event = ? AND product = ? AND path = ? AND campaign = ? AND ad = ?").bind(one, ...row).run();
    if (kept.meta.changes) return;
    await DB.prepare(`INSERT INTO acts (day, event, product, path, campaign, ad, n, told)
      SELECT date('now', '+9 hours'), ?, ?, ?, ?, ?, 1, ? WHERE ? OR (SELECT count(*) FROM acts WHERE day = date('now', '+9 hours')) < ${ROWS_A_DAY}
      ON CONFLICT (day, event, product, path, campaign, ad) DO UPDATE SET n = n + 1, told = told + excluded.told`).bind(...row, one, goal ? 1 : 0).run();
  } catch (error) {
    console.error('[acts] not counted', String(error));
  }
}
