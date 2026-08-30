# Manual CSV Sync via Yandex Disk

## Summary

Make the existing CSV export/import usable as a manual, two-way sync channel
between devices (e.g. two phones), with **Yandex Disk** as the shared storage.
No new file format is introduced: the current expenses CSV and budgets CSV stay
as they are; they are stored as ordinary files on the user's Disk (and thus
remain visible/editable through any Yandex Disk client, including WebDAV).

Two changes make this work:

1. **Import becomes a non-destructive merge**: importing a file adds only the
   rows the device doesn't already have, never duplicates existing ones and
   never deletes anything.
2. A **"Sync" action in the DB menu** talks to Yandex Disk directly from the
   app: it downloads the remote CSVs, merge-imports them, then uploads the
   merged local state back. One manual tap per device, performed alternately,
   converges all devices to the union of their data.

### Transport decision: Yandex Disk REST API, not the WebDAV protocol

The app is a static, backend-less PWA, so every request to Yandex is a browser
`fetch` and is subject to CORS. Probing (2026-08-30) showed:

- `webdav.yandex.ru` returns **no CORS headers at all** (OPTIONS preflight →
  401 without `Access-Control-Allow-Origin`) → the WebDAV protocol is
  unusable from a browser app.
- `cloud-api.yandex.net` (the official Yandex Disk REST API) fully supports
  CORS: it echoes the requesting origin, allows the `Authorization` header and
  GET/PUT/DELETE/PATCH.

Therefore the app speaks the **REST API with an OAuth token**. The outcome the
user asked for is preserved: the sync files live on Yandex Disk and stay
reachable over WebDAV from any other tool — only the app's own wire protocol
differs.

## Motivation

All data lives client-side (PGLite in the service worker, persisted to
IndexedDB), so there is no backend to sync through. A user with two devices
today has no safe way to combine their data:

- Import is **append-only**. Importing device A's export into device B, which
  already shares most of the history, duplicates every overlapping row. This
  makes the existing export/import unusable for sync and dangerous even for
  backup-restore onto a non-empty DB.
- There is no defined workflow — let alone an in-app action — for keeping two
  phones consistent.

### Current export/import coverage (audit)

The DB has four tables; per-table state of export/import today:

| Table      | Export | Import | Gap for sync |
|------------|--------|--------|--------------|
| `expenses` | ✅ `/api/export` — all user-entered fields (Date, Amount, Currency, Original, Category, Subcategory, Desc) | ✅ `/api/import` | Import appends blindly → duplicates. `created_at` is not exported (acceptable: it is metadata, not user data). |
| `budget`   | ✅ `/api/budgets/export` (Name, Category, Supercategory, Budget, From, Till) | ✅ `/api/budgets/import` | Same: append-only, duplicates on re-import. |
| `category` | ❌ | ❌ (only implicitly: unknown categories on expense import fall back to `Непонятно`) | None in practice: categories are **seeded and read-only** (no UI or API to create one), identical on every device. Only `usage_count` differs — a device-local ranking heuristic that should not sync. |
| `currency` | ❌ | ❌ | None in practice: rates are per-device and refreshable from the internet; stored amounts are already converted to EUR at save time, so rates never affect exported data. |

Conclusion of the audit: coverage of **user data** is complete (expenses +
budgets); `category` and `currency` deliberately need no export/import. The
blockers for sync are the duplicate-on-import behavior and the missing
transport.

## Design

### Merge-on-import (the core change)

Both imports (`expenses` and `budgets`) become idempotent merges:

- A row from the file is inserted only if the device does not already hold an
  identical row; otherwise it is counted as a duplicate and skipped.
- "Identical" means matching on the full set of exported fields:
  - expense: date + amount + currency + original + category + supercategory +
    description;
  - budget: name + category + supercategory + budget + date range.
- **Legitimate repeats are preserved via multiset counting**: if the file
  contains N identical rows (e.g. two same-price coffees on the same day) and
  the device holds M, exactly max(0, N − M) copies are inserted. Re-importing
  the same file is then always a no-op.
