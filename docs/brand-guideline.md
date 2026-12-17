# Saber Group · Brand Guideline (CRM)

Source of truth: `index.css` (tokens), `index.html` (primary scale), `tailwind.config.cjs`.
Same tokens are shared with the accounting and training systems — change them in all three together.

## 1. Identity

| Item | Rule |
|---|---|
| Name | Saber Group Academy · أكاديمية صابر جروب |
| Tab title | `SG · المبيعات` (short, always `SG · <system>`) |
| Tone | Professional, warm, direct. Egyptian Arabic for staff-facing copy, Modern Standard Arabic for formal documents |
| Direction | RTL first (`dir="rtl"`, `lang="ar"`). LTR must still work (`[dir=ltr]` overrides) |
| Logo | `public/saber-group-logo.png` — white wordmark with orange "+AI" tag |

### Logo usage
- On dark surfaces: use as is.
- On light surfaces: tint to brand red via the `.sg-crm-brand img` filter (already in `index.css`). Do not recolor by hand.
- Clear space: at least the height of the "+AI" tag on all sides. Minimum width 120 px.
- Do not stretch, rotate, add shadows/outlines, or place on busy images or on `--sg-red` backgrounds.

## 2. Color

Brand color is a single warm red. Everything else is a warm neutral so red stays the one loud thing on screen.

### Brand red
| Token | Value | Use |
|---|---|---|
| `--sg-red` | `#c73520` | Primary buttons, active-nav bar, spinner, key accents |
| `--sg-red-hover` | `#a62d1b` | Hover/pressed for primary |
| `--sg-accent` | `#9f3024` light · `#ffa36f` dark | Text/icons in brand color (passes AA on its surface) |
| `primary-50…900` | `#fcf5f4` → `#661a10` | Tailwind `primary-*` / `indigo-*`; tints, rings, charts |

Primary scale (RGB triplets in `index.html`): 50 `252 245 244` · 100 `248 230 228` · 200 `240 204 199` · 300 `230 169 161` · 400 `218 128 116` · 500 `207 87 71` · **600 `196 50 31`** · 700 `161 41 25` · 800 `129 33 20` · 900 `102 26 16`.

### Neutrals
| Token | Light | Dark | Use |
|---|---|---|---|
| `--sg-bg` | `#f5f2ed` | `#10100f` | Page background |
| `--sg-panel` | `#ffffff` | `#191716` | Cards, header, sidebar |
| `--sg-soft` | `#f7f3ee` | `#24201d` | Hover, chips, inset areas |
| `--sg-field` | `#ffffff` | `#151311` | Inputs |
| `--sg-line` | `#ddcfc3` | `#3e352f` | Dividers, card borders |
| `--sg-control` | `#9c8b7b` | `#88776a` | Input/button borders |
| `--sg-text` | `#2b231e` | `#f6f1ed` | Body text |
| `--sg-muted` | `#6c5b4e` | `#c4b7ad` | Secondary text |

### Status colors (text on its own background)
| Meaning | Light | Dark |
|---|---|---|
| Success `--sg-good` | `#176245` / `#e9f5ed` | `#8ce6b7` / `#193a2a` |
| Warning `--sg-warning` | `#805000` / `#fff3d5` | `#f4ce7a` / `#3b2d14` |
| Danger `--sg-danger` | `#9f3024` / `#fff0eb` | `#ffb4a6` / `#3b201b` |
| Info `--sg-info` | `#1d4f91` / `#e8f0fb` | `#a5c9ff` / `#18263b` |
| Check-in `--sg-checkin` | `#5b3fa8` / `#efeafb` | `#c9b8ff` / `#2a2145` |

### Rules
- Always use tokens (`var(--sg-*)` or `primary-*`). No hard-coded hex in components, no `indigo/blue` for brand accents.
- Red = primary action, active state, brand. Danger uses the same hue, so destructive actions are always **outlined** (`.is-danger`), never filled — only one filled red button per view.
- Never convey status by color alone: pair with icon or label.
- Every feature must work in light and dark.

