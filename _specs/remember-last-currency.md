# Remember Last Currency

## Summary

When the user saves an expense, remember which currency they picked and
pre-select that currency the next time the Add Expense form is shown. The
remembered value is stored in quick, page-local browser storage
(e.g. localStorage) — not in the PGLite database — so it is available
instantly when the form renders, without waiting for the service worker or
any `/api/*` call.

## Motivation

Today the Add Expense form always defaults the currency selector to EUR. A
user who mostly enters expenses in another currency (e.g. RUB or USD) has to
change the selector on every single entry, which is tedious on a phone. Since
people tend to enter runs of expenses in the same currency, defaulting to the
last used currency removes a repetitive step for the most common case while
costing nothing for users who only use EUR.

## Design

### Remembering the currency

- Every time an expense is successfully saved, the currency chosen for that
  expense becomes the new "last used currency".
- The value is persisted in lightweight synchronous browser storage
  (localStorage or similar), keyed per app, so it survives page reloads and
  app restarts on the same device/browser.
- It is intentionally not stored in the database: it is a per-device UI
  convenience, not expense data, and must be readable before the data layer
  (service worker + PGLite) is ready.

### Pre-selecting on the next expense

- When the Add Expense form initializes, the currency selector defaults to
  the remembered currency if one is stored; otherwise it defaults to EUR as
  it does today.
- Pre-selection is applied synchronously at form init using only what is
  available instantly (the stored value and the locally cached currency
  codes). It must never delay first render or wait for the service worker,
  PGLite boot, or the background refresh of currency codes from the DB.
- After saving an expense the form resets for the next entry; the currency
  selector keeps the just-used currency rather than snapping back to EUR.

### Edge cases

- No stored value (first launch, cleared browser data, private browsing):
  fall back to the current default, EUR.
- Stored value does not match any currency offered by the selector (e.g. a
  stale or corrupted value): ignore it and fall back to EUR.
- Storage unavailable or throwing (some private modes): the feature degrades
  silently — the form behaves exactly as it does today, and saving expenses
  is never blocked by a storage failure.
- Database reset ("Reset" in the DB menu) does not need to clear the
  remembered currency; it is a UI preference, not data.

### What does not change

- Conversion behavior is untouched: non-EUR amounts are still converted to
  EUR at save time, exactly as now.
- The set of available currencies and the currency rates flow are untouched.
- Editing an existing expense is untouched — this only affects the default
  for a new entry.

## Scope

### In scope

- Persisting the last used currency on successful save of a new expense.
- Pre-selecting that currency when the Add Expense form is (re)initialized,
  with EUR fallback.
- Graceful fallback when storage is missing, empty, invalid, or throwing.

### Out of scope

- Storing the preference in the PGLite database or syncing it anywhere.
- Remembering other form fields (category, description, amount).
- Any UI for viewing or clearing the remembered currency.
- Per-category or per-context currency defaults.

## Acceptance criteria

- [ ] Saving an expense in a non-EUR currency, then reloading the app, shows
      the Add Expense form with that currency pre-selected.
- [ ] Saving an expense keeps the just-used currency selected in the reset
      form for the next entry.
- [ ] With no stored value, the currency selector defaults to EUR, matching
      current behavior.
- [ ] A stored value that is not one of the selector's currencies is ignored
      and EUR is selected.
- [ ] If storage is unavailable, the form still works and expenses still
      save; no errors surface to the user.
- [ ] The main page renders and the form is interactive as fast as today:
      reading the remembered currency adds no await on the service worker,
      the database, or any `/api/*` call.
- [ ] Existing e2e tests still pass; visible strings and roles used by
      selectors are unchanged.
