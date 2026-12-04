# Accessibility

This project has two surfaces people use directly: the catalog site at [dotclaude.khaledsaeed.tech](https://dotclaude.khaledsaeed.tech) and the documentation in this repository. Both should be usable by everyone, whatever device, input method, or assistive technology they bring.

## Commitment

The catalog site aims to meet the [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/) at level AA. That is a target, not a certification: the site has not had a formal third-party audit, and the known gaps are listed below.

## What is in place

**Structure and semantics**

- Every page declares its language, has one `h1`, and uses landmark elements (`header`, `nav`, `main`, `footer`) with labelled navigation regions and breadcrumbs.
- A skip link is the first focusable element on the catalog and on every item, plugin, hub, and install page.
- Icon-only controls carry an accessible name, decorative icons are hidden from assistive technology, and the current page is marked with `aria-current`.

**Keyboard**

- Every control is reachable and operable with the keyboard alone, with a visible focus outline.
- On the catalog, `/` moves focus to the search field, the arrow keys walk the result rows, and `Escape` clears the search. On narrow screens `Escape` also closes the menu and returns focus to its button.
- Type filters are real buttons that expose their state with `aria-pressed` and keep focus when pressed.

**Announcements**

- The result count and the copy buttons are live regions, so a filter change or a copied command is announced without moving focus.

**Display preferences**

- Light and dark themes follow the system setting and can be switched by hand.
- Transitions, animations, and smooth scrolling are turned off when the system asks for reduced motion.
- Layouts reflow down to phone widths without horizontal scrolling, and text is sized in relative units so it scales with browser zoom.

**Without JavaScript**

- The site is static HTML. The full catalog, every item page, and every plugin page are pre-rendered, so the content is readable with scripts disabled. Search, filtering, and the theme toggle need JavaScript.

## How it is tested

- Playwright end-to-end tests (`pnpm test:e2e`, specs in [`e2e/`](e2e/)) run in CI on a desktop and a phone profile. They cover the keyboard shortcuts, focus handling on the filters, the menu's `Escape` behaviour, and the state attributes on the filter and copy controls.
- Contributors are asked to check site changes with the keyboard alone before opening a pull request.

## Known limitations

- No formal WCAG audit has been carried out, and there is no automated rule-based scan (such as axe) in CI yet.
- Testing with screen readers has been informal and does not cover every screen reader and browser pairing.
- The site has no dedicated styles for forced-colors (high contrast) mode; it relies on the browser defaults.
- The "not found" page has no skip link; its only content is a heading and a search field directly after the header.
- The single-key `/` shortcut cannot be remapped or turned off. It is ignored while focus is in a text field.
- Item pages render each item's Markdown manifest as written. Long code blocks and wide tables scroll horizontally inside their own container.
- Automated end-to-end tests run in Chromium only.

## Supported environments

The site is built with standard HTML, CSS, and a small amount of JavaScript, with no framework, and is expected to work in the current versions of Chrome, Edge, Firefox, and Safari on desktop and mobile, with the screen readers those platforms ship or commonly pair with (VoiceOver, NVDA, JAWS, TalkBack).

## Items in the registry

The skills, agents, commands, and hooks distributed here are text instructions and small scripts that run inside Claude Code. Their accessibility depends on the terminal or editor Claude Code is running in. Hook scripts write plain text and do not rely on colour alone to convey a result.

## Reporting a barrier

If something on the site or in the documentation is hard or impossible to use, please say so:

- Open an issue with the [bug report form](https://github.com/KhaledSaeed18/dotclaude/issues/new?template=bug_report.yml) and choose **Catalog site** or **Documentation** as the area.
- Or email the maintainer at [khaled18saeed@gmail.com](mailto:khaled18saeed@gmail.com) if you would rather not use GitHub.

It helps to include the page address, what you were trying to do, what happened instead, and the browser, operating system, and assistive technology (with versions) you were using. Accessibility barriers are treated as bugs, and you will get a reply saying whether and how the problem will be fixed.
