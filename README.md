# Shahid Electrical Solar Energy

A private, browser-based commercial and industrial solar PV engineering platform inspired by modern rooftop CAD workflows. Built with React, TypeScript, Vite, Tailwind CSS, Leaflet, Recharts, and jsPDF — **100% free to host on GitHub Pages with zero monthly subscriptions or paid backend servers.**

## Key Features

- **Projects Dashboard & Customer Directory**: Track active, draft, and completed commercial projects, total designed kWp capacity, favorites, search/sort, project history, and full JSON/CSV backup & restore.
- **Interactive Satellite Map & Roof CAD**: Powered by Leaflet + free Esri World Imagery satellite tiles and OpenStreetMap Nominatim location search. Draw multi-section roof polygons and obstruction keepouts, drag vertices, view metric edge lengths (m) and area (m²), set perimeter fire setbacks, or insert exact rectangular roofs by width × length.
- **Automatic & Manual Solar Panel Placement**: Configure module wattage, dimensions, Portrait/Landscape orientation, azimuth, tilt, row spacing, panel gap, and alignment. Auto-fill maximum panels strictly inside setback-inset roofs and outside keepouts, OR manually place, drag-move, Shift+click multi-select, rotate, duplicate, group, delete, and undo/redo panels.
- **Editable Equipment Library**: Built-in datasheets for Solar Panels, On-Grid & Hybrid Inverters, DC & AC Cables, Mounting Structures, and Accessories. Add, edit, or delete products freely.
- **Electrical Engineering Engine & SLD**: Temperature-dependent Voc/Vmp string sizing limits, QuickString auto-configuration, MPPT current & Isc checks, DC/AC ratio validation, copper/aluminum cable voltage drop calculations, breaker sizing, and a live Single-Line Diagram (SLD).
- **Energy Production Simulation**: Fetches real monthly solar irradiance (GHI) and ambient temperatures from the free **NASA POWER Climatology API** (with a clearly labeled latitude clear-sky offline fallback). Computes POA irradiance, NOCT thermal losses, loss breakdown tree, Performance Ratio (PR), specific yield, CO₂ offset, and annual value.
- **Downloadable Commercial PDF Reports**: Exports multi-page A4 engineering proposals branded for **Shahid Electrical Solar Energy**, featuring two separate roof visuals (**1. Satellite Roof View** with actual aerial imagery, roof boundaries, keepouts, panels, and attribution; **2. Technical Roof Layout** CAD schematic), plus electrical string verification, Bill of Materials, monthly production chart, and engineering notes.
- **Mandatory 6-Digit PIN Lock Security**: On first launch, create and confirm your own 6-digit PIN (no default PIN). Stored strictly as a salted PBKDF2-SHA256 hash (`Web Crypto API`), prompted on every visit/reload, with **Lock Now**, **Change PIN** (verifies current PIN), failed-attempt cooldown, and **Forgot PIN / Reset Access** recovery with clear data-reset warning.

---

## Run Locally on Your Windows PC

