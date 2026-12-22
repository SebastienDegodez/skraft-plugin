# Example 02 — Video Recording on Failure (TypeScript)

Domain: MonAssurance auto-insurance — eligibility check video evidence.

## `playwright.config.ts` — Video Config

```typescript
// playwright.config.ts excerpt
import { defineConfig } from '@playwright/test';

export default defineConfig({
  use: {
    baseURL: process.env.APP_BASE_URL ?? 'http://localhost:3000',
    video: { mode: 'retain-on-failure', size: { width: 1280, height: 720 } },
  },
});
```

## Test File

```typescript
// tests/e2e/eligibility-video.spec.ts
import { test, expect } from '@playwright/test';

test('underage driver should be rejected', async ({ page }) => {
  await page.goto('/eligibility/check');

  await page.getByLabel('Âge du conducteur').fill('16');
  await page.getByLabel('Province').selectOption('QC');
  await page.getByLabel('Années de permis').fill('0');
  await page.getByLabel("Nombre d'accidents").selectOption('0');
  await page.getByRole('button', { name: "Vérifier l'éligibilité" }).click();

  // Expect rejection — if this assertion fails, the video is retained
  await expect(page.getByRole('status')).toHaveText('Non éligible');
  await expect(page.getByRole('alert')).toContainText('âge minimum');
});

test('eligible driver completes full flow', async ({ page }) => {
  await page.goto('/eligibility/check');

  await page.getByLabel('Âge du conducteur').fill('35');
  await page.getByLabel('Province').selectOption('QC');
  await page.getByLabel('Années de permis').fill('15');
  await page.getByLabel("Nombre d'accidents").selectOption('0');
  await page.getByRole('button', { name: "Vérifier l'éligibilité" }).click();

  await expect(page.getByRole('status')).toHaveText('Éligible');
  await expect(page.getByRole('link', { name: 'Continuer vers le devis' })).toBeVisible();
});
```

## Accessing the Video Path

To attach the video to the test report explicitly:

```typescript
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status !== testInfo.expectedStatus) {
    const videoPath = await page.video()?.path();
    if (videoPath) {
      await testInfo.attach('video', { path: videoPath, contentType: 'video/webm' });
    }
  }
});
```

## CLI Commands

Run with video retained on failure:

```bash
npx playwright test --video=retain-on-failure
```

Always record video (all tests):

```bash
npx playwright test --video=on
```

## Video Output Location

Playwright saves videos to:

```
test-results/{test-title}-{browser}/video.webm
```

When using `retain-on-failure`, videos for passing tests are deleted automatically.
For failing tests, the `.webm` file stays and is linked in the HTML report.
