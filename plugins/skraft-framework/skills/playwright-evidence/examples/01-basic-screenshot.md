# Example 01 — Basic Screenshot on Failure (TypeScript)

Domain: MonAssurance auto-insurance eligibility check page.

## Test File

```typescript
// tests/e2e/eligibility-check.spec.ts
import { test, expect } from '@playwright/test';

// On-failure screenshot hook — runs after every test in this file
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    const screenshot = await page.screenshot({ fullPage: true });
    await testInfo.attach('screenshot', { body: screenshot, contentType: 'image/png' });
  }
});

test('valid Quebec driver aged 30 should be eligible', async ({ page }) => {
  await page.goto('/eligibility/check');

  await page.getByLabel('Âge du conducteur').fill('30');
  await page.getByLabel('Province').selectOption('QC');
  await page.getByLabel('Années de permis').fill('10');
  await page.getByLabel("Nombre d'accidents").selectOption('0');
  await page.getByRole('button', { name: "Vérifier l'éligibilité" }).click();

  await expect(page.getByRole('status')).toHaveText('Éligible');
});

test('driver with 3 accidents should be rejected', async ({ page }) => {
  await page.goto('/eligibility/check');

  await page.getByLabel('Âge du conducteur').fill('22');
  await page.getByLabel('Province').selectOption('QC');
  await page.getByLabel('Années de permis').fill('2');
  await page.getByLabel("Nombre d'accidents").selectOption('3');
  await page.getByRole('button', { name: "Vérifier l'éligibilité" }).click();

  await expect(page.getByRole('status')).toHaveText('Non éligible');
  await expect(page.getByRole('alert')).toBeVisible();
});
```

## CLI Commands

Run the test file:

```bash
npx playwright test eligibility-check.spec.ts
```

Debug interactively (opens Playwright Inspector):

```bash
npx playwright test --debug eligibility-check.spec.ts
```

Run headed (visible browser):

```bash
npx playwright test --headed eligibility-check.spec.ts
```

Open the HTML report after run:

```bash
npx playwright show-report
```

## Notes

- `testInfo.attach()` embeds the screenshot inline in the HTML report — no file path needed.
- The tests find each element by its role or label (`accessible-ui-tests`).
- `test.afterEach` is scoped to the file; move to a shared `fixtures.ts` to apply across all spec files.
