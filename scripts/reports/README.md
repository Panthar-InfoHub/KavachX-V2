> **Old (Dec 2026).** The Reports page now makes real reports itself: see `lib/report/`. This builder and its
> two PDFs (13 Dec, and the 30-day sample) are no longer shown on the site.

# Sneh Automobiles reports

The Reports page (`app/reports/page.tsx`) offers two PDFs from `public/reports/`.

| PDF | Data |
|---|---|
| `sneh-automobiles-daily-2026-12-13.pdf` | **Real** — `day-2026-12-13.json` (AI descriptions, sessions, health checks and alerts recorded on 13 Dec 2026) |
| `sneh-automobiles-30-days-2026-11-14-to-2026-12-13.pdf` | **Sample** — illustrative figures, labelled on the cover and in every page footer. Keep that label. |

## Rebuild the PDFs

Terminal in the app folder:

```zsh
B=$HOME/snap/brave/common/kx-reports; mkdir -p $B
npx tsx scripts/reports/build-reports.mts $B
for f in sneh-automobiles-daily-2026-12-13 sneh-automobiles-30-days-2026-11-14-to-2026-12-13; do
  /snap/bin/brave --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=10000 \
    --print-to-pdf=$B/$f.pdf "file://$B/$f.html"
  cp $B/$f.pdf public/reports/
done
```

(Brave is a snap, so it works inside `~/snap/brave/common`. Fonts load from Google Fonts, so stay online.)
Colours come from `src/styles/tokens.css` (light theme).
