import { expect, test } from '@playwright/test';

/**
 * Regression: the source drawer re-focused itself on every render, so only the first
 * keystroke reached a field inside it. These tests type character by character on purpose
 * — `fill()` sets a value in one operation and does not reproduce the bug.
 */
test.describe.configure({ mode: 'serial' });

const SOURCE = 'Known limitations (synthetic)';

test('typing into the evidence drawer keeps focus and keeps every character', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/evidence');
  await page.getByRole('button', { name: SOURCE }).first().click();

  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();

  const title = drawer.getByRole('textbox').first();
  await title.click();
  await title.pressSequentially(' edited by hand', { delay: 20 });

  await expect(title).toHaveValue(`${SOURCE} edited by hand`);
  await expect(title).toBeFocused();

  // The notes field behaves the same way. It is seeded with text, so typing appends:
  // what matters is that all 34 characters arrive, not just the first.
  const notes = drawer.getByRole('textbox').nth(1);
  const notesBefore = await notes.inputValue();
  await notes.click();
  await notes.pressSequentially('checked against the recorded cases', { delay: 20 });
  await expect(notes).toHaveValue(`${notesBefore}checked against the recorded cases`);
  await expect(notes).toBeFocused();
  // Typing in one field does not disturb the other.
  await expect(title).toHaveValue(`${SOURCE} edited by hand`);
});

test('the replace-content editor accepts typed text', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/evidence');
  await page.getByRole('button', { name: SOURCE }).first().click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('button', { name: 'Replace content' }).click();

  const editor = drawer.getByRole('textbox').last();
  const typed = '8. Typed by the regression test.';
  await editor.click();
  await editor.pressSequentially(typed, { delay: 15 });
  // The caret lands wherever the click put it, so assert the whole string arrived rather
  // than where it landed: under the bug only the first character ever appeared.
  expect(await editor.inputValue()).toContain(typed);
  await expect(editor).toBeFocused();
});

test('metadata typed in the drawer saves and appears in the list', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/evidence');
  await page.getByRole('button', { name: SOURCE }).first().click();
  const drawer = page.getByRole('dialog');

  const title = drawer.getByRole('textbox').first();
  await title.click();
  await title.pressSequentially(' (reviewed)', { delay: 20 });
  await drawer.getByRole('button', { name: 'Save metadata' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Metadata saved' })).toBeVisible();
  await expect(page.getByRole('button', { name: `${SOURCE} (reviewed)` })).toBeVisible();
});

test('escape closes the drawer and returns focus to the control that opened it', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/evidence');
  const opener = page.getByRole('button', { name: 'ReviewFlow README (synthetic)' }).first();
  await opener.click();

  const drawer = page.getByRole('dialog');
  await expect(drawer).toBeVisible();
  await expect(drawer).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
});
