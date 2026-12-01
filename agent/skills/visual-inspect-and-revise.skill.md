---
name: visual-inspect-and-revise
description: Static and visual inspection of a web UI's markup, inline scripts and layout, then targeted revision. Use whenever markup, styles or inline scripts change, when layout, spacing, truncation or contrast problems are reported, and before declaring UI work finished.
---

# Visual Inspect and Revise

A loop for checking a web page's structure and appearance, fixing what's wrong, and checking again. It works on any HTML page; the project-specific parts (which elements must exist, which text must never appear) come from the project's own configuration, not from this skill.

## When to run it
Run this skill on your own, without being asked, when:
1. You changed markup, styles or inline scripts of a page.
2. The user reports layout problems: truncated labels, bad spacing, overlapping controls, controls that don't respond.
3. A script error could break the page: a syntax error or a duplicate `const`/`let` in an inline script stops every listener in that script.
4. You're about to declare UI work finished.

## Step 1: Static inspection
Run the inspector on each page you touched:
```bash
node tests/visual_inspect.mjs path/to/page.html
```
It checks, without a browser:
- **Inline scripts parse.** Each inline `<script>` is syntax-checked with `node --check`, as a module when it's `type="module"`. JSON blocks (`application/json`, `importmap`) must be valid JSON. Scripts loaded with `src`, and templates, are skipped.
- **Element ids are unique.** A duplicate id breaks `getElementById` and label targeting silently.
- **Required elements exist.** Pass each with `--require`, as an `id` or a `class` (`--require '#save-button' --require '.toolbar'`), or list them in a JSON file with `--config` (below). Only elements written in the page's markup count; elements the page's scripts create are checked in Step 2.
- **Forbidden text is absent.** Pass regular expressions with `--forbid` for artifacts this project has produced before, such as a doubled symbol in a button label (`--forbid '>\+ \+ '`).

When a page keeps the same required elements and forbidden patterns, save them next to the inspector as `tests/visual_inspect.config.json`, keyed by page path, so every run uses them:
```json
{
  "index.html": {
    "require": ["#main-toolbar", ".results-pane"],
    "forbid": [">\\+ \\+ ", "undefined</"]
  }
}
```

## Step 2: Look at it rendered
Static checks don't see layout. Open the page in a real browser (Playwright, or Chrome DevTools MCP if it's installed) and check:
1. **Spacing and rhythm:** even gaps between groups, no stray margins or boxes, and controls that wrap cleanly instead of overflowing.
2. **Interactive state:** toggles change state, counters and badges update, delete or close actions don't also trigger the element underneath.
3. **Narrow and wide viewports:** take screenshots at a phone width and a desktop width. Combine them into one image to compare side by side (`image-grid` in lm-suite's `tools/`, or any image tool).
4. **Contrast and accessibility:** run a Lighthouse accessibility audit (`lighthouse_audit` in Chrome DevTools MCP, or `npx lighthouse <url> --only-categories=accessibility`). Text needs at least 4.5:1 against its background, in each color scheme the page supports.

## Step 3: Revise surgically
Change the smallest thing that fixes the problem: one rule, one element, one value. Reuse the page's existing variables (colors, spacing) instead of adding new literal values. Keep every control usable at every viewport width you checked.

## Step 4: Verify before finishing
Run the inspector again on every page you touched. Then run the tiers in `tests/README.md` that the project has: build and types, unit tests, Playwright smoke and screenshot tests, and the Lighthouse gate. Look at the rendered page once more. Report what each check returned; a step that didn't run is reported as not run, not as passed.
