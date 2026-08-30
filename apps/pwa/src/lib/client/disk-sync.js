// Manual Yandex Disk sync: pull the remote CSV, merge-import it locally (the
// import dedupes — nothing local is lost, nothing already present is doubled),
// then push the merged union back. Idempotent; syncing each device alternately
// converges them all. See _specs/manual-csv-sync.md.
import * as yadisk from './yadisk.js';
import * as expenses from './expenses.api.js';
import * as budgets from './budgets.api.js';

const EXPENSES_FILE = 'expenses.csv';
const BUDGETS_FILE = 'budgets.csv';

// onBlockedDownload(name, href): called when the browser refuses the CSV
// download at network level (see DownloadBlockedError in yadisk.js). Must
// resolve with the file's text obtained another way (e.g. the user saved the
// href as a regular top-level download and picked the file), or null to skip
// this file entirely. A skipped file is NOT uploaded either — uploading
// without merging first would clobber the remote rows we failed to pull.
async function syncOne(name, api, onBlockedDownload) {
  let remote;
  try {
    remote = await yadisk.download(name);
  } catch (e) {
    if (e instanceof yadisk.DownloadBlockedError && onBlockedDownload) {
      const text = await onBlockedDownload(e.file, e.href);
      if (text == null) return { skipped: true };
      remote = text;
    } else {
      throw e;
    }
  }
  // null merged = first-ever sync (no remote file yet) — nothing to pull.
  const merged = remote == null ? null : await api.importCsv(remote);
  await yadisk.upload(name, await api.exportCsv());
  return merged;
}

// Runs both files; a failure on either aborts the rest and propagates (the
// merge is transaction-free but non-destructive, so a partial sync is safe).
export async function sync({ onBlockedDownload } = {}) {
  return {
    expenses: await syncOne(EXPENSES_FILE, expenses, onBlockedDownload),
    budgets: await syncOne(BUDGETS_FILE, budgets, onBlockedDownload),
  };
}
