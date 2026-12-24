const ROWS_A_DAY = 2000;
const PLAIN = /^[\p{L}\p{N} _.|:+-]{1,80}$/u;

// Our own daily counts: numbers only, no person. A fault here must never stop the measuring.
export async function countAct(DB, { event, product, address, campaign, told }) {
  const row = [event, product, new URL(address).pathname.slice(0, 120), PLAIN.test(campaign ?? '') ? campaign : ''];
  try {
    await DB.prepare(`INSERT INTO acts (day, event, product, path, campaign, n, told)
      SELECT date('now', '+9 hours'), ?, ?, ?, ?, 1, ? WHERE (SELECT count(*) FROM acts WHERE day = date('now', '+9 hours')) < ${ROWS_A_DAY}
      ON CONFLICT (day, event, product, path, campaign) DO UPDATE SET n = n + 1, told = told + excluded.told`).bind(...row, told ? 1 : 0).run();
  } catch (error) {
    console.error('[acts] not counted', String(error));
  }
}