### Contrast (WCAG, measured)
| Pair | Ratio |
|---|---|
| White on `--sg-red` (primary button) | 5.3 : 1 AA |
| `--sg-accent` on white | 7.2 : 1 AAA |
| `--sg-text` on `--sg-bg` | 13.8 : 1 AAA |
| `--sg-muted` on panel / soft | 6.5 / 5.9 : 1 AA |
| Dark: accent / text / muted on panel | 9.1 / 15.9 / 9.1 : 1 AAA |
| Status text on status bg (all five, light) | 6.2 – 7.1 : 1 AA+ |

## 3. Typography

- **Font:** Cairo (Arabic + Latin), weights 400 / 600 / 700. Fallback `Inter, sans-serif`. Numerals and `kbd` hints may use Inter.
- Base 14 px / line-height 1.8 (Arabic needs the air).

| Role | Size · weight |
|---|---|
| Page title | 24 · 700 |
| Section / card title | 16–18 · 700 |
| Body, buttons, nav | 13–14 · 600 for interactive, 400 for prose |
| Meta, counts, badges | 11–12 · 600 |

- No italics for Arabic. No all-caps. Keep line length under ~70 characters.
- Numbers (phones, amounts, IDs) stay LTR inside RTL text (`dir="ltr"` on the span).

## 4. Shape, spacing, elevation

- Radius: controls **8 px**, small chips 5–7 px, cards/panels **12 px**, pills/avatars full. Tailwind `3xl+` only for hero/empty-state art.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 28. Page padding 28 px (16 px mobile). Content max-width 1280 px.
- Borders over shadows: cards = 1 px `--sg-line`. `--sg-shadow` only for floating layers (toasts, popovers, side panels).
- Touch targets ≥ 40 px (buttons 42, inputs 44).

## 5. Components (use the existing classes)

| Need | Class / component |
|---|---|
| Button | `.sgui-button` · `.is-primary` · `.is-danger` |
| Card / panel | `.sgui-panel` |
| Status tag | `.sgui-state` + status tokens |
| Count badge | `.sgui-count` |
| Notice banner | `.sgui-notice` |
| Empty state | `.sgui-empty` (dashed border, one sentence + one action) |
| Pagination | `.sgui-pager` via `components/Pager.tsx` — 10 per page |
| Side panel | `.sgui-side-panel` |
| Toast | `.sg-crm-toast` |
| Loader | `.sg-crm-loader` |
| Icons | Lucide, 16–20 px, stroke 2, inherit text color |

States: hover = `--sg-soft` background; focus = visible 2 px ring in `primary-500`; disabled = 50 % opacity + `not-allowed`; loading = spinner, button keeps its width.

## 6. Motion
- 160 ms ease for color/background/border; 250 ms for sidebar; `fadeIn` 350 ms for page entry.
- Respect `prefers-reduced-motion` (already global). No bouncing, no looping decoration.

## 7. Voice & copy
- Short, active, second person ("اختار العميل", not "يجب على المستخدم اختيار العميل").
- Buttons name the action: "حفظ العميل", "تسجيل متابعة" — never "OK" / "Submit".
- Errors say what happened and what to do next. Empty states say what the page is for and offer the first action.
- Dates and numbers are consistent per screen; Arabic month names in staff UI.

## 8. App assets
| Asset | Status |
|---|---|
| `manifest.json` theme `#10100f`, name `SG · المبيعات` | OK |
| `icon.svg` | **Off-brand** — blue gradient + funnel glyph. Replace with red `--sg-red` tile + white Saber mark. Check `icon-192/512/maskable` PNGs and `apple-touch-icon.png` at the same time |
| Social/OG image | None — add when the login page becomes public-facing |

## 9. Don'ts
- Blue/indigo/purple as brand color (purple is reserved for check-ins).
- More than one filled red element competing in the same viewport area.
- Pure `#000` / `#fff` page backgrounds — use `--sg-bg`.
- Custom shadows, gradients, or radii outside this document.
- New fonts.
