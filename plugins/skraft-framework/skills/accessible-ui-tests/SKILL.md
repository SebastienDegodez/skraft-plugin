---
name: accessible-ui-tests
description: >
  Use when writing, changing or reviewing a user interface test (React Testing Library with
  Vitest, or Playwright), or when a test cannot find an element on the screen. Covers which query
  finds each element, by role and accessible name, the markup to fix when none does, and the
  RGAA 4.1.2 criteria such a test checks: names, labels, headings, errors, status messages,
  keyboard, language and page title.
---

# Accessible UI tests (RGAA)

## Find an element

Take the first query that fits:

| Order | Query | For |
|---|---|---|
| 1 | `getByRole(role, { name })` | buttons, links, headings (with `level`), lists, tables, rows, regions, dialogs, tabs, checkboxes, text boxes |
| 2 | `getByLabelText` (Testing Library), `getByLabel` (Playwright) | a form field its role does not single out: password, date, file |
| 3 | `getByText` | text that is not interactive |
| 4 | `getByAltText`, `getByDisplayValue` (Testing Library only) | nothing above fits |

- Narrow with `within(getByRole('region', { name }))` in Testing Library, with a chained role
  locator in Playwright.
- Never in a test you write or change: `getByTestId`, `data-testid`, `querySelector`,
  `container.*`, `.closest()`, a CSS or XPath `page.locator(…)`, `nth()` or an index to pick one
  of several elements.
- Take the name from the acceptance criterion or the i18n dictionary, in the language the test
  renders.

## When no query finds it

Fix the markup, in the same change, never the test:

| The test cannot find | Markup to write | RGAA |
|---|---|---|
| a button | `<button type="button">`, never a clickable `div` or `span` | 7.1, 7.3 |
| a button that holds only an icon | `aria-label`, the icon `aria-hidden="true"` | 11.9 |
| a link | `<a href>` with a text that says where it goes | 6.1 |
| a field | `<label htmlFor>` with the field's `id`; a placeholder is no label | 11.1 |
| an image | `alt` with its information; `alt=""` when decorative | 1.1, 1.2 |
| a section | `<section aria-labelledby>` naming its heading | 9.2 |
| a title | `<h1>` to `<h6>`, no level skipped | 9.1 |
| a list | `<ul>` or `<ol>` with `<li>`, named with `aria-labelledby` when a test looks for it | 9.3 |
| a table | `<table>` with `<caption>` and `<th scope>` | 5.4, 5.6, 5.7 |
| the main areas of the page | `header`, `nav`, `main`, `footer` | 9.2, 12.6 |
| the language of the page | `<html lang="fr">`, the code of the language displayed; it follows a language switch | 8.3, 8.4 |
| a text in another language | `lang` on the element that holds it; not for a proper noun or a word the page language's dictionary holds | 8.7, 8.8 |
| a text read in the other direction | `dir="rtl"` or `dir="ltr"` on the element that holds it | 8.10 |
| the title of the page | `<title>` that names the screen, changed on each route | 8.5, 8.6 |

A native element first; `role` and `aria-*` only where HTML has none. An element the DISTILL
acceptance test names keeps that role and name.

## Assert what a user perceives

Only for behaviour the scenario or the component has:

- **Field error**: `toHaveAccessibleErrorMessage(…)`, or `toHaveAccessibleDescription(…)` with
  `toBeInvalid()`; in the markup, `aria-invalid` and `aria-errormessage` or `aria-describedby`
  (11.10).
- **Message that appears without a page change**: `findByRole('status')`, or
  `findByRole('alert')` for an error (7.5).
- **State**: `toBeChecked()`, `toBeDisabled()`, `getByRole('button', { name, expanded: true })`,
  `{ selected: true }`, `{ pressed: true }`; never a class name.
- **Colour**: assert the text or name that carries the same information (3.1).
- **Keyboard**, for a custom widget or a dialog: reach it with `user.tab()` or
  `page.keyboard.press('Tab')`, act with Enter, Space or Escape, assert `toHaveFocus()`; a closed
  dialog gives the focus back to what opened it (7.3, 12.8).
- **Language and title**, when the change adds a page, a route, a language or a text in another
  language. In Playwright, `expect(page.getByRole('document')).toHaveAttribute('lang', 'fr')` and
  `expect(page).toHaveTitle(…)`, again after a language switch or a navigation (8.3 to 8.6). A
  component test does not load the page's HTML: there, assert only
  `expect(getByText(…)).toHaveAttribute('lang', 'en')` on the text in another language (8.7, 8.8).

## Automated audit

When the project has an accessibility engine (`axe-core`, `@axe-core/playwright`,
`vitest-axe`, `@a11ylint/core`), run it with the project's own helper on each screen the change
touches, once its content is displayed, and fix what it reports in the markup: disable no rule,
exclude no element. Add no engine to a project that has none; say so in your result.

A passing audit or test proves the criteria it checks, never RGAA conformity: never write that a
screen is conformant.
