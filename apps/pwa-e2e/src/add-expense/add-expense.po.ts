import { Page, Locator } from '@playwright/test';

/**
 * Page object for the Add-expense page (apps/pwa/src/index.html). Selectors use
 * semantic roles and visible text where possible; the currency select has no
 * label, so it is addressed by id.
 */
export class AddExpensePageObject {
  constructor(private page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/index.html');
  }

  getAmount(): Locator {
    return this.page.getByLabel('Amount');
  }

  getCurrency(): Locator {
    return this.page.locator('#currency');
  }

  getCategory(): Locator {
    return this.page.getByLabel('Category');
  }

  getSubmit(): Locator {
    return this.page.getByRole('button', { name: 'Add expense' });
  }

  /** The "Saved expense #N (…)" confirmation line. */
  getSavedMessage(): Locator {
    return this.page.getByText(/Saved expense #\d+/);
  }
}