- Nothing is ever deleted or overwritten by an import.
- Category resolution on expense import stays as today (case-insensitive match,
  aliases, `Непонятно` fallback); budget rows with unknown categories are
  skipped and reported, as today.

These semantics apply to *all* imports — the manual file-picker import in the
menu and the Yandex Disk sync alike.

### Yandex Disk connection

- The DB menu gains a **Yandex Disk** section: **Connect**, **Sync now**,
  **Disconnect**.
- **Connect** runs the standard Yandex OAuth flow suitable for a static SPA
  (redirect back to the app's own URL; the app is registered as a Yandex OAuth
  app with the Disk *app-folder* scope, so it only ever sees its own folder —
  `Приложения/<app name>/` on the user's Disk).
- The received token is stored locally on the device (never sent anywhere but
  Yandex) and reused until it expires or the user disconnects. Each device is
  connected once.
- **Disconnect** forgets the token locally; files on Disk are untouched.

### Sync action (strictly manual, from the menu)

**Sync now** performs, for expenses and budgets each:

1. **Download** the remote CSV from the app folder (if it exists).
2. **Merge-import** it into the local DB (semantics above; nothing local is
   ever lost).
3. **Export** the now-merged local state to CSV and **upload** it back,
   replacing the remote file.

So after one sync the remote file holds the union of "remote before" and "this
device"; a device is fully up to date once it has synced *after* the other
device's latest sync (A sync → B sync → A sync converges both). The result
dialog makes this understandable: rows pulled in (new / already present /
unmatched / skipped) and confirmation of the upload.

- Sync requires network; offline or on any Yandex error the action fails with
  a clear message and the local DB is left exactly as it was (the upload step
  is only reached after a successful merge).
- There is **no** automatic or background sync, no sync on launch — only the
  explicit menu action.

### Files on Disk

- Fixed, human-recognizable names inside the app folder, e.g. `expenses.csv`
  and `budgets.csv` — exactly the CSVs the app already produces, no wrapper or
  manifest.
- Because they are plain Disk files, the user can also fetch/replace them via
  the Disk UI, mobile app, or WebDAV from a desktop — a manually placed file
  simply becomes the next sync's "remote".

### Existing manual export/import

The current menu Export / Import (file download / file picker) stays, as a
Disk-independent escape hatch and for third-party CSVs. Import gains the same
merge semantics and the updated result dialog ("Imported: 3 new, 240 already
present, 1 skipped").

### Edge cases

- **Same file imported/synced twice** → adds 0 rows; sync is idempotent.
- **First sync ever** (no remote file) → skips download, just uploads.
- **Genuinely identical duplicate expenses** on one device survive syncing on
  both devices (multiset counting).
- **Concurrent sync from two devices** (both upload near-simultaneously): the
  later upload wins; since each upload is (remote-at-download ∪ local), rows
  can only be missed if both devices synced in the same moment — the next
  sync from the "losing" device re-adds them. No data is destroyed locally in
  any case. Manual, user-triggered sync makes this window practically empty.
- **Edited rows do not converge**: an expense edited on A after a sync no
  longer matches B's copy; the next sync adds the edited version to B *next to*
  the old one. Inherent to a keyless CSV merge; documented as a limitation.
- **Deletions do not propagate**: a row deleted on A but present in the remote
  file comes back on A's next sync. Documented as a limitation; the full-
  replace escape hatch remains Reset + Import.
- **Expired/revoked token** → sync fails with a "reconnect" message; Connect
  again fixes it.
- **Browser privacy features block the CSV download** (observed live: Chrome
  IP Protection / iCloud Private Relay proxy cross-site requests to
  `yandex.ru`/`yandex.net` — they are on the Masked Domain List — and Yandex
  drops those proxies on its downloader/storage hosts, so the in-page fetch of
  the download href dies at network level while uploads and `cloud-api` calls
  still work). Sync then falls back to a manual step inside the dialog: a link
  saves the CSV as a regular top-level download (navigations are not proxied),
  the user picks the saved file, and the merge + upload continue as normal. A
  file can also be skipped — a skipped file is neither merged nor uploaded, so
  remote data is never clobbered by an unmerged upload.
- **Header/format tolerance**: files exported by older app versions (without
  the Original column) and third-party CSVs with recognized headers keep
  importing exactly as today.

### Risks to validate during implementation

- The REST API's upload/download steps hand out `href`s on separate hosts
  (`uploader*.disk.yandex.net`, `downloader.disk.yandex.ru`); their CORS
  behavior must be verified from the browser early. If a host proves
  CORS-blocked, the fallback within the same API surface (e.g. proxying
  content through a CORS-enabled endpoint of `cloud-api.yandex.net`) must be
  chosen before building the rest.
- The OAuth redirect must work both on GitHub Pages (`/expenses/` subpath)
  and locally; the app uses only relative URLs today.

## Scope

### In scope

- Merge (dedup) semantics for expense and budgets CSV import, with multiset
  counting — applied to file-picker import and Disk sync alike.
- Import/sync result reporting that distinguishes "new" from "already
  present".
- Yandex OAuth connect/disconnect (app-folder scope), token stored locally.
- The manual **Sync now** menu action: download → merge → upload for
  `expenses.csv` and `budgets.csv` via the Yandex Disk REST API.
- Clear failure states: offline, Yandex errors, expired token.
- E2E coverage of the merge behavior (import same file twice → no duplicates;
  import a superset file → only missing rows added); sync flow covered against
  a mocked Disk API.

### Out of scope

- Any new file format, manifest, or sync metadata (tombstones, row UUIDs,
  vector clocks). The existing CSVs are the only artifact.
- Speaking the WebDAV protocol from the app (impossible from a browser —
  `webdav.yandex.ru` serves no CORS headers; the Disk files remain
  WebDAV-accessible to other clients regardless).
- Propagating edits and deletions between devices (impossible without row
  identity).
- Automatic/background/periodic sync, sync on launch, or multi-provider
  support (Google Drive, Dropbox…) — Yandex Disk only, strictly manual.
- Export/import for the `category` and `currency` tables (audited above:
  seeded/derivable, not user data).
- Conflict-resolution UI; remote-file locking.

## Acceptance criteria

- [ ] Importing an expenses CSV that was just exported from the same device
      adds 0 rows and reports all rows as already present.
- [ ] Importing the same expenses CSV twice in a row never creates duplicates.
- [ ] Two-device scenario: device A holds expense «а», device B holds expense
      «б»; after A **Sync** → B **Sync** → A **Sync**, both devices list both
      «а» and «б» exactly once, and neither original row was modified or lost.
- [ ] N identical expense rows in the file vs. M identical rows in the DB
      result in exactly max(0, N − M) inserts.
- [ ] The same merge guarantees hold for budgets (identical budget rows are
      not duplicated; missing ones are added; unknown-category rows are still
      skipped and reported).
- [ ] Connect performs Yandex OAuth with the app-folder scope; the token is
      stored only on the device; Disconnect forgets it without touching Disk
      files.
- [ ] Sync now downloads `expenses.csv`/`budgets.csv` from the app folder,
      merge-imports, and uploads the merged state back; with no remote file it
      just uploads.
- [ ] Sync/import never deletes or modifies existing local rows, regardless of
      remote/file content; a failed sync leaves the local DB unchanged when the
      failure precedes the merge, and never worse than merged when it follows.
- [ ] The result dialog shows total / newly added / already present /
      unmatched / skipped counts (and upload confirmation for sync).
- [ ] Offline or Yandex-error sync attempts fail with a clear message and no
      data loss; an expired token prompts to reconnect.
- [ ] Existing import behaviors are preserved: header detection, headerless
      legacy format, `.`/`,` amounts, category aliasing and `Непонятно`
      fallback, budget category validation.
- [ ] E2E tests cover double-import, superset-import, and the sync flow
      against a mocked Disk API.
