import { test, expect } from '@playwright/test';
import { CategoriesPageObject } from './categories.po';

test('Categories: add, rename keeps expenses, delete moves them to Непонятно', async ({ page }) => {
  const categories = new CategoriesPageObject(page);
  await categories.goto();
  await expect(categories.getLoading()).toBeHidden({ timeout: 30_000 });

  await test.step('should list the seeded categories, fallback not editable', async () => {
    await expect(categories.getCategoryLink('Продукты')).toBeVisible();
    await expect(page.getByText('(fallback)')).toBeVisible();
    await expect(categories.getCategoryLink('Непонятно')).toHaveCount(0);
  });

  await test.step('should add a category', async () => {
    await categories.getAddButton().click();
    await categories.getCategoryInput().fill('E2E Cat');
    await categories.getSupercategoryInput().fill('Жизнь');
    await categories.getDialogButton('Save').click();
    await expect(categories.getCategoryLink('E2E Cat')).toBeVisible();
  });

  await test.step('should keep expenses when renamed', async () => {
    await categories.addExpense('E2E Cat', 'Жизнь', 12.5);
    await categories.addExpense('E2E Cat', 'Жизнь', 7);
    await categories.goto();
    await categories.getCategoryLink('E2E Cat').click();
    await categories.getCategoryInput().fill('E2E Renamed');
    await categories.getSupercategoryInput().fill('Еда');
    await categories.getDialogButton('Save').click();
    await expect(categories.getCategoryLink('E2E Renamed')).toBeVisible();
    await expect(categories.getCategoryLink('E2E Cat')).toHaveCount(0);
    expect(await categories.countExpenses('E2E Renamed')).toBe(2);
    expect(await categories.countExpenses('E2E Cat')).toBe(0);
  });

  await test.step('should reject renaming to an existing category', async () => {
    await categories.getCategoryLink('E2E Renamed').click();
    await categories.getCategoryInput().fill('Продукты');
    await categories.getDialogButton('Save').click();
    await expect(categories.getDialog()).toContainText('already exists');
    await categories.getDialogButton('Cancel').click();
  });

  await test.step('should move expenses to Непонятно when deleted', async () => {
    const before = await categories.countExpenses('Непонятно');
    await categories.getCategoryLink('E2E Renamed').click();
    await categories.getDialogButton('Delete').click();
    await categories.getDialogButton('Delete').click();
    await expect(page.getByText('2 expenses moved to “Непонятно”')).toBeVisible();
    await expect(categories.getCategoryLink('E2E Renamed')).toHaveCount(0);
    expect(await categories.countExpenses('Непонятно')).toBe(before + 2);
  });
});
