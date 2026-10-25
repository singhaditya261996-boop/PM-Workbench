import { expect, test } from '@playwright/test';

/**
 * The primary journey: open the demo project, run Workflow A, read a verified finding with
 * its source, accept a decision, accept a deliverable version, change the evidence it cites
 * and see the version marked needs review.
 */
test.describe.configure({ mode: 'serial' });

test('demo banner, project list and evidence workspace', async ({ page }) => {
  await page.goto('/');
  // The mode lives in the page furniture now, not in a card: a tag plus a plain statement.
  const mode = page.getByRole('status').filter({ hasText: 'No API key configured' });
  await expect(mode).toBeVisible();
  await expect(mode.locator('.mode-tag')).toHaveText('Demo');
  await expect(mode).toContainText('never presented as agent work');
  await expect(page.getByRole('heading', { name: 'Projects', level: 1 })).toBeVisible();

  await page.getByRole('link', { name: 'ReviewFlow (synthetic demo)' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ReviewFlow');

  await page.getByRole('link', { name: 'Evidence' }).first().click();
  await expect(page.getByRole('heading', { name: 'Evidence', level: 1 })).toBeVisible();
  await expect(page.getByText('11 sources')).toBeVisible();
  await expect(page.getByText('Contains instruction-shaped text')).toBeVisible();
  await expect(page.getByText('not fetched').first()).toBeVisible();
});

test('runs workflow A and shows real stage status, checks and findings', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/workflows');
  await expect(page.getByRole('heading', { name: 'Workflows', level: 1 })).toBeVisible();
  await expect(page.getByText('Demo mode: stages replay a recorded live run')).toBeVisible();

  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Run run_', { timeout: 20_000 });

  // Real statuses only: wait for the run to actually complete.
  await expect(page.getByText('Fixture — hand-authored deterministic sample output')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.stage.completed')).toHaveCount(9, { timeout: 30_000 });

  // Deterministic checks are visible, including the deliberate excerpt failure. They are
  // recorded twice: the pass the Review agent saw, and the pass that ran once the
  // deliverables existed.
  await expect(page.getByText('Every excerpt is an exact substring of the cited source').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Before review/u })).toBeVisible();
  await expect(page.getByRole('heading', { name: /After drafting/u })).toBeVisible();
  await expect(page.getByText(/check\(s\) failed/u)).toBeVisible();
});

test('findings carry labels, verified excerpts and a source side panel', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/findings');
  await expect(page.getByRole('heading', { name: 'Findings', level: 1 })).toBeVisible();
  // The counts are a readout; the statuses are typographic states, not chips.
  await expect(page.locator('.readout').getByText('Verified excerpts')).toBeVisible();
  await expect(page.locator('.state', { hasText: 'Citation not verified' }).first()).toBeVisible();
  await expect(page.locator('.state', { hasText: 'Instruction found inside evidence' }).first()).toBeVisible();
  // Claim labels stay chips: they are the one taxonomy worth recognising at a glance.
  await expect(page.locator('.badge', { hasText: 'Observed' }).first()).toBeVisible();

  await page.getByRole('button', { name: 'src_rf_readme' }).first().click();
  const panel = page.getByRole('dialog');
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Stored content')).toBeVisible();
  await panel.getByRole('button', { name: 'Close panel' }).click();
  await expect(panel).toBeHidden();
});

test('accepting a decision records a rationale and history', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/decisions');
  await expect(page.getByRole('heading', { name: 'Decisions', level: 1 })).toBeVisible();

  const card = page.locator('li.panel').filter({ hasText: 'Make quotation verification a release gate' }).first();
  await card.getByRole('button', { name: 'Accept' }).click();
  await card.getByRole('textbox').fill('Agreed at the product review: this is the release gate before any pilot.');
  await card.getByRole('button', { name: 'Confirm accept' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Decision moved to' })).toBeVisible();
  await expect(
    page.locator('li.panel').filter({ hasText: 'Make quotation verification a release gate' }).first(),
  ).toContainText('Accepted');
});

test('deliverable: accept a version, change the evidence, see needs review', async ({ page }) => {
  await page.goto('/#/projects/prj_reviewflow_demo/deliverables');
  await page.getByRole('link', { name: 'Problem and discovery brief' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Problem and discovery brief');

  await page.getByRole('button', { name: 'Accept this version' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'accepted' })).toBeVisible();
  await expect(page.locator('.state', { hasText: 'Accepted' }).first()).toBeVisible();

  // Export stays available for an accepted version.
  await expect(page.getByRole('link', { name: 'Export Markdown' })).toHaveAttribute('href', /export\.md$/u);

  // Change a cited source.
  await page.goto('/#/projects/prj_reviewflow_demo/evidence');
  await page.getByRole('button', { name: 'ReviewFlow README (synthetic)' }).first().click();
  const panel = page.getByRole('dialog');
  await panel.getByRole('button', { name: 'Replace content' }).click();
  await panel.getByRole('textbox').last().fill('# ReviewFlow (synthetic)\n\nRewritten after the audit for the end-to-end test.\n');
  await panel.getByRole('button', { name: 'Save new content' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'needs review' })).toBeVisible();

  // The accepted version is flagged, not rewritten.
  await page.goto('/#/projects/prj_reviewflow_demo/deliverables');
  await expect(page.getByText('dependency change(s)').first()).toBeVisible();
  await page.getByRole('link', { name: 'Problem and discovery brief' }).click();
  await expect(page.getByText('Needs review.')).toBeVisible();
  await expect(page.getByText(/changed after this version was saved/u)).toBeVisible();
  await expect(page.getByText(/It has not been changed/u)).toBeVisible();
});
