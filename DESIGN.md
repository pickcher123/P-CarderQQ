# P+Carder Design System (`DESIGN.md`)

P+Carder is a luxury sports-card & collectible platform built on a **Dark Obsidian × Champagne Gold** collector's vitrine aesthetic, floating seamlessly over an interactive starry cosmos with live player login meteors.

---

## 1. Visual World & Core Surfaces
- **Void Canvas**: `#070b14` (`--background: 222 48% 5%`) with persistent starry sky + shooting login meteors (`StarrySky`).
- **Starry-Glass Integration**: Main browsing stages (GodPack 一番賞, Wish Pack 選擇組合, Homepage sections, Vault, Profile) avoid opaque outer boxes or heavy corner brackets. Individual cards use translucent obsidian glass (`bg-[#0a0f1c]/55` to `bg-[#0a0f1c]/70` with `backdrop-blur-md` / `backdrop-blur-xl`) so the cosmos breathes through.
- **Modals & Focused Dialogs**: Solid deep obsidian (`bg-[#0a0f1c]` / `from-[#0d1425] via-[#0a0f1c] to-[#070b14]`) with a single `1.5px` champagne-gold top hairline (`via-[#FDE68A]/85`) and `shadow-[0_24px_64px_rgba(0,0,0,0.88)]`.
- **Recessed Troughs (Tabs & Matrices)**: `bg-black/50 border border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.75)]`.

---

## 2. Color Tokens
| Role | Value / Tailwind Token | Usage |
|---|---|---|
| **Obsidian Void** | `#070b14` | Root canvas, browser `themeColor` |
| **Obsidian Base** | `#0a0f1c` | Cards, dialogs, popovers |
| **Champagne Gold (Primary)** | `#FDE68A` / `amber-300` / `--primary` | Primary CTAs, active tabs, prices, focus rings, caret |
| **CTA Text on Gold** | `#120d02` | High-contrast text on gold gradient buttons |
| **Ice Platinum (Secondary Tier)** | `cyan-300` / `#0e233a` | Diamond icon accents, Tier-1 / Fair verification tint |
| **Emerald Obsidian (Success)** | `emerald-400` / `#0b2720` | Verified states, 1:1 bonus guarantee, live status dots |
| **Obsidian Crimson (Prestige / Alert)** | `rose-400` / `#2f111f` | Top-tier flagship combos, destructive actions, errors |
| **Text Hierarchy** | `text-white` → `text-slate-200` → `text-slate-400` | Headings → Body → Metadata |

### Anti-Patterns (Strictly Avoid)
- No multi-color neon rainbow gradients across a single card or modal.
- No heavy opaque box walls blocking the starry sky on browsing pages.
- No stacked double bright-gold tab bars (use gold for primary navigation and obsidian glass for secondary tabs).
- No generic cyan/magenta focus rings or default browser scrollbars.

---

## 3. Typography & Numeric Precision
- **Brand Wordmark**: `Orbitron` (`font-brand`)
- **Headlines**: `Outfit`, `Plus Jakarta Sans`, `Noto Sans TC` (`font-headline`, `tracking-[-0.02em]`, `text-wrap: balance`)
- **Body**: `Plus Jakarta Sans`, `Noto Sans TC` (`font-body`, `line-height: 1.6`)
- **Numbers / Prices / Probabilities / Member Codes**: `Outfit` (`font-numbers`) or `font-mono` with **mandatory `tabular-nums`** so prices, percentages, and timers never jitter.

---

## 4. Motion & Mobile-Native Craft
- **Named Curves (`tailwind.config.ts`)**:
  - `ease-out-expo`: `cubic-bezier(0.23, 1, 0.32, 1)` for responsive UI transitions, card fans, and press states (150–250ms).
  - `ease-out-smooth`: `cubic-bezier(0.22, 1, 0.36, 1)` for modal/page entrances.
- **GPU Composite Only**: Prefer `transition-[transform,border-color,background-color,box-shadow]` over `transition-all`.
- **Tactile Feedback**: Every clickable card or primary button uses `active:scale-[0.97]` or `active:scale-[0.985]`.
- **Hover Capability Gating**: `future.hoverOnlyWhenSupported: true` + `[@media(hover:hover)]:hover:...` prevents sticky hover states on iOS/Android.
- **Mobile-Native Guarantees (`globals.css` & `layout.tsx`)**:
  - `viewportFit: 'cover'` + `themeColor: '#070b14'`
  - `-webkit-tap-highlight-color: transparent` + `touch-action: manipulation`
  - `user-select: none` on `button, [role="button"]`
  - `font-size: 16px` on inputs under `@media (pointer: coarse)` (prevents iOS auto-zoom)
  - `overscroll-behavior-x: contain` on horizontal scroll rails (`.no-scrollbar`, `.scrollbar-none`)
  - Custom champagne-gold `::selection`, `caret-color`, and slim scrollbars.
