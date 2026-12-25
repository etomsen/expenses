import { Page, Locator } from '@playwright/test';

/** Page object for the Categories page (apps/pwa/src/categories.html). */
export class CategoriesPageObject {
  constructor(private page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/categories.html');
  }

  getLoading(): Locator {
    return this.page.getByText('Loading categories…');
  }

  getAddButton(): Locator {
    return this.page.getByRole('button', { name: 'Add category' });
  }

  /** A category's row; non-fallback categories are links that open the editor. */
  getCategoryLink(name: string): Locator {
    return this.page.getByRole('link', { name, exact: true });
  }

  getRow(name: string): Locator {
    return this.page.getByRole('row').filter({ has: this.page.getByRole('cell', { name, exact: false }) });
  }

  getDialog(): Locator {
    return this.page.locator('dialog[open]');
  }

  getCategoryInput(): Locator {
    return this.getDialog().getByLabel('Category', { exact: true });
  }

  getSupercategoryInput(): Locator {
    return this.getDialog().getByLabel('Supercategory');
  }

  getDialogButton(name: string): Locator {
    return this.getDialog().getByRole('button', { name, exact: true });
  }

  /** Adds an expense straight through the SW API (the page's data layer). */
  async addExpense(category: string, supercategory: string, amount: number): Promise<void> {
    await this.page.evaluate(
      async (body) => {
        const res = await fetch('api/expenses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!res.ok) throw new Error('add expense failed: ' + res.status);
      },
      { data: '2026-01-15', amount, currency: 'EUR', desc: 'e2e', category, supercategory }
    );
  }

  /** Expenses of one category, read through the SW API. */
  async countExpenses(category: string): Promise<number> {
    return this.page.evaluate(async (c) => {
      const res = await fetch('api/expenses?category=' + encodeURIComponent(c));
      return (await res.json()).length;
    }, category);
  }
}
