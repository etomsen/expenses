<script>
  // Shared navbar + DB settings menu (Import/Export/Reset). Replaces the old
  // templater-inlined navbar.html. Talks to the data layer by importing the
  // client modules directly — the /api/* calls already wait for the service
  // worker internally (see lib/client/http.js).
  import * as expenses from '../client/expenses.api.js';
  import * as budgets from '../client/budgets.api.js';
  import * as currenciesApi from '../client/currencies.api.js';
  import * as database from '../client/database.api.js';
  import * as yadisk from '../client/yadisk.js';
  import * as diskSync from '../client/disk-sync.js';
  // Navbar mask icons (phone layout). Imported through Vite so they get hashed
  // + precached; applied via the --icon CSS variable on each span.
  import addIcon from '../../assets/nav/add.svg?url';
  import blotterIcon from '../../assets/nav/blotter.svg?url';
  import chartsIcon from '../../assets/nav/charts.svg?url';
  import budgetsIcon from '../../assets/nav/budgets.svg?url';
  import dbIcon from '../../assets/nav/db.svg?url';

  let showReset = $state(false);
  let resetting = $state(false);
  let showImport = $state(false);
  let importing = $state(false);
  let importFile = $state(null);
  let importMessage = $state('');
  let showBudgetImport = $state(false);
  let budgetImporting = $state(false);
  let budgetImportFile = $state(null);
  let budgetImportMessage = $state('');
  let budgetSkipped = $state([]);
  let showCurrencies = $state(false);
  let currencyRates = $state([]);
  let currenciesUpdating = $state(false);
  let currenciesMessage = $state('');
  // Pick up the OAuth redirect (#access_token=…) before reading the state.
  yadisk.consumeRedirectToken();
  let showSync = $state(false);
  let syncConnected = $state(yadisk.isConnected());
  let syncToken = $state('');
  let connecting = $state(false);
  let syncing = $state(false);
  let syncMessage = $state('');
  // Manual-download fallback (privacy features can block the in-page CSV
  // download): { name, href, resolve } while sync waits for the user to save
  // the file as a regular download and pick it here.
  let syncFallback = $state(null);

  function isCurrent(file) {
    const path = location.pathname.split('/').pop() || 'index.html';
    return path === file ? 'page' : null;
  }

  async function reset() {
    if (resetting) return;
    resetting = true;
    try {
      await database.reset();
    } catch (e) {
      console.error(e);
    }
    location.reload();
  }

  function openImport() {
    importFile = null;
    importMessage = '';
    showImport = true;
  }

  async function runImport() {
    if (importing || !importFile) return;
    importing = true;
    importMessage = '';
    try {
      const text = await importFile.text();
      const r = await expenses.importCsv(text);
      importMessage = mergeSummary('Imported', r, 'rows');
    } catch (e) {
      console.error(e);
      importMessage = 'Import failed: ' + e.message;
    } finally {
      importing = false;
    }
  }

  function download(name, text) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function runExport() {
    try {
      download('tomsy-expenses.csv', await expenses.exportCsv());
    } catch (e) {
      console.error(e);
    }
  }

  async function runBudgetExport() {
    try {
      download('tomsy-budgets.csv', await budgets.exportCsv());
    } catch (e) {
      console.error(e);
    }
  }

  function openBudgetImport() {
    budgetImportFile = null;
    budgetImportMessage = '';
    budgetSkipped = [];
    showBudgetImport = true;
  }

  async function runBudgetImport() {
    if (budgetImporting || !budgetImportFile) return;
    budgetImporting = true;
    budgetImportMessage = '';
    budgetSkipped = [];
    try {
      const text = await budgetImportFile.text();
      const r = await budgets.importCsv(text);
      budgetSkipped = r.skippedRows || [];
      budgetImportMessage = mergeSummary('Imported', r, 'budgets');
    } catch (e) {
      console.error(e);
      budgetImportMessage = 'Import failed: ' + e.message;
    } finally {
      budgetImporting = false;
    }
  }

  async function openCurrencies() {
    currenciesMessage = '';
    currencyRates = [];
    showCurrencies = true;
    try {
      currencyRates = await currenciesApi.list();
    } catch (e) {
      console.error(e);
      currenciesMessage = 'Could not load currencies: ' + e.message;
    }
  }

  // Rates change ONLY here (explicit user action); a failed fetch leaves the
  // stored rates untouched.
  async function runCurrenciesUpdate() {
    if (currenciesUpdating) return;
    currenciesUpdating = true;
    currenciesMessage = '';
    try {
      const r = await currenciesApi.refresh();
      currencyRates = r.currencies;
      currenciesMessage = 'Updated ' + r.updated + ' rates.';
    } catch (e) {
      console.error(e);
      currenciesMessage = 'Update failed: ' + e.message;
    } finally {
      currenciesUpdating = false;
    }
  }

  // One line of merge-import results ("Imported: 3 new, 240 already present…").
  // r == null means a first-ever sync: there was no remote file to pull.
  function mergeSummary(label, r, noun) {
    if (r && r.skipped) return label + ': skipped (download blocked).';
    if (r == null) return label + ': uploaded (no remote file yet).';
    return (
      label + ': ' + r.imported + ' new of ' + r.total + ' ' + noun +
      (r.duplicates ? ', ' + r.duplicates + ' already present' : '') +
      (r.unmatched ? ', ' + r.unmatched + ' → Непонятно' : '') +
      (r.skipped ? ', ' + r.skipped + ' skipped' : '') + '.'
    );
  }

  function openSync() {
    syncToken = '';
    syncMessage = '';
    syncConnected = yadisk.isConnected();
    showSync = true;
  }

  async function connectDisk() {
    if (connecting || !syncToken.trim()) return;
    connecting = true;
    syncMessage = '';
    try {
      yadisk.setToken(syncToken);
      await yadisk.checkConnection();
      syncConnected = true;
      syncToken = '';
      syncMessage = 'Connected to Yandex Disk.';
    } catch (e) {
      console.error(e);
      yadisk.disconnect();
      syncMessage = 'Connection failed: ' + e.message;
    } finally {
      connecting = false;
    }
  }

  function disconnectDisk() {
    yadisk.disconnect();
    syncConnected = false;
    syncMessage = 'Disconnected. The files on Yandex Disk are untouched.';
  }

  function onBlockedDownload(name, href) {
    return new Promise((resolve) => {
      syncFallback = { name, href, resolve, error: '' };
    });
  }

  // The signed href is short-lived, so request a FRESH one at tap time (that
  // call goes to cloud-api, which works even where the download host doesn't).
  // Content-Disposition is attachment, so assigning location saves the file
  // without leaving the app.
  async function fallbackDownload() {
    if (!syncFallback) return;
    try {
      const href = await yadisk.downloadHref(syncFallback.name);
      location.href = href || syncFallback.href;
    } catch (e) {
      console.error(e);
      syncFallback = { ...syncFallback, error: 'Could not start the download: ' + e.message };
    }
  }

  async function fallbackFilePicked(file) {
    if (!syncFallback || !file) return;
    const { resolve } = syncFallback;
    const text = await file.text();
    syncFallback = null;
    resolve(text);
  }

  function fallbackSkip() {
    if (!syncFallback) return;
    const { resolve } = syncFallback;
    syncFallback = null;
    resolve(null);
  }

  async function runSync() {
    if (syncing) return;
    syncing = true;
    syncMessage = '';
    try {
      const r = await diskSync.sync({ onBlockedDownload });
      const pulled = ((r.expenses && r.expenses.imported) || 0) + ((r.budgets && r.budgets.imported) || 0);
      syncMessage =
        mergeSummary('Expenses', r.expenses, 'rows') + ' ' +
        mergeSummary('Budgets', r.budgets, 'rows') +
        (pulled ? ' Reload the page to see the synced data.' : '');
    } catch (e) {
      console.error(e);
      syncMessage = 'Sync failed: ' + e.message;
    } finally {
      syncing = false;
    }
  }

  // Close the DB dropdown, then run the chosen action.
  function fromMenu(e, action) {
    e.preventDefault();
    e.currentTarget.closest('details').open = false;
    action();
  }
