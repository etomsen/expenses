import * as store from '../store/db.js';
import { json, path } from './respond.js';

// Free, keyless EUR-based rates feed that covers USD/RUB/BYN. Fetched from
// inside the SW (a service worker never intercepts its own fetches), only on
// the explicit "Update currencies" menu action — never automatically.
const RATES_URL = 'https://open.er-api.com/v6/latest/EUR';

export const currenciesInterceptors = [
  {
    match: (req) => req.method === 'GET' && path(req) === '/api/currencies',
    execute: async () => json(await store.listCurrencies()),
  },
  {
    match: (req) => req.method === 'POST' && path(req) === '/api/currencies/refresh',
    execute: async () => {
      let rates;
      try {
        const res = await fetch(RATES_URL, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const body = await res.json();
        if (body.result !== 'success' || !body.rates) throw new Error('unexpected response');
        rates = body.rates;
      } catch (e) {
        return json(
          { error: 'Could not fetch rates (offline?): ' + String((e && e.message) || e) },
          502
        );
      }
      return json(await store.updateCurrencyRates(rates));
    },
  },
];
