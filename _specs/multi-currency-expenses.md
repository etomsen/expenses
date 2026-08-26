# Multi-Currency Expenses

## Summary

Allow entering expenses in foreign currencies (USD, RUB, BYN) while keeping EUR
as the single base currency of the app. The user picks a currency when creating
or editing an expense; the entered amount is immediately converted to EUR using
a locally stored exchange-rate table and saved as the expense amount. The
original entry is preserved as display-only text (e.g. "999 RUB") and shown in a
new blotter column. All calculations — budgets, category/supercategory totals,
charts — keep working exclusively on the EUR amount, exactly as today.

## Motivation

Expenses sometimes happen in other currencies (trips, transfers, purchases in
BYN/RUB/USD). Today the user has to convert them to EUR by hand before entry,
which is error-prone and loses the original amount. The app should do the
conversion automatically at save time and still remember what was actually paid
and in which currency, without complicating any of the aggregation logic.

## Design

### Base currency

- EUR remains the one and only base currency. The stored expense amount is
  always in EUR, and every existing computation (budgets, per-category and
  supercategory totals, charts, monthly sums) continues to use it unchanged.
- The original foreign-currency entry is informational only and never
  participates in any calculation.

### Currency table

- A separate local table holds the list of supported currencies with their rate
  to EUR: EUR, BYN, RUB, USD.
- EUR is always present with a fixed rate of 1 and cannot be removed.
- The table is seeded on first launch with current rates (as of 2026-08-26):
  1 EUR = 1.1664 USD, 1 EUR = 98.20 RUB, 1 EUR = 3.5215 BYN.
- Reading this table must never block the expenses screen: the add-expense form
  is usable immediately with EUR preselected even if the currency list has not
  loaded yet; the other currencies appear in the dropdown once loaded.

### Creating and editing an expense

- The add/edit expense form gains one new input: a currency dropdown next to
  the amount field, populated from the currency table, defaulting to EUR.
- This form is the only place where the user interacts with currency choice.
- On save:
  - the entered amount is converted to EUR using the currently stored rate for
    the selected currency and saved as the expense amount;
  - the original entry is saved as display text in the form "<amount> <code>"
    (e.g. "999 RUB");
  - an expense entered in EUR needs no conversion.
- When editing, the form shows the original amount and currency; saving again
  re-converts with the rates stored at that moment.

### Blotter

- The blotter table gains one new read-only column showing the original entry
  text (e.g. "999 RUB") next to the EUR amount.
- No other screen changes: budgets, charts and totals pages are untouched.

### Updating exchange rates

- Rates change only through an explicit "Update currencies" action in the
  navbar database menu (the same menu as Import / Export / Reset).
- The action fetches current EUR rates for the supported currencies from a
  public exchange-rate source on the internet and overwrites the stored rates.
- It requires network access; if the fetch fails (offline or source error) the
  stored rates stay untouched and the user sees a clear error message.
- Updating rates never changes already-saved expenses — they keep the EUR
  amount computed at their save time.

### Offline behavior

- Conversion always uses the locally stored rates, so entering foreign-currency
  expenses works fully offline with the last known rates.
- Only the explicit "Update currencies" action needs the network.

## Scope

### In scope

- Currency table (EUR, BYN, RUB, USD) with rates to EUR, seeded on first launch.
- Currency dropdown in the add/edit expense form with non-blocking load and EUR
  default.
- Automatic conversion to EUR at save time; original entry stored as text.
- New blotter column showing the original entry.
- "Update currencies" action in the database menu fetching current rates from
  the internet.
- Preserving the new field through CSV export/import; imported rows without it
  are treated as EUR.

### Out of scope

- Changing the base currency to anything other than EUR.
- Using the original foreign amount in any calculation (budgets, totals,
  charts).
- Automatic or scheduled rate updates; historical (per-date) rates.
- Managing the currency list in the UI (adding/removing currencies).
- Recalculating existing expenses when rates change.

## Acceptance criteria

- [ ] Creating an expense in USD, RUB or BYN saves an EUR amount converted with
      the stored rate, and the blotter shows the original entry (e.g. "999 RUB")
      in a new column.
- [ ] Creating an expense in EUR behaves exactly as before; all totals, budgets
      and charts values are unchanged for EUR-only data.
- [ ] The add-expense form is usable immediately with EUR preselected even
      before the currency list has loaded.
- [ ] EUR is always present in the currency dropdown with rate 1.
- [ ] Editing a foreign-currency expense shows its original amount and currency
      and re-converts on save.
- [ ] The database menu has an "Update currencies" action that refreshes the
      stored rates from the internet, and reports an error without changing
      rates when offline.
- [ ] Updating rates does not modify any existing expense.
- [ ] Budgets, category totals and charts are computed from EUR amounts only.
- [ ] Export includes the original-entry field; importing a CSV without it
      falls back to EUR.
