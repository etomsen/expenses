import { test, expect } from '@playwright/test';
import { AddExpensePageObject } from './add-expense.po';
import { BlotterPageObject } from '../blotter/blotter.po';

// A fresh browser context starts with an empty DB, so the currency table holds
// the seeded rates (1 EUR = 98.2 RUB): 999 RUB converts to 10.17 EUR at save.
test('Expense in a foreign currency is converted to EUR', async ({ page }) => {
  const addExpense = new AddExpensePageObject(page);
  await addExpense.goto();

  await test.step('should save a 999 RUB expense as EUR', async () => {
    await addExpense.getAmount().fill('999');
    // The dropdowns fill from the service-worker DB: the currency list starts
    // as just EUR and the category list empty, so selecting waits for PGLite
    // (WASM) to boot on first launch.
    await addExpense.getCurrency().selectOption('RUB', { timeout: 30_000 });
    await addExpense.getCategory().selectOption('Продукты', { timeout: 30_000 });
    await addExpense.getSubmit().click();
    await expect(addExpense.getSavedMessage()).toContainText('999 RUB → 10.17 EUR', {
      timeout: 30_000,
    });
  });

  await test.step('should show the EUR amount and the original entry in the blotter', async () => {
    const blotter = new BlotterPageObject(page);
    await blotter.goto();
    await expect(blotter.getLoading()).toBeHidden({ timeout: 30_000 });
    const row = blotter.getTable().getByRole('row').last();
    // The amount is an edit link; its accessible name is the "Edit" aria-label.
    await expect(row.getByRole('link', { name: 'Edit' })).toHaveText('10.17 EUR');
    await expect(row.getByRole('cell', { name: '999 RUB' })).toBeVisible();
    // Totals are computed from the converted EUR amount, not the original.
    await expect(blotter.getHeading()).toContainText('10.17 EUR');
  });
});
