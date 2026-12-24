const TRIES = 3;
const PATIENCE_MS = 5000;
const REST_MS = 1500;
const DEFAULT_PIXEL = '1715625702927911';
const rest = (ms) => new Promise((go) => setTimeout(go, ms));

// Meta counts one event_id once, so asking again after silence is safe. A refusal of what we wrote is not asked again.
export async function sendToMeta(env, event) {
  const url = `https://graph.facebook.com/${env.META_GRAPH_API_VERSION || 'v25.0'}/${env.META_PIXEL_ID || DEFAULT_PIXEL}/events?access_token=${env.META_ACCESS_TOKEN}`;
  const body = JSON.stringify({ ...(env.META_TEST_EVENT_CODE && { test_event_code: env.META_TEST_EVENT_CODE }), data: [event] });
  let why = '';
  for (let turn = 1; turn <= TRIES; turn += 1) {
    if (turn > 1) await rest((env.RETRY_REST_MS ?? REST_MS) * (turn - 1));
    try {
      const answer = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(PATIENCE_MS) });
      if (answer.ok) return true;
      const { error } = await answer.json().catch(() => ({}));
      why = `${answer.status} ${error?.code ?? ''} ${error?.message ?? ''}`;
      if (answer.status < 500 && answer.status !== 429) break;
    } catch (error) {
      why = error?.name || 'no answer';
    }
  }
  console.error('[track-view] Meta did not take', event.event_name, why);
  return false;
}
