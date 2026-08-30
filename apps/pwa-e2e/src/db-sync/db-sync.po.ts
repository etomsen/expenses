import { Page, Locator } from '@playwright/test';

/**
 * Page object for the navbar DB menu's Import and Yandex Disk Sync dialogs
 * (apps/pwa/src/lib/components/Navbar.svelte). The navbar is present on every
 * page; tests drive it from the blotter page.
 */
export class DbSyncPageObject {
  constructor(private page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/blotter.html');
  }

  /** Open the DB dropdown and click one of its menu items. */
  async openMenuItem(item: string): Promise<void> {
    await this.page.locator('nav summary', { hasText: 'DB' }).click();
    await this.page.getByRole('link', { name: item, exact: true }).click();
  }

  /** The currently open modal (only one Pico dialog is open at a time). */
  dialog(): Locator {
    return this.page.locator('dialog[open]');
  }

  async closeDialog(): Promise<void> {
    await this.dialog().locator('button[aria-label="Close"]').click();
  }

  /** Run the expenses CSV import dialog end to end with the given content. */
  async importCsv(csv: string): Promise<void> {
    await this.openMenuItem('Import');
    await this.dialog().locator('input[type=file]').setInputFiles({
      name: 'import.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf-8'),
    });
    await this.dialog().getByRole('button', { name: 'Import', exact: true }).click();
  }

  async openSync(): Promise<void> {
    await this.openMenuItem('Sync');
  }

  syncNowButton(): Locator {
    return this.dialog().getByRole('button', { name: 'Sync now' });
  }
}
