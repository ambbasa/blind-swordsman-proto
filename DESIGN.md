# DESIGN.md — 심안: 묵검 (Siman: Ink Blade)

Authoritative visual, layout, typography, accessibility, and motion specification for the mobile-first vertical Three.js action roguelite **심안: 묵검**.

---

## 1. Visual North Star
- **Aesthetic**: Joseon Sumi-e Dark Fantasy (조선 수묵·한지·옻칠 다크 판타지).
- **Surface Hierarchy**:
  - **Arena / Void**: Deep ink-lacquer obsidian (`#07080d` → `#121016`).
  - **Modal & Panel Surface**: Dark lacquer (`rgba(14, 16, 22, 0.96)`) framed by antique gold leaf hairline (`rgba(214, 180, 106, 0.55)`).
  - **Notice / Banner Surface**: Warm hanji paper (`#efe4cc` → `#e2d2b2`) with sumi ink text (`#1b1512`) and vermilion seal accent (`#b5241b`).
- **Forbidden**: Generic SaaS glassmorphism, neon cyan-pink cyberpunk gradients, unframed flat utility stat cards, OS color emojis in runtime UI.

---

## 2. Color Tokens & Contrast (WCAG AA/AAA)
| Role | Hex / Value | Usage | Min Contrast |
| :--- | :--- | :--- | :--- |
| `--ink-void` | `#07080d` | Canvas backdrop, deep lacquer base | — |
| `--lacquer-card` | `#10131a` | Modal cards, pause/shop/level-up panels | — |
| `--paper-primary` | `#f4ecdc` | Primary body & headings on dark lacquer | >= 14:1 (AAA) |
| `--paper-muted` | `#d8ccb4` | Secondary descriptions, notes, subtitles | >= 9.5:1 (AAA) |
| `--gold-accent` | `#e8c068` | Borders, active highlights, currency, focus ring | >= 8.5:1 (AAA) |
| `--seal-vermilion` | `#b5241b` | Primary CTA (`출전`, `각인 확정`), boss danger | White text >= 5.8:1 |
| `--jade-spirit` | `#3adcb4` | Cleave 100% jade flame, school mastery, positive completion | Dark text / dark outline |
| `--danger-bright` | `#ff6b5a` | Low-HP pulse, defeat seal, enemy threat | >= 5.2:1 |

### Act Theme Accents (`#app[data-act="1..4"]`)
- **Act 1 (잿빛 도성)**: `#e1ba82` (Ash Gold)
- **Act 2 (무명 산문)**: `#7ee0c6` (Frost Jade)
- **Act 3 (혈석 제단)**: `#f0957d` (Blood Vermilion)
- **Act 4 (심연의 끝)**: `#c9a6ff` (Abyssal Violet)

---

## 3. Typography
- **Display / Brush**: `"InkBrush", "InkSerif", serif` — Title, boss splash, cleave `참` glyph, upgrade ribbon headings.
- **UI Serif**: `"InkSerif", "Noto Serif KR", serif` — Labels, buttons, mission HUD, descriptions.
- **Numeric Precision**: `font-variant-numeric: tabular-nums;` mandatory for timer, HP, combo, coins, style score, and damage.
- **Minimum Floor**: Never render any readable UI text below **`10.5px`** on mobile (`360–430px` viewports).
- **Korean Wrapping**: Always set `word-break: keep-all; overflow-wrap: break-word;` on multi-word notices (`#judgeFlash`, `#toast`, `#guide`, `.eb-box-body`, `.shop-note`) to prevent awkward syllable splits or horizontal clipping.

---

## 4. Layout, Safe Areas & Touch Targets (Mobile-First)
- **Target Viewports**: Mobile portrait `360×780` to `430×932` (primary), desktop centered preview.
- **Safe Areas**: All edge-pinned HUD & dock elements MUST respect `env(safe-area-inset-top)` and `env(safe-area-inset-bottom)`.
- **Touch Target Standard (a11y)**:
  - Primary actions (`#btnStart`, `#btnCleave`, `#btnPause`, `.dock-btn`): **`>= 48×48px`** (`#btnCleave`: `74×74px`).
  - Secondary controls (`.util-btn`, `.chap-arrow`, `.shop-tabs button`, `.stat-mul-btn`): **`>= 44px` height** (minimum `44×44px` effective tap zone).
- **Combat HUD Anchor Contract**:
  - Top-Left: Stage label + Mission progress pill (`#missionHud`).
  - Top-Right: Timer (`right: 62px`), Pause (`right: 12px`), Combo below Pause (`top: 56px`, shifts to `108px` during boss bar).
  - Bottom-Left: HP bar (`bottom: 14px`) + XP/Level + Dash count + School/Riposte badges stacked cleanly above.
  - Bottom-Right: Style grade (`bottom: 42px`) + Coins (`bottom: 14px`) at `right: 92px`; 3D Cleave Flame (`74×74px`, `bottom: 8px`, `right: 12px`) with `#chargeText` dead-centered (`min-width: 0; width: 100%`).
- **Scroll Safety**: All modal cards enforce `max-height: calc(100dvh - 28px); overflow-y: auto; overscroll-behavior: contain;`.

---

## 5. Z-Index Layer Map
| Z-Index | Layer |
| :--- | :--- |
| `0–4` | `#view` (3D WebGL), `#fxinkAtmo`, `#ink` (2D stroke canvas) |
| `6–7` | `#marks` (2D HUD/VFX canvas), `#app.hurt::after`, impact layers |
| `8–9` | `#hud`, `#hudBtns`, `#btnCleave` |
| `10` | `.ov` modal overlays (`#ov-title`, `#ov-shop`, `#ov-level`, `#ov-pause`, `#ov-result`) |
| `18–20` | `#guide` (18), `#toast` (19), `#judgeFlash` (20) — `#guide` & `#toast` MUST hide when `.ov.show` is open |
| `25–28` | `.lobby-a11y-pop` (25), `#bossCinema` (26), `#stageSeamless` (28) |
| `95` | `#ov-cutscene` (full-screen story cutscene) |

---

## 6. Motion & Interaction Rules
- **Easing**: `cubic-bezier(0.22, 1, 0.36, 1)` (brisk deceleration, never `ease-in` or `transition: all`).
- **Durations**: Button press `140ms`, modal card entrance `180ms`, state transitions `200ms`.
- **Properties**: Animate `transform` and `opacity` only (GPU-composited, zero layout thrash).
- **Accessibility**: Always provide `:focus-visible` high-contrast gold ring (`2px solid #f0c972`) and honor `@media (prefers-reduced-motion: reduce)`.