</script>

<header class="container">
  <nav>
    <ul>
      <li>
        <strong style="display: inline-flex; align-items: center; gap: 0.5rem">
          <img src="icons/icon.svg" alt="" height="28" width="28" style="border-radius: 6px" />
          Tomsy
        </strong>
      </li>
    </ul>
    <ul>
      <li><a href="index.html" aria-current={isCurrent('index.html')}><span class="nav-icon" style="--icon: url({addIcon})" aria-hidden="true"></span><span class="nav-label">Add</span></a></li>
      <li><a href="blotter.html" aria-current={isCurrent('blotter.html')}><span class="nav-icon" style="--icon: url({blotterIcon})" aria-hidden="true"></span><span class="nav-label">Blotter</span></a></li>
      <li><a href="charts.html" aria-current={isCurrent('charts.html')}><span class="nav-icon" style="--icon: url({chartsIcon})" aria-hidden="true"></span><span class="nav-label">Charts</span></a></li>
      <li><a href="budget.html" aria-current={isCurrent('budget.html')}><span class="nav-icon" style="--icon: url({budgetsIcon})" aria-hidden="true"></span><span class="nav-label">Budgets</span></a></li>
      <li>
        <details class="dropdown">
          <summary><span class="nav-icon" style="--icon: url({dbIcon})" aria-hidden="true"></span><span class="nav-label">DB</span></summary>
          <ul dir="rtl">
            <li><a href="#" onclick={(e) => fromMenu(e, openImport)}>Import</a></li>
            <li><a href="#" onclick={(e) => fromMenu(e, runExport)}>Export</a></li>
            <li><a href="#" onclick={(e) => fromMenu(e, openBudgetImport)}>Budgets Import</a></li>
            <li><a href="#" onclick={(e) => fromMenu(e, runBudgetExport)}>Budgets Export</a></li>
            <li><a href="categories.html">Categories</a></li>
            <li><a href="#" onclick={(e) => fromMenu(e, openCurrencies)}>Currencies</a></li>
            <li><a href="#" onclick={(e) => fromMenu(e, openSync)}>Sync</a></li>
            <li><a href="#" onclick={(e) => fromMenu(e, () => (showReset = true))}>Reset</a></li>
          </ul>
        </details>
      </li>
    </ul>
  </nav>
