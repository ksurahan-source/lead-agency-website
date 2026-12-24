const COLUMN = { Load: 'loads', PageView: 'visits', Contact: 'contacts', Lead: 'leads', CompleteRegistration: 'signups' };
const PAID = ['paid', 'converted'];

// One line per ad. Loads count every opening, visits only people who agreed to cookies.
export function adResults(acts, leads) {
  const lines = new Map();
  const add = (campaign, ad, more) => {
    const key = JSON.stringify([campaign, ad]), was = lines.get(key) ?? { campaign, ad, loads: 0, visits: 0, contacts: 0, leads: 0, signups: 0, paid: 0, money: 0 };
    lines.set(key, { ...was, ...Object.fromEntries(Object.entries(more).map(([name, n]) => [name, was[name] + n])) });
  };
  for (const { event, campaign, ad, n } of acts) if (COLUMN[event]) add(campaign, ad, { [COLUMN[event]]: n });
  for (const { ad_source: source, status, paid_amount: money } of leads) if (PAID.includes(status) && money) { const from = new URLSearchParams(source ?? ''); add(from.get('utm_campaign') ?? '', from.get('utm_content') ?? '', { paid: 1, money }); }
  return [...lines.values()].sort((a, b) => b.loads - a.loads || b.visits - a.visits || b.leads - a.leads);
}
