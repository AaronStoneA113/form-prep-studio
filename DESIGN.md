---
name: onlyformprep
theme: ToolChest Dark-First Utility (Obsidian & Amber)
stack: Static HTML + CSS + Vanilla JS
---

# DESIGN.md — OnlyFormPrep

## 1. Visual Theme & Atmosphere
Compact, precision utility workspace for preparing form photos and documents locally, using the ToolChest dark-first palette (`#0b0d10`) with amber accents (`#f59e0b`) and a `body.light` toggle.

## 2. Colours & Palette Roles

### Dark Default (`:root`)
- **Canvas (`--bg`):** `#0b0d10` (`color-scheme: dark`)
- **Surface (`--surface` / `--surface-2`):** `#13161b` / `#1b1f26`
- **Border (`--border`):** `#2a303b`
- **Text (`--text` / `--muted`):** `#eef1f6` / `#9aa3b2`
- **Accent (`--accent` / `--accent-soft`):** `#f59e0b` / `rgba(245, 158, 11, 0.14)`
- **Status:** `--green`: `#22c55e`, `--red`: `#ef4444`

### Light Theme (`body.light`)
- **Canvas (`--bg`):** `#f3f5f8` (`color-scheme: light`)
- **Surface (`--surface` / `--surface-2`):** `#ffffff` / `#f8fafc`
- **Border (`--border`):** `#d8dee6`
- **Text (`--text` / `--muted`):** `#111827` / `#64748b`
- **Accent (`--accent` / `--accent-soft`):** `#d97706` / `rgba(217, 119, 6, 0.12)`

## 3. Typography Rules
- **Font:** `Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
- **Base Size:** `13px`

## 4. Layout & Standardised Spacing
- **Header (`header`):** `min-height: 58px`, `padding: 8px 18px`, 3-column grid (`1fr auto 1fr`) with centred `.tab-nav`.
- **Standardised Controls:** `--ctrl-h: 34px`, `--ctrl-r: 7px`.

## 5. Component Stylings & Elevation
- **Badges (`.badge`):** Pill-shaped (`border-radius: 999px`) with `--accent-soft` fill and `rgba(245, 158, 11, 0.35)` border.
- **Tab Nav (`.tab-nav`):** `border-radius: 10px`, `4px` inner padding, `1px solid var(--border)`.

## 6. Do's and Don'ts
- **Do** match all dropdowns, modals, and tooltips to `var(--surface)` / `var(--border)` / `var(--text)`.
- **Don't** break the `34px` control height rhythm across toolbar inputs and buttons.
