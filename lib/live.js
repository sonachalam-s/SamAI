'use strict';
// Live prices without any API key: gold and silver, major crypto coins, and currency rates.
// Every call goes through the guarded fetcher; any failure just returns null so the normal web answer takes over.
const Tl = require('./tools');

const money = (n, d = 2) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const J = async (fetcher, url) => JSON.parse((await fetcher(url, { accept: 'application/json', timeout: 6000, maxBytes: 200000 })).text);
const COINS = { bitcoin: 'bitcoin', btc: 'bitcoin', ethereum: 'ethereum', eth: 'ethereum', solana: 'solana', sol: 'solana', dogecoin: 'dogecoin', doge: 'dogecoin', xrp: 'ripple', ripple: 'ripple', bnb: 'binancecoin', cardano: 'cardano', ada: 'cardano', litecoin: 'litecoin', ltc: 'litecoin' };
const CODES = { dollar: 'USD', dollars: 'USD', usd: 'USD', rupee: 'INR', rupees: 'INR', inr: 'INR', euro: 'EUR', euros: 'EUR', eur: 'EUR', pound: 'GBP', pounds: 'GBP', gbp: 'GBP', yen: 'JPY', jpy: 'JPY', aed: 'AED', dirham: 'AED', cad: 'CAD', aud: 'AUD', sgd: 'SGD', cny: 'CNY', yuan: 'CNY' };
const WANTS_PRICE = /\b(?:price|prices|rate|rates|worth|cost|trading|quote|value|today|current|currently|now|live|latest|movement|moves?|moving|trend|how much)\b/i;

async function usdInr(fetcher) { try { const r = await J(fetcher, 'https://open.er-api.com/v6/latest/USD'); return r && r.rates && r.rates.INR ? +r.rates.INR : 0; } catch { return 0; } }

/** quote(question) -> { text } or null. */
async function quote(question, fetcher = Tl.safeFetch) {
  const q = String(question || '').toLowerCase();
  if (!WANTS_PRICE.test(q)) return null;
  try {
    const metal = q.match(/\b(gold|xau(?:usdt?|usd)?|silver|xag(?:usdt?|usd)?)\b/);
    if (metal) {
      const isGold = /gold|xau/.test(metal[1]), sym = isGold ? 'XAU' : 'XAG', name = isGold ? 'Gold' : 'Silver';
      const [p, inr] = await Promise.all([J(fetcher, 'https://api.gold-api.com/price/' + sym), usdInr(fetcher)]);
      const usd = +p.price; if (!(usd > 0)) return null;
      const lines = [`**${name} (${sym}/USD)** is trading around **$${money(usd)}** per troy ounce.`];
      if (inr) { const g = usd / 31.1035 * inr; lines.push(`- In Indian rupees that is roughly **₹${money(g * 10, 0)} per 10 g** (₹${money(g, 0)} per gram) at the spot rate of ₹${money(inr)} per US dollar.`); lines.push('- This is the international spot price before import duty and GST, so jewellers\' shop rates (and 22K or 24K purity) will be higher.'); }
      if (p.updatedAt) { const d = new Date(p.updatedAt); if (!isNaN(d)) lines.push(`- Price updated at ${d.toUTCString().replace(/^\w+, /, '').replace(' GMT', ' UTC')}.`); }
      return { text: lines.join('\n'), topic: isGold ? 'gold market outlook dollar Federal Reserve central banks demand safe haven' : 'silver market outlook industrial demand dollar Federal Reserve investors' };
    }
    const coin = Object.keys(COINS).find(c => new RegExp('\\b' + c + '\\b').test(q));
    if (coin) {
      const id = COINS[coin]; const r = (await J(fetcher, `https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=usd,inr&include_24hr_change=true`))[id];
      if (!r || !(r.usd > 0)) return null;
      const ch = r.usd_24h_change, nm = id[0].toUpperCase() + id.slice(1);
      return { text: [`**${nm}** is trading around **$${money(r.usd, r.usd < 1 ? 4 : 2)}**${r.inr ? ` (about ₹${money(r.inr, r.inr < 100 ? 2 : 0)})` : ''}.`, typeof ch === 'number' ? `- Over the last 24 hours it has ${ch >= 0 ? 'risen' : 'fallen'} by **${Math.abs(ch).toFixed(2)}%**.` : ''].filter(Boolean).join('\n'), topic: `${id} market outlook news regulation demand investors` };
    }
    const fx = q.match(/\b(dollar|dollars|usd|rupees?|inr|euros?|eur|pounds?|gbp|yen|jpy|aed|dirham|cad|aud|sgd|cny|yuan)\b.*?\b(?:to|in|into|vs|against)\b\s*(?:the\s+)?(dollar|dollars|usd|rupees?|inr|euros?|eur|pounds?|gbp|yen|jpy|aed|dirham|cad|aud|sgd|cny|yuan)\b/);
    const one = !fx && q.match(/\b(?:dollar|usd)\s+(?:rate|price)|\b(?:rupee|inr)\s+(?:rate|value)|exchange rate/);
    if (fx || one) {
      const from = fx ? CODES[fx[1]] : 'USD', to = fx ? CODES[fx[2]] : 'INR'; if (!from || !to || from === to) return null;
      const r = await J(fetcher, 'https://open.er-api.com/v6/latest/' + from); const v = r && r.rates && r.rates[to]; if (!(v > 0)) return null;
      return { text: `**1 ${from} = ${v >= 1 ? money(v) : money(v, 4)} ${to}** (market rate; banks and exchanges add their own margin).`, topic: `${from} ${to} currency outlook central bank inflation` };
    }
  } catch { return null; }
  return null;
}
module.exports = { quote };