1. Install **Node.js 20.19+ or 22.12+** (required by Vite 8) from [https://nodejs.org](https://nodejs.org).
2. Download or clone this project folder onto your Windows PC.
3. Open **Command Prompt** or **PowerShell** inside the project folder and run:

   ```bash
   npm install
   npm run dev
   ```

4. Open Chrome or Edge and visit `http://localhost:3000`.
5. All projects, customers, and equipment edits save automatically in your browser. Use **Backup JSON** on the dashboard to save external copies to your hard drive.

To build a production static bundle locally:

```bash
npm run build
```

The ready-to-deploy static files will appear in the `dist/` folder.

---

## Free Hosting on GitHub Pages (No Paid Domain or Server)

This repository includes `base: './'` in `vite.config.ts`, relative asset paths (`./favicon.svg`, bundled Leaflet CSS), `public/.nojekyll`, and a ready-made GitHub Actions workflow (`.github/workflows/deploy.yml`) running on Node.js 22 (`npm ci`, `npm run lint`, and `npm run build`).

1. Create a free account at [https://github.com](https://github.com).
2. Create a new repository (for example, `my-solar-designer`, or `YOUR-USERNAME.github.io` for a root subdomain).
3. Upload/push all project files to the `main` branch.
4. Go to **Repository Settings → Pages**.
5. Under **Build and deployment → Source**, choose **GitHub Actions**.
6. Wait ~1–2 minutes for the workflow in the **Actions** tab to finish.
7. Your site will be live at:
   - `https://YOUR-USERNAME.github.io/` (if named `YOUR-USERNAME.github.io`), or
   - `https://YOUR-USERNAME.github.io/my-solar-designer/`

### Publishing Updates
Every time you push changes to the `main` branch on GitHub, the GitHub Actions workflow automatically rebuilds and updates your live website.

---

## Engineering Assumptions & Estimated Values

All simulation yields, financial savings, CO₂ offsets, and voltage-drop figures are **preliminary engineering estimates** (not measured site generation or stamped PE calculations). Verify all results against site surveys, module/inverter OEM datasheets, and local electrical codes before procurement or construction.

- **String Sizing & MPPT Window**:
  - Cold-weather open-circuit voltage: `Voc(T_min) = Voc_stc × (1 + (β_Voc / 100) × (T_min - 25))`.
  - Cold-weather MPPT upper check: `Vmp(T_min) = Vmp_stc × (1 + (β_Vmp / 100) × (T_min - 25))`.
  - Hot-weather MPPT lower check assumes rooftop cell temperature `T_cell_max = T_max + 25°C`.
  - DC string conductor ampacity is checked against `1.25 × Isc` and string cold `Voc` against cable voltage rating.
- **Cable Voltage Drop & Sizing**:
  - Assumes conductor resistivity at 70°C operating temperature: Copper `0.0214 Ω·mm²/m`, Aluminum `0.0343 Ω·mm²/m`.
  - AC nominal current assumes power factor `0.99`. Standard breaker suggestion uses `1.25 × maxAcCurrentA` rounded up to the next IEC rating step.
- **Solar Energy Simulation**:
  - Monthly irradiance (`GHI`) and ambient temperature come from NASA POWER climatology when online, or a latitude clear-sky fallback model when offline (clearly labeled in the UI and PDF report).
  - Plane-of-Array (`POA`) uses simplified monthly Erbs diffuse fraction + isotropic Liu-Jordan sky transposition (365-day non-leap year).
  - Cell temperature uses NOCT with representative peak-sun irradiance clamped to `400–950 W/m²`.
  - Inverter clipping above `DC/AC > 1.25` uses an empirical monthly estimate (not hourly clipping simulation).
  - CO₂ offset assumes a global average grid factor of `0.41 kg CO₂/kWh`.

---

## Free Data Providers, Attribution & Limits

| Provider | Purpose | Cost / Key | Attribution / Limits |
| :--- | :--- | :--- | :--- |
| **Esri World Imagery** | High-resolution satellite imagery | Free, no key required | Displayed automatically (`Imagery © Esri, Maxar, Earthstar Geographics`). Fair use for personal/low-volume viewing. |
| **Photon (Komoot) & Nominatim** | Street basemap & multi-provider address search | Free, no key required | Photon primary autocomplete + throttled Nominatim fallback (≥1.1s spacing). Pakistani address normalization + direct `lat, lng` support. Attribution `© OpenStreetMap contributors`. |
| **NASA POWER API** | Monthly solar irradiance (GHI) & temperature | Free, no key required | Public scientific climatology dataset (CORS-enabled). Falls back to labeled latitude clear-sky model when offline. |

### Architecture Note (Why No Python / PostgreSQL Backend?)
GitHub Pages hosts static HTML/JS/CSS files only and does not run Python (`pvlib`) or SQL servers (`PostgreSQL`/`SQLite`). To meet the mandatory zero-cost GitHub Pages requirement without paid servers, all solar transposition geometry, temperature-adjusted string calculations, PDF rendering, and `localStorage` persistence run directly in your browser.
