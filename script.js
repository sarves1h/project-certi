/* =========================================================================
   Automated Certificate Generator — pure client-side (no backend)
   Vividhata Club Technical Team shortlisting task (Option 2)

   Libraries used (via CDN, see index.html):
   - PapaParse: parses the participant CSV in the browser
   - jsPDF:     turns each rendered canvas into a downloadable PDF
   - JSZip:     bundles every generated PDF into one .zip download
   ========================================================================= */

const NAME_COLUMN_CANDIDATES = [
  "name", "full name", "full_name", "participant name",
  "participant_name", "student name", "student_name",
];
const EMAIL_COLUMN_CANDIDATES = ["email", "e-mail", "email address", "email_address"];

const FONT_CSS = {
  serif: { regular: "Georgia, 'Times New Roman', serif", bold: "bold Georgia, 'Times New Roman', serif" },
  sans: { regular: "Arial, Helvetica, sans-serif", bold: "bold Arial, Helvetica, sans-serif" },
};

// ---------------------------------------------------------------------
// Application state
// ---------------------------------------------------------------------
const state = {
  validParticipants: [],   // [{ name, email }]
  invalidRows: [],         // [{ row, reason }]
  hasEmailColumn: false,
  templateImage: null,     // HTMLImageElement, fully loaded
  templateFileType: "image/png",
  settings: {
    xPct: 50,
    yPct: 50,
    fontSizePct: 6,        // font height as a % of the template's height
    fontFamily: "serif",
    bold: false,
    color: "#1a1a1a",
    align: "center",
  },
  generatedCerts: [],       // [{ name, filename, blob }]
  zipBlob: null,
};

// ---------------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------------
const el = (id) => document.getElementById(id);

const screens = {
  upload: el("screen-upload"),
  position: el("screen-position"),
  generating: el("screen-generating"),
  result: el("screen-result"),
};

function showScreen(name) {
  Object.values(screens).forEach((s) => s.classList.add("hidden"));
  screens[name].classList.remove("hidden");
}

// ---------------------------------------------------------------------
// Step 1: Upload
// ---------------------------------------------------------------------
let csvFile = null;
let templateFile = null;

el("csvInput").addEventListener("change", (e) => {
  csvFile = e.target.files[0] || null;
  updateContinueButton();
});

el("templateInput").addEventListener("change", (e) => {
  templateFile = e.target.files[0] || null;
  updateContinueButton();
});

function updateContinueButton() {
  el("continueBtn").disabled = !(csvFile && templateFile);
}

el("loadSampleBtn").addEventListener("click", async (e) => {
  e.preventDefault();
  try {
    const [csvResp, imgResp] = await Promise.all([
      fetch("sample_data/sample_participants.csv"),
      fetch("sample_data/sample_template.png"),
    ]);
    const csvBlob = await csvResp.blob();
    const imgBlob = await imgResp.blob();
    csvFile = new File([csvBlob], "sample_participants.csv", { type: "text/csv" });
    templateFile = new File([imgBlob], "sample_template.png", { type: "image/png" });
    updateContinueButton();
    await startPositioning();
  } catch (err) {
    showUploadError([
      "Could not load sample data. This usually happens when the page is opened " +
      "directly as a file:// URL — run it through a local server (e.g. VS Code's " +
      "'Live Server' extension, or `npx serve`) or a live deployment instead.",
    ]);
  }
});

el("continueBtn").addEventListener("click", startPositioning);

function showUploadError(messages) {
  const box = el("uploadErrors");
  box.innerHTML = `<ul>${messages.map((m) => `<li>${m}</li>`).join("")}</ul>`;
  box.classList.remove("hidden");
}
function clearUploadError() {
  el("uploadErrors").classList.add("hidden");
  el("uploadErrors").innerHTML = "";
}

async function startPositioning() {
  clearUploadError();
  if (!csvFile || !templateFile) return;

  try {
    const { valid, invalid, hasEmail } = await parseParticipantsCSV(csvFile);
    if (valid.length === 0) {
      const reason = invalid[0] ? invalid[0].reason : "No valid participant rows found.";
      showUploadError([reason]);
      return;
    }
    state.validParticipants = valid;
    state.invalidRows = invalid;
    state.hasEmailColumn = hasEmail;

    const img = await loadImageFromFile(templateFile);
    state.templateImage = img;
    state.templateFileType = templateFile.type || "image/png";

    enterPositionScreen();
  } catch (err) {
    showUploadError([`Something went wrong reading your files: ${err.message}`]);
  }
}

function findColumn(fields, candidates) {
  const lowerMap = {};
  fields.forEach((f) => { lowerMap[f.trim().toLowerCase()] = f; });
  for (const cand of candidates) {
    if (lowerMap[cand]) return lowerMap[cand];
  }
  return null;
}