</header>

<!-- Reset confirmation modal (Pico) -->
<dialog open={showReset}>
  <article>
    <header>
      <button aria-label="Close" rel="prev" onclick={() => { if (!resetting) showReset = false; }}></button>
      <p><strong>Reset database?</strong></p>
    </header>
    <p>
      This permanently deletes the entire local database — all expenses,
      categories and tables — then reloads the app. This cannot be undone.
    </p>
    <footer>
      <button class="secondary" onclick={() => (showReset = false)} disabled={resetting}>Cancel</button>
      <button class="contrast" onclick={reset} aria-busy={resetting} disabled={resetting}>
        {resetting ? 'Resetting…' : 'Reset'}
      </button>
    </footer>
  </article>
</dialog>

<!-- CSV import modal (Pico) -->
<dialog open={showImport}>
  <article>
    <header>
      <button aria-label="Close" rel="prev" onclick={() => { if (!importing) showImport = false; }}></button>
      <p><strong>Import</strong></p>
    </header>
    <p>Choose a .csv file with columns <strong>Date, Amount, Category, Desc</strong>. Unknown categories are imported as “Непонятно”.</p>
    <input
      type="file"
      accept=".csv,text/csv"
      disabled={importing}
      onchange={(e) => { importFile = e.target.files[0] || null; importMessage = ''; }}
    />
    {#if importMessage}<p>{importMessage}</p>{/if}
    <footer>
      <button class="secondary" onclick={() => (showImport = false)} disabled={importing}>Cancel</button>
      <button onclick={runImport} disabled={importing || !importFile} aria-busy={importing}>
        {importing ? 'Importing…' : 'Import'}
      </button>
    </footer>
  </article>
</dialog>

<!-- Budgets CSV import modal (Pico) -->
<dialog open={showBudgetImport}>
  <article>
    <header>
      <button aria-label="Close" rel="prev" onclick={() => { if (!budgetImporting) showBudgetImport = false; }}></button>
      <p><strong>Import budgets</strong></p>
    </header>
    <p>Choose a .csv file with columns <strong>Name, Category, Supercategory, Budget, From, Till</strong>. Rows whose category/supercategory isn't in the database are skipped.</p>
    <input
      type="file"
      accept=".csv,text/csv"
      disabled={budgetImporting}
      onchange={(e) => { budgetImportFile = e.target.files[0] || null; budgetImportMessage = ''; budgetSkipped = []; }}
    />
    {#if budgetImportMessage}<p>{budgetImportMessage}</p>{/if}
    {#if budgetSkipped.length > 0}
      <ul style="font-size: 0.85rem; color: var(--pico-muted-color)">
        {#each budgetSkipped as s}
          <li>{'Line ' + s.line + (s.name ? ' (' + s.name + ')' : '') + ': ' + s.reason}</li>
        {/each}
      </ul>
    {/if}
    <footer>
      <button class="secondary" onclick={() => (showBudgetImport = false)} disabled={budgetImporting}>Close</button>
      <button onclick={runBudgetImport} disabled={budgetImporting || !budgetImportFile} aria-busy={budgetImporting}>
        {budgetImporting ? 'Importing…' : 'Import'}
      </button>
    </footer>
  </article>
</dialog>

<!-- Yandex Disk sync modal (Pico): connect once, then manual pull-merge-push -->
<dialog open={showSync}>
  <article>
    <header>
      <button aria-label="Close" rel="prev" onclick={() => { if (!syncing && !connecting) showSync = false; }}></button>
      <p><strong>Yandex Disk sync</strong></p>
    </header>
    {#if syncConnected}
      <p>
        Sync downloads <strong>expenses.csv</strong> and <strong>budgets.csv</strong> from the
        app folder on your Yandex Disk, merges them into this device (nothing local is lost or
        duplicated), then uploads the combined data back. Sync each device in turn to bring
        them all up to date.
      </p>
    {:else}
      <p>
        {#if yadisk.CLIENT_ID}
          <a href={yadisk.signInUrl()} target="_blank" rel="noopener">Get a token from Yandex</a>
          (a Yandex page will show it after you confirm), then paste it here to connect
          this device.
        {:else}
          Paste a Yandex Disk OAuth token to connect this device.
        {/if}
      </p>
      <input
        type="password"
        placeholder="OAuth token"
        autocomplete="off"
        disabled={connecting}
        bind:value={syncToken}
      />
    {/if}
    {#if syncFallback}
      <p>
        Your browser's privacy settings blocked downloading
        <strong>{syncFallback.name}</strong> from Disk. Save it as a regular
        download, then pick the saved file:
      </p>
      <p>
        <button onclick={fallbackDownload}>Download {syncFallback.name}</button>
      </p>
      {#if syncFallback.error}<p>{syncFallback.error}</p>{/if}
      <input
        type="file"
        accept=".csv,text/csv"
        onchange={(e) => fallbackFilePicked(e.target.files[0] || null)}
      />
      <p><button class="secondary" onclick={fallbackSkip}>Skip this file</button></p>
    {/if}
    {#if syncMessage}<p>{syncMessage}</p>{/if}
    <footer>
      {#if syncConnected}
        <button class="secondary" onclick={disconnectDisk} disabled={syncing}>Disconnect</button>
        <button onclick={runSync} disabled={syncing} aria-busy={syncing}>
          {syncing ? 'Syncing…' : 'Sync now'}
        </button>
      {:else}
        <button class="secondary" onclick={() => (showSync = false)} disabled={connecting}>Close</button>
        <button onclick={connectDisk} disabled={connecting || !syncToken.trim()} aria-busy={connecting}>
          {connecting ? 'Connecting…' : 'Connect'}
        </button>
      {/if}
    </footer>
  </article>
</dialog>

<!-- Currency rates modal (Pico): view stored rates, refresh from the internet -->
<dialog open={showCurrencies}>
  <article>
    <header>
      <button aria-label="Close" rel="prev" onclick={() => { if (!currenciesUpdating) showCurrencies = false; }}></button>
      <p><strong>Currencies</strong></p>
    </header>
    <p>Exchange rates per 1 EUR. Expenses entered in a foreign currency are converted to EUR with these rates at save time; updating them requires the network and never changes saved expenses.</p>
    {#if currencyRates.length > 0}
      <table>
        <thead><tr><th scope="col">Currency</th><th scope="col">Rate</th></tr></thead>
        <tbody>
          {#each currencyRates as c (c.code)}
            <tr><th scope="row">{c.code}</th><td>{c.rate}</td></tr>
          {/each}
        </tbody>
      </table>
    {/if}
    {#if currenciesMessage}<p>{currenciesMessage}</p>{/if}
    <footer>
      <button class="secondary" onclick={() => (showCurrencies = false)} disabled={currenciesUpdating}>Close</button>
      <button onclick={runCurrenciesUpdate} disabled={currenciesUpdating} aria-busy={currenciesUpdating}>
        {currenciesUpdating ? 'Updating…' : 'Update currencies'}
      </button>
    </footer>
  </article>
</dialog>

<style>
  /* Navbar shows text labels by default; icon-only on small (phone) screens.
     Icons are SVG masks (the --icon var, set per span) tinted with currentColor
     so they match the link state. */
  nav .nav-icon { display: none; }
  @media (max-width: 540px) {
    nav .nav-label { display: none; }
    nav .nav-icon {
      display: inline-block;
      width: 24px;
      height: 24px;
      vertical-align: middle;
      background-color: currentColor;
      -webkit-mask-image: var(--icon);
      mask-image: var(--icon);
      -webkit-mask-repeat: no-repeat;
      mask-repeat: no-repeat;
      -webkit-mask-position: center;
      mask-position: center;
      -webkit-mask-size: contain;
      mask-size: contain;
    }
  }
</style>
