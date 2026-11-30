# ELITE TRACK — Official Brand & Logo Guidelines

This document outlines the official brand identity, logo assets, typography, and implementation standards for **Elite Track** (National Engineering College Autonomous Placement & Performance Intelligence Platform).

---

## 1. Brand Identity Overview

The Elite Track identity is anchored by the **Hexagonal ET Emblem**:
- A bold hexagonal silhouette representing institutional precision, structural integrity, and elite performance.
- The letterforms **E** and **T** integrated into the contour.
- A distinctive **diagonal amber-gold track stripe** cutting upward across the emblem, symbolizing accelerating student placement trajectories and daily coding streaks.

All production assets are extracted directly from the finalized official brand vector PDF specifications with lossless alpha transparency.

---

## 2. Logo Variations & Asset Directory

All official production assets are housed in `/public/brand/` and `/public/`:

| Variation | Reference PDF Page | Asset Path | Format | Recommended Context |
| :--- | :--- | :--- | :--- | :--- |
| **Dark-Mode Primary Logo** | Page 1 | `/brand/elite-track-stacked-dark.svg`<br>`/brand/elite-track-symbol-dark.svg`<br>`/brand/elite-track-symbol-dark.png` | SVG / PNG | Dark-theme authentication, splash hero cards, and dark modals. |
| **Light-Mode Primary Logo** | Page 2 | `/brand/elite-track-stacked-light.svg`<br>`/brand/elite-track-symbol-light.svg`<br>`/brand/elite-track-symbol-light.png` | SVG / PNG | Light-theme documents, white cards, and print views. |
| **Standalone Brand Symbol** | Page 4 | `/brand/elite-track-symbol-dark.svg`<br>`/brand/elite-track-symbol-light.svg`<br>`/brand/elite-track-symbol-dark.png`<br>`/brand/elite-track-symbol-light.png` | SVG / PNG | Collapsed sidebars, header icons, navigation chips, loading spinners, and mobile headers. |
| **Monochrome White Logo** | Page 5 | `/brand/elite-track-symbol-mono.svg`<br>`/brand/elite-track-symbol-mono.png` | SVG / PNG | High-contrast single-color printing, dark badges, and monochrome institutional watermarks. |
| **Horizontal Wordmark Lockup** | Page 6 | `/brand/elite-track-logo-dark.svg`<br>`/brand/elite-track-logo-light.svg` | SVG | Primary desktop navigation, expanded sidebar headers, recovery screens, and report banners. |

---

## 3. Application Branding & Favicon Specs

The platform's application identity and web app manifests utilize the official brand symbol:

- **Browser Favicon (Theme-Aware):** `/public/brand/favicon.svg` & `/public/icon.svg` (uses CSS `prefers-color-scheme` to automatically switch between white and dark emblem outlines based on OS theme).
- **Alternate Fallback Favicon:** `/public/brand/elite-track-symbol-dark.png`
- **Apple Touch Icon:** `/public/apple-touch-icon.png` (180×180 px on dark institutional slate `#0A0A0E`).
- **PWA App Icon:** `/public/pwa-192x192.png` (192×192 px).
- **PWA High-Res Icon:** `/public/pwa-512x512.png` (512×512 px).
- **PWA Maskable Icon:** `/public/pwa-maskable-512x512.png` (512×512 px with 22% safe-zone margin for Android adaptive icons).

---

## 4. Typography

The official wordmark **ELITE TRACK** uses **SK Primo Regular**:
- Futuristic, geometric, wide uppercase letterforms.
- Character spacing calibrated to the official specification:
  - Letters: `E - L - I - T - E [space] T - R - A - C - K`
  - Cap height: 750 units.
  - Vector curves extracted directly from embedded TrueType quadratic Bezier curves for zero distortion and infinite retina scalability.

---

## 5. Reusable Component (`BrandLogo`)

The `<BrandLogo />` component (`src/components/common/BrandLogo.tsx`) provides zero-configuration, theme-aware logo integration across all workspaces:

```tsx
import { BrandLogo } from './components/common/BrandLogo';

// 1. Horizontal logo (Default, adapts automatically to light/dark mode)
<BrandLogo variant="horizontal" size="md" />

// 2. Standalone symbol (Ideal for headers, chips, and collapsed sidebars)
<BrandLogo variant="symbol" size="sm" />

// 3. Responsive mode (Displays symbol on mobile screens, horizontal on desktop)
<BrandLogo variant="horizontal" size="sm" responsive />

// 4. Stacked primary logo (Ideal for authentication and splash cards)
<BrandLogo variant="stacked" size="lg" />

// 5. Explicit theme override (If rendered inside a permanently dark container)
<BrandLogo variant="symbol" size="sm" theme="dark" />
```

### Component Props:

| Prop | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `variant` | `'horizontal' \| 'symbol' \| 'stacked'` | `'horizontal'` | Chooses between horizontal lockup, standalone hex symbol, or stacked mark. |
| `size` | `'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl' \| 'custom'` | `'md'` | Predefined responsive heights (`xs`=24px, `sm`=32px, `md`=40px, `lg`=56px, `xl`=80px). |
| `theme` | `'auto' \| 'dark' \| 'light' \| 'mono'` | `'auto'` | `'auto'` observes `<html>.dark` via `MutationObserver` without state duplication. |
| `responsive` | `boolean` | `false` | When true on `horizontal`, cleanly switches to compact symbol on `< sm` viewports. |
| `className` | `string` | `''` | Additional Tailwind utility classes. |
| `alt` | `string` | `'Elite Track'` | Accessible text for screen readers. |

---

## 6. Implementation Summary

1. **Authentication:**
   - **Login (3D No-Ctrl-V Scene):** Top header brand chip and 3D floating mechanical card now feature the official dark-mode ET emblem.
   - **Onboarding (3D Book Scene):** Header dossier title features the official brand emblem.
   - **Recovery & Password Reset:** Card headers display the official horizontal lockup and security badge.
2. **Global Navigation:**
   - **Institutional Header:** Features `<BrandLogo variant="symbol" size="sm" theme="dark" />` beside "Elite Track · NEC Autonomous".
   - **Student Workspace Sidebar:** Displays `<BrandLogo variant="horizontal" size="xs" />` with batch tag, and symbol in the institutional footer card.
   - **Mentor Workspace:** Features the official brand symbol in the faculty governance header.
   - **HOD Workspace:** Features the official brand symbol in the academic oversight header.
   - **Principal & Super Admin Workspace:** Features the official brand symbol in the executive governance card.
3. **System Feedback & Overlays:**
   - **Loading State (`LiquidLoadingOverlay`):** Renders the official brand symbol within the dual orbital spinner, with the horizontal wordmark above the loading message.
   - **Error Boundary:** Displays the official brand emblem in the system recovery modal and horizontal lockup in the footer.
4. **Documents & Reports:**
   - Excel workbooks (`excelExporter.ts`) now stamp official Elite Track v2.0 institutional metadata, report timestamps, and student verification records.

---

## 7. Brand Compliance Rules

- **Do Not Distort:** Always maintain the native aspect ratio (`524:554` for symbol, `~5390:860` for horizontal lockup).
- **Do Not Recreate with CSS/Text Shapes:** Always use the official exported SVG/PNG vector assets.
- **Do Not Add Unsanctioned Effects:** Do not add artificial drop shadows, outer glows, or stroke outlines not present in the official brand PDF.
- **Theme Consistency:** Always use the white-framed emblem on dark surfaces and the black-framed emblem on light surfaces.