function parseParticipantsCSV(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const fields = results.meta.fields || [];
        if (fields.length === 0) {
          resolve({ valid: [], invalid: [{ row: 0, reason: "CSV file is empty." }], hasEmail: false });
          return;
        }
        const nameCol = findColumn(fields, NAME_COLUMN_CANDIDATES);
        const emailCol = findColumn(fields, EMAIL_COLUMN_CANDIDATES);

        if (!nameCol) {
          resolve({
            valid: [], hasEmail: false,
            invalid: [{ row: 0, reason: "No name column found. Expected a column named 'name', 'full name', or similar." }],
          });
          return;
        }

        const valid = [];
        const invalid = [];
        results.data.forEach((row, idx) => {
          const lineNo = idx + 2; // +1 header, +1 for 1-indexing
          const rawName = (row[nameCol] || "").toString().trim();
          if (!rawName) {
            invalid.push({ row: lineNo, reason: "Missing name." });
            return;
          }
          let email = null;
          if (emailCol) {
            const rawEmail = (row[emailCol] || "").toString().trim();
            if (rawEmail && rawEmail.includes("@")) email = rawEmail;
          }
          valid.push({ name: rawName, email });
        });

        resolve({ valid, invalid, hasEmail: !!emailCol });
      },
      error: (err) => reject(err),
    });
  });
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not load the template image."));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Could not read the template file."));
    reader.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------------
// Step 2: Position picker
// ---------------------------------------------------------------------
const canvas = el("previewCanvas");
const ctx = canvas.getContext("2d");

function enterPositionScreen() {
  el("sampleNameLabel").textContent = `"${state.validParticipants[0].name}"`;
  renderValidationSummary();
  resizeAndDrawCanvas();
  showScreen("position");
}

function renderValidationSummary() {
  const box = el("validationSummary");
  let html = `<span class="badge badge-ok">${state.validParticipants.length} valid participant(s)</span>`;
  if (state.invalidRows.length > 0) {
    html += `<span class="badge badge-warn">${state.invalidRows.length} row(s) skipped</span>`;
    html += `<details class="invalid-details"><summary>Why were rows skipped?</summary><ul>`;
    html += state.invalidRows.map((r) => `<li>Row ${r.row}: ${r.reason}</li>`).join("");
    html += `</ul></details>`;
  }
  box.innerHTML = html;
}

function resizeAndDrawCanvas() {
  const img = state.templateImage;
  const maxW = Math.min(720, window.innerWidth - 60);
  const scale = maxW / img.width;
  canvas.width = img.width * scale;
  canvas.height = img.height * scale;
  drawPreview();
}

