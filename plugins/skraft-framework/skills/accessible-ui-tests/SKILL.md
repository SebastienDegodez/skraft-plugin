---
name: accessible-ui-tests
description: >
  Use for every UI test, component (React Testing Library with Vitest) or end-to-end (Playwright),
  even if accessibility is not mentioned: writing, changing or reviewing tests of a React
  component, form, list, setting, page or multilingual screen, or a test that cannot find an
  element. Query by role and accessible name, markup to fix when none matches, RGAA 4.1.2
  criteria: names, labels, headings, errors, status messages, keyboard, language, page title.
---

# Accessible UI tests (RGAA 4.1.2)

## Query

First that fits:

1. `getByRole(role, { name })`; heading: add `level`.
2. `getByLabelText` (Testing Library), `getByLabel` (Playwright): field with no distinct role (password, date, file).
3. `getByText`: non-interactive text.
4. `getByAltText`; `getByDisplayValue` (Testing Library only).

- Narrow: `within(getByRole('region', { name }))`; Playwright: chain role locators.
- Never: `getByTestId`, `data-testid`, `querySelector`, `container.*`, `.closest()`, CSS/XPath `page.locator(…)`, `nth()`, index.
- Name: from acceptance criterion or i18n dictionary, in rendered language.

## No match: fix markup, same change, never test

| Target | Markup | RGAA |
|---|---|---|
| button | `<button type="button">`, no clickable `div`/`span` | 7.1, 7.3 |
| icon-only button | `aria-label`; icon `aria-hidden="true"` | 7.1, 1.2; in form 11.9 |
| link | `<a href>`, text says destination | 6.1, 6.2 |
| visible text + `aria-label` | label contains visible text | 6.1, 7.1, 11.2, 11.9 |
| field | `<label htmlFor>` = field `id`; placeholder is no label | 11.1 |
| image | `alt` = its information; decorative `alt=""` | 1.1, 1.3; 1.2 |
| heading | `<h1>`–`<h6>`, level follows content hierarchy | 9.1 |
| list | `<ul>`/`<ol>` + `<li>`; `aria-labelledby` if test needs name | 9.3 |
| data table | `<caption>` if titled; `<th scope="col">`/`"row"` | 5.4; 5.6, 5.7 |
| page areas | `header`, `nav`, `footer`, one visible `main` | 9.2, 12.6 |
| region | `<section aria-labelledby>` = its heading `id` | none |
| page language | `<html lang="fr">` = language displayed, follows switch | 8.3, 8.4 |
| text in other language | `lang` on it or parent; not proper noun, not word in page language's dictionary | 8.7, 8.8 |
| text in other direction | `dir="rtl"`/`"ltr"` on it | 8.10 |
| page title | `<title>` names screen, in language displayed, changes per route | 8.5, 8.6 |

Native element first; `role`/`aria-*` only where HTML has none. Element named by DISTILL acceptance test keeps role and name.

## Assert

Only behaviour scenario or component has:

- Field error: `toBeInvalid()` + `toHaveAccessibleDescription(…)`. Markup: `aria-invalid="true"` + `aria-describedby`, not `aria-errormessage` alone (11.10).
- Message without page change: `findByRole('status')` success, result, progress; `findByRole('alert')` error, warning, suggestion (7.5).
- State: `toBeChecked()`, `toBeDisabled()`, `getByRole('button', { name, expanded: true })`, `{ selected: true }`, `{ pressed: true }`; never class name (7.1).
- Colour: assert text or name carrying same information (3.1).
- Keyboard, custom widget or dialog: `user.tab()` / `page.keyboard.press('Tab')`, Enter, Space, Escape, `toHaveFocus()` (7.3); closed dialog returns focus to opener (12.8).
- Language, title: new page, route, language or foreign text; assert again after switch or navigation (8.3–8.8).
  - Playwright: `expect(page.getByRole('document')).toHaveAttribute('lang', 'fr')`, `expect(page).toHaveTitle(…)`.
  - Component test: `document.documentElement.lang`, `document.title`, only if component is page or sets them; `index.html` not loaded.
  - Foreign text: `expect(getByText(…)).toHaveAttribute('lang', 'en')`.

## Audit

Project has engine (`axe-core`, `@axe-core/playwright`, `vitest-axe`, `@a11ylint/core`): run with project helper on each touched screen, content displayed; fix markup; disable no rule, exclude no element. No engine: add none, say so in result.

Pass proves checked criteria only. Never write that a screen is RGAA conformant.
