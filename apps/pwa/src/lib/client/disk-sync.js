// Manual Yandex Disk sync: pull the remote CSV, merge-import it locally (the
// import dedupes — nothing local is lost, nothing already present is doubled),
// then push the merged union back. Idempotent; syncing each device alternately
// converges them all. See _specs/manual-csv-sync.md.
import * as yadisk from './yadisk.js';
import * as expenses from './expenses.api.js';
import * as budgets from './budgets.api.js';

const EXPENSES_FILE = 'expenses.csv';
const BUDGETS_FILE = 'budgets.csv';

async function syncOne(name, api) {
  const remote = await yadisk.download(name);
  // null merged = first-ever sync (no remote file yet) — nothing to pull.
  const merged = remote == null ? null : await api.importCsv(remote);
  await yadisk.upload(name, await api.exportCsv());
  return merged;
}

// Runs both files; a failure on either aborts the rest and propagates (the
// merge is transaction-free but non-destructive, so a partial sync is safe).
export async function sync() {
  return {
    expenses: await syncOne(EXPENSES_FILE, expenses),
    budgets: await syncOne(BUDGETS_FILE, budgets),
  };
}
