import { test, expect } from '@playwright/test';
import { DbSyncPageObject } from './db-sync.po';

const HEADER = 'Date,Amount,Currency,Original,Category,Subcategory,Desc\n';
const ROW_A = '2026-08-01,10.00,EUR,,Продукты,Еда,merge row one\n';
const ROW_B = '2026-08-02,20.00,EUR,,Такси,Транспорт,merge row two\n';
const ROW_C = '2026-08-03,30.00,EUR,,Подарки,Жизнь,merge row three\n';

test('CSV import merges instead of duplicating', async ({ page }) => {
  const po = new DbSyncPageObject(page);
  await po.goto();

  await test.step('first import adds every row', async () => {
    // The first /api call boots PGLite (WASM) inside the service worker.
    await po.importCsv(HEADER + ROW_A + ROW_B);
    await expect(po.dialog()).toContainText('Imported: 2 new of 2 rows.', { timeout: 30_000 });
    await po.closeDialog();
  });

  await test.step('re-importing the same file is a no-op', async () => {
    await po.importCsv(HEADER + ROW_A + ROW_B);
    await expect(po.dialog()).toContainText('Imported: 0 new of 2 rows, 2 already present.');
    await po.closeDialog();
  });

  await test.step('a superset file only adds the missing rows', async () => {
    await po.importCsv(HEADER + ROW_A + ROW_B + ROW_C);
    await expect(po.dialog()).toContainText('Imported: 1 new of 3 rows, 2 already present.');
    await po.closeDialog();
  });

  await test.step('the blotter shows each expense exactly once', async () => {
    // The blotter rows show date/amount/category (desc only lives in the edit
    // dialog), so assert on the row count: 3 imports → exactly 3 rows.
    await page.goto('/blotter.html');
    await page.getByRole('link', { name: 'All', exact: true }).click();
    await expect(page.locator('main table')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('main table tbody tr')).toHaveCount(3);
  });
});

test('Yandex Disk sync pulls, merges and pushes the union', async ({ page }) => {
  // Mock the Disk REST API: the remote expenses.csv holds a row this device
  // doesn't have; budgets.csv doesn't exist yet. Uploads are captured.
  const remoteCsv = HEADER + ROW_A;
  const uploaded: Record<string, string> = {};

  await page.route('https://cloud-api.yandex.net/**', async (route) => {
    const url = new URL(route.request().url());
    const name = (url.searchParams.get('path') || '').replace('app:/', '');
    if (url.pathname.endsWith('/resources/download')) {
      if (name !== 'expenses.csv') {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'DiskNotFoundError' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ href: `https://files.yadisk.mock/download/${name}` }),
      });
    }
    if (url.pathname.endsWith('/resources/upload')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ href: `https://files.yadisk.mock/upload/${name}` }),
      });
    }
    // Token check (GET /v1/disk/) and anything else.
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('https://files.yadisk.mock/**', async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split('/').pop() as string;
    if (url.pathname.includes('/download/')) {
      return route.fulfill({ status: 200, contentType: 'text/csv', body: remoteCsv });
    }
    uploaded[name] = route.request().postData() || '';
    return route.fulfill({ status: 201, body: '' });
  });

  const po = new DbSyncPageObject(page);
  await po.goto();

  await test.step('seed a local-only expense', async () => {
    await po.importCsv(HEADER + ROW_B);
    await expect(po.dialog()).toContainText('Imported: 1 new of 1 rows.', { timeout: 30_000 });
    await po.closeDialog();
  });

  await test.step('sync merges the remote row and uploads the union', async () => {
    await page.evaluate(() => localStorage.setItem('yadisk-token', 'e2e-test-token'));
    await po.openSync();
    await po.syncNowButton().click();
    await expect(po.dialog()).toContainText('Expenses: 1 new of 1 rows.', { timeout: 30_000 });
    await expect(po.dialog()).toContainText('Budgets: uploaded (no remote file yet).');

    expect(uploaded['expenses.csv']).toContain('merge row one');
    expect(uploaded['expenses.csv']).toContain('merge row two');
    expect(uploaded['budgets.csv']).toBeDefined();
    await po.closeDialog();
  });

  await test.step('both expenses are visible locally', async () => {
    await page.goto('/blotter.html');
    await page.getByRole('link', { name: 'All', exact: true }).click();
    await expect(page.locator('main table')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('main table tbody tr')).toHaveCount(2);
  });
});

test('blocked CSV download falls back to a manual file pick', async ({ page }) => {
  // Privacy features (IP Protection / Private Relay) can kill the in-page
  // fetch of the download href at network level. Simulate it by aborting the
  // download request; the sync dialog must offer a manual download + pick.
  const remoteCsv = HEADER + ROW_A;
  const uploaded: Record<string, string> = {};

  await page.route('https://cloud-api.yandex.net/**', async (route) => {
    const url = new URL(route.request().url());
    const name = (url.searchParams.get('path') || '').replace('app:/', '');
    if (url.pathname.endsWith('/resources/download')) {
      if (name !== 'expenses.csv') {
        return route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'DiskNotFoundError' }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ href: `https://files.yadisk.mock/download/${name}` }),
      });
    }
    if (url.pathname.endsWith('/resources/upload')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ href: `https://files.yadisk.mock/upload/${name}` }),
      });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  await page.route('https://files.yadisk.mock/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.includes('/download/')) return route.abort();
    uploaded[url.pathname.split('/').pop() as string] = route.request().postData() || '';
    return route.fulfill({ status: 201, body: '' });
  });

  const po = new DbSyncPageObject(page);
  await po.goto();

  await test.step('seed a local-only expense', async () => {
    await po.importCsv(HEADER + ROW_B);
    await expect(po.dialog()).toContainText('Imported: 1 new of 1 rows.', { timeout: 30_000 });
    await po.closeDialog();
  });

  await test.step('sync offers the manual fallback and completes with it', async () => {
    await page.evaluate(() => localStorage.setItem('yadisk-token', 'e2e-test-token'));
    await po.openSync();
    await po.syncNowButton().click();

    await expect(po.dialog()).toContainText('blocked downloading', { timeout: 30_000 });
    await expect(po.dialog().getByRole('button', { name: 'Download expenses.csv' })).toBeVisible();
    await po.dialog().locator('input[type=file]').setInputFiles({
      name: 'expenses.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(remoteCsv, 'utf-8'),
    });

    await expect(po.dialog()).toContainText('Expenses: 1 new of 1 rows.', { timeout: 30_000 });
    await expect(po.dialog()).toContainText('Budgets: uploaded (no remote file yet).');
    expect(uploaded['expenses.csv']).toContain('merge row one');
    expect(uploaded['expenses.csv']).toContain('merge row two');
  });
});
