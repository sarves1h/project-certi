# Automated Certificate Generator (HTML / CSS / JS — no backend)

Built for the Vividhata Club Technical Team shortlisting task (Option 2).

Runs **entirely in the browser** — no Python, no server, no database. Upload a
participant CSV and a certificate template image, click to place the name,
and generate a personalized PDF certificate for every participant, bundled
into a ZIP you can download.

## Why no backend?

Everything the task needs — reading a CSV, drawing text on an image, exporting
a PDF, zipping files — can be done client-side. That means:
- **Deployment is trivial**: it's static files, so GitHub Pages / Netlify /
  Vercel all work with zero configuration.
- **Nothing to explain in Python** — the whole thing is HTML/CSS/JS.

## Features

- CSV upload with flexible column matching (`name`, `Full Name`, etc.)
- Template upload (PNG/JPG)
- Click-to-position name placement with a live canvas preview (font, size,
  color, weight, alignment)
- Bulk PDF generation, one file per participant, all zipped for download
- Individual download links per certificate too
- Missing/blank names are skipped and reported with the row number — the
  batch doesn't fail because of one bad row
- Duplicate names are handled (filenames get `_2`, `_3`, etc. instead of
  overwriting each other)

## Tech Stack

- Plain HTML/CSS/JS — no framework, no build step
- [PapaParse](https://www.papaparse.com/) — CSV parsing
- [jsPDF](https://github.com/parallax/jsPDF) — turns a canvas into a PDF
- [JSZip](https://stuk.github.io/jszip/) — bundles all PDFs into one ZIP
- All three are loaded from a CDN in `index.html` — no `npm install` needed

## Project Structure

```
cert-generator-js/
├── index.html              # all three screens: upload, position, result
├── style.css
├── script.js                # all app logic
└── sample_data/
    ├── sample_participants.csv
    └── sample_template.png
```

## Running It Locally — IMPORTANT

Because the "Load sample data" button uses `fetch()` to read the sample
files, **you can't just double-click `index.html`** — browsers block
`fetch()` on `file://` pages. Everything else (uploading your own files)
works fine even opened directly, but for the smoothest test, serve the
folder locally. Two easy zero-Python options:

**Option A — VS Code:** install the "Live Server" extension, right-click
`index.html` → "Open with Live Server".

**Option B — Node (`npx`, no install needed):**
```bash
npx serve .
```
Then open the printed `http://localhost:...` URL.

## How to Smoke-Test It Yourself

1. Open the app (via Live Server or `npx serve`, see above).
2. Click **"Load sample data"** — this loads a sample CSV (6 rows, one with
   a missing name) and a sample certificate template.
3. You should land on the position screen and see **"5 valid participant(s)"**
   and **"1 row(s) skipped"** (the row with the missing name).
4. Click anywhere on the certificate template — the sample name should jump
   to that spot. Try changing font, size, color, alignment.
5. Click **"Generate Certificates"** — watch the progress bar, then you
   should land on a results screen with 5 individual download links and a
   "Download All (ZIP)" button.
6. Open one of the downloaded PDFs and confirm the name is placed correctly.

If step 3 shows different numbers or step 6's PDF looks wrong, that's the
first place to debug — most likely the CSV column names or the position
math.

## Deploying

Since this is 100% static files, any of these work with no configuration:

- **GitHub Pages**: push this folder to a repo, enable Pages on the `main`
  branch (or a `/docs` folder), done.
- **Netlify**: drag-and-drop the `cert-generator-js` folder onto
  [app.netlify.com/drop](https://app.netlify.com/drop).
- **Vercel**: `vercel deploy` from inside the folder (or connect the GitHub
  repo in the dashboard).

No environment variables, no build command, no server to keep running.

## Design Decisions Worth Explaining

- **Font size stored as a % of the template's height**, not raw pixels.
  The preview canvas is scaled down to fit the screen, but certificates are
  generated at the template's full original resolution — a percentage keeps
  the two consistent regardless of screen size.
- **Position stored as % of width/height** for the same reason — it works
  correctly no matter what resolution the template image actually is.
- **One PDF per participant**, built by drawing directly onto an off-screen
  canvas at full resolution, converting it to a PNG data URL, then handing
  that to jsPDF as a single full-page image. Simpler and more reliable than
  trying to lay out vector text in the PDF.
- **Validation is non-fatal.** A row with a missing name is set aside and
  reported (with its row number and reason) rather than stopping the whole
  batch — everyone else still gets generated.
- **No real bulk email.** True automated emailing needs a backend or a
  third-party service (e.g. EmailJS) — a plain static page can't send email
  on its own. If email is genuinely required, that's a good example of
  where you'd have to add a small serverless function; it's a reasonable
  thing to mention as a "known limitation / next step" in the interview
  round rather than something to fake.

## A Note on Testing

This was built and logic-tested (CSV column matching, row validation,
filename deduplication) offline against the sample data, but I couldn't run
a full browser click-through in this environment. **Please run the
smoke-test steps above yourself before you submit** — it should take under
two minutes and confirms the whole pipeline actually works end-to-end in a
real browser.