function drawPreview() {
  const img = state.templateImage;
  if (!img) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const { xPct, yPct, fontSizePct, fontFamily, bold, color, align } = state.settings;
  const x = (xPct / 100) * canvas.width;
  const y = (yPct / 100) * canvas.height;
  const fontPx = (fontSizePct / 100) * canvas.height;
  const fam = bold ? FONT_CSS[fontFamily].bold : FONT_CSS[fontFamily].regular;

  ctx.font = `${fontPx}px ${fam}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.fillText(state.validParticipants[0].name, x, y);

  // crosshair marker
  ctx.strokeStyle = "rgba(200, 60, 60, 0.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y);
  ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8);
  ctx.stroke();
}

canvas.addEventListener("click", (e) => {
  const rect = canvas.getBoundingClientRect();
  const clickX = e.clientX - rect.left;
  const clickY = e.clientY - rect.top;
  state.settings.xPct = (clickX / canvas.width) * 100;
  state.settings.yPct = (clickY / canvas.height) * 100;
  drawPreview();
});

el("fontFamily").addEventListener("change", (e) => { state.settings.fontFamily = e.target.value; drawPreview(); });
el("fontSize").addEventListener("input", (e) => {
  state.settings.fontSizePct = parseFloat(e.target.value);
  el("fontSizeVal").textContent = `${e.target.value}%`;
  drawPreview();
});
el("boldToggle").addEventListener("change", (e) => { state.settings.bold = e.target.checked; drawPreview(); });
el("colorPicker").addEventListener("input", (e) => { state.settings.color = e.target.value; drawPreview(); });
el("alignSelect").addEventListener("change", (e) => { state.settings.align = e.target.value; drawPreview(); });

el("backToUploadBtn").addEventListener("click", resetApp);

window.addEventListener("resize", () => {
  if (!screens.position.classList.contains("hidden")) resizeAndDrawCanvas();
});

// ---------------------------------------------------------------------
// Step 3: Generate certificates (canvas -> PDF -> zip), all client-side
// ---------------------------------------------------------------------
el("generateBtn").addEventListener("click", generateCertificates);

function safeFilenameFor(name) {
  const kept = name.replace(/[^a-zA-Z0-9 _-]/g, "").trim();
  return (kept || "certificate").replace(/\s+/g, "_");
}

async function generateCertificates() {
  showScreen("generating");
  const { jsPDF } = window.jspdf;
  const img = state.templateImage;
  const naturalW = img.naturalWidth;
  const naturalH = img.naturalHeight;

  const offscreen = document.createElement("canvas");
  offscreen.width = naturalW;
  offscreen.height = naturalH;
  const octx = offscreen.getContext("2d");

  const zip = new JSZip();
  const generated = [];
  const usedFilenames = new Set();

  const total = state.validParticipants.length;
  const { xPct, yPct, fontSizePct, fontFamily, bold, color, align } = state.settings;

  for (let i = 0; i < total; i++) {
    const p = state.validParticipants[i];

    octx.clearRect(0, 0, naturalW, naturalH);
    octx.drawImage(img, 0, 0, naturalW, naturalH);

    const x = (xPct / 100) * naturalW;
    const y = (yPct / 100) * naturalH;
    const fontPx = (fontSizePct / 100) * naturalH;
    const fam = bold ? FONT_CSS[fontFamily].bold : FONT_CSS[fontFamily].regular;

    octx.font = `${fontPx}px ${fam}`;
    octx.fillStyle = color;
    octx.textAlign = align;
    octx.textBaseline = "middle";
    octx.fillText(p.name, x, y);

    const dataUrl = offscreen.toDataURL("image/png");

    const orientation = naturalW >= naturalH ? "landscape" : "portrait";
    const pdf = new jsPDF({ orientation, unit: "px", format: [naturalW, naturalH] });
    pdf.addImage(dataUrl, "PNG", 0, 0, naturalW, naturalH);
    const pdfBlob = pdf.output("blob");

    let base = safeFilenameFor(p.name);
    let filename = `${base}.pdf`;
    let suffix = 2;
    while (usedFilenames.has(filename)) {
      filename = `${base}_${suffix}.pdf`;
      suffix++;
    }
    usedFilenames.add(filename);

    zip.file(filename, pdfBlob);
    generated.push({ name: p.name, email: p.email, filename, blob: pdfBlob });

    const pct = Math.round(((i + 1) / total) * 100);
    el("progressFill").style.width = `${pct}%`;
    el("progressLabel").textContent = `Generated ${i + 1} of ${total}…`;

    // yield to the browser every few certificates so the UI stays responsive
    if (i % 3 === 0) await new Promise((r) => requestAnimationFrame(r));
  }

  state.generatedCerts = generated;
  el("progressLabel").textContent = "Zipping everything up…";
  state.zipBlob = await zip.generateAsync({ type: "blob" });

  showResultScreen();
}

// ---------------------------------------------------------------------
// Step 4: Results
// ---------------------------------------------------------------------
function showResultScreen() {
  const summaryBox = el("resultSummary");
  let html = `<span class="badge badge-ok">${state.generatedCerts.length} certificate(s) created</span>`;
  if (state.invalidRows.length > 0) {
    html += `<span class="badge badge-warn">${state.invalidRows.length} row(s) skipped (bad data)</span>`;
  }
  summaryBox.innerHTML = html;

  const listBox = el("individualList");
  let listHtml = "<h3>Individual downloads</h3>";
  state.generatedCerts.forEach((cert) => {
    const url = URL.createObjectURL(cert.blob);
    listHtml += `<div class="individual-row">
      <span>${escapeHtml(cert.name)}${cert.email ? ` — <span class="hint">${escapeHtml(cert.email)}</span>` : ""}</span>
      <a href="${url}" download="${cert.filename}">Download PDF</a>
    </div>`;
  });
  listBox.innerHTML = listHtml;

  showScreen("result");
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str;
  return d.innerHTML;
}

el("downloadZipBtn").addEventListener("click", () => {
  if (!state.zipBlob) return;
  const url = URL.createObjectURL(state.zipBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "certificates.zip";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});

el("startOverBtn").addEventListener("click", (e) => { e.preventDefault(); resetApp(); });

function resetApp() {
  csvFile = null;
  templateFile = null;
  state.validParticipants = [];
  state.invalidRows = [];
  state.templateImage = null;
  state.generatedCerts = [];
  state.zipBlob = null;
  el("csvInput").value = "";
  el("templateInput").value = "";
  updateContinueButton();
  clearUploadError();
  showScreen("upload");
}

// initial state
showScreen("upload");
