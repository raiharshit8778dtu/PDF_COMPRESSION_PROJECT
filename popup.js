/**
 * popup.js — ZipCraft Chrome Extension UI Logic
 *
 * Handles all user interactions, compression/decompression orchestration,
 * metrics display, hash verification, and file downloads.
 *
 * Compression strategy by file type:
 *   - .txt / .csv     → GZIP lossless (pako)  → .gz
 *   - .png / .gif     → PNG re-encode + GZIP  → .gz
 *   - .jpg / .jpeg    → JPEG lossy re-encode  → .jpg (quality configurable)
 *   - .mp3 / .wav     → GZIP lossless         → .gz
 *   - .mp4 / .webm    → GZIP lossless         → .gz
 *
 * @author ZipCraft Team
 */

"use strict";

// ─── State ───────────────────────────────────────────────────────────────────

/** @type {File|null} Currently selected file for compression. */
let selectedFile = null;

/** @type {Uint8Array|null} Result bytes of last compression. */
let compressedBytes = null;

/** @type {string} Output MIME type of compressed file. */
let compressedMime = "";

/** @type {string} Suggested download filename for compressed output. */
let compressedFilename = "";

/** @type {string} SHA-256 hash of original file (for lossless verification). */
let originalHash = "";

/** @type {File|null} Currently selected compressed file for decompression. */
let decompFile = null;

/** @type {Uint8Array|null} Decompressed bytes. */
let decompressedBytes = null;

/** @type {string} Original filename embedded in .gz file (from custom header). */
let embeddedOriginalFilename = "";

// ─── DOM References ───────────────────────────────────────────────────────────

const uploadZone        = document.getElementById("uploadZone");
const fileInput         = document.getElementById("fileInput");
const fileInfo          = document.getElementById("fileInfo");
const fileTypeBadge     = document.getElementById("fileTypeBadge");
const fileName          = document.getElementById("fileName");
const fileSizeLabel     = document.getElementById("fileSizeLabel");
const optionsRow        = document.getElementById("optionsRow");
const qualityGroup      = document.getElementById("qualityGroup");
const qualitySlider     = document.getElementById("qualitySlider");
const qualityVal        = document.getElementById("qualityVal");
const algoSelect        = document.getElementById("algoSelect");
const compressBtn       = document.getElementById("compressBtn");
const progressWrap      = document.getElementById("progressWrap");
const progressStatus    = document.getElementById("progressStatus");
const progressFill      = document.getElementById("progressFill");
const errorMsg          = document.getElementById("errorMsg");
const errorText         = document.getElementById("errorText");
const resultsPanel      = document.getElementById("resultsPanel");
const metOriginal       = document.getElementById("metOriginal");
const metCompressed     = document.getElementById("metCompressed");
const metRatio          = document.getElementById("metRatio");
const metSavings        = document.getElementById("metSavings");
const metSavingsBytes   = document.getElementById("metSavingsBytes");
const qualityRow        = document.getElementById("qualityRow");
const metPSNR           = document.getElementById("metPSNR");
const metSSIM           = document.getElementById("metSSIM");
const metQualLevel      = document.getElementById("metQualLevel");
const hashRow           = document.getElementById("hashRow");
const hashDisplay       = document.getElementById("hashDisplay");
const hashBadge         = document.getElementById("hashBadge");
const downloadRow       = document.getElementById("downloadRow");
const downloadCompressed = document.getElementById("downloadCompressed");

const decompUploadZone   = document.getElementById("decompUploadZone");
const decompFileInput    = document.getElementById("decompFileInput");
const decompFileInfo     = document.getElementById("decompFileInfo");
const decompTypeBadge    = document.getElementById("decompTypeBadge");
const decompFileName     = document.getElementById("decompFileName");
const decompFileSizeLabel= document.getElementById("decompFileSizeLabel");
const decompressBtn      = document.getElementById("decompressBtn");
const decompProgressWrap = document.getElementById("decompProgressWrap");
const decompErrorMsg     = document.getElementById("decompErrorMsg");
const decompErrorText    = document.getElementById("decompErrorText");
const decompResult       = document.getElementById("decompResult");
const decompSize         = document.getElementById("decompSize");
const decompHash         = document.getElementById("decompHash");
const decompMatchRow     = document.getElementById("decompMatchRow");
const decompMatchBadge   = document.getElementById("decompMatchBadge");
const downloadDecompressed = document.getElementById("downloadDecompressed");

// ─── Tab Navigation ───────────────────────────────────────────────────────────

/**
 * Activates a tab by its ID, deactivating all others.
 * @param {string} tabId - The ID of the tab to activate (e.g. "compress").
 */
function activateTab(tabId) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tabId);
  });
  document.querySelectorAll(".tab-content").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `tab-${tabId}`);
  });
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => activateTab(btn.dataset.tab));
});

// ─── Drag-and-Drop ────────────────────────────────────────────────────────────

/**
 * Handles drag events on the upload zone to provide visual feedback.
 */
uploadZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadZone.classList.add("drag-over");
});

uploadZone.addEventListener("dragleave", () => {
  uploadZone.classList.remove("drag-over");
});

uploadZone.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadZone.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) handleFileSelected(file);
});

// ─── File Type Detection ──────────────────────────────────────────────────────

/**
 * Returns the broad category of a file based on its MIME type.
 * @param {File} file
 * @returns {"text"|"image-lossless"|"image-lossy"|"audio"|"video"|"unknown"}
 */
function getFileCategory(file) {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (mime === "text/plain" || mime === "text/csv" || name.endsWith(".txt") || name.endsWith(".csv")) return "text";
  if (mime === "image/png" || mime === "image/gif") return "image-lossless";
  if (mime === "image/jpeg" || mime === "image/jpg") return "image-lossy";
  if (mime === "image/webp") return "image-lossy";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "unknown";
}

/**
 * Returns a short display label for the file type badge.
 * @param {File} file
 * @returns {string} Uppercase extension string.
 */
function getFileLabel(file) {
  const ext = file.name.split(".").pop().toUpperCase();
  return ext || "FILE";
}

// ─── Compress Tab: File Selection ─────────────────────────────────────────────

fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) handleFileSelected(fileInput.files[0]);
});

/**
 * Called when a file is selected or dropped for compression.
 * Updates UI with file metadata and relevant options.
 * @param {File} file - The selected File object.
 */
function handleFileSelected(file) {
  const MAX_SIZE = 50 * 1024 * 1024; // 50 MB hard limit
  if (file.size > MAX_SIZE) {
    showError(`File too large (${formatBytes(file.size)}). Maximum size is 50 MB.`);
    return;
  }

  const category = getFileCategory(file);
  if (category === "unknown") {
    showError(`Unsupported file type "${file.type || file.name.split(".").pop()}". Supported: TXT, CSV, PNG, JPG, GIF, MP3, WAV, MP4.`);
    return;
  }

  selectedFile = file;
  hideError();
  hideResults();

  // Update file info strip
  fileTypeBadge.textContent = getFileLabel(file);
  fileName.textContent = file.name;
  fileSizeLabel.textContent = formatBytes(file.size);
  fileInfo.classList.add("visible");

  // Show options
  optionsRow.style.display = "flex";

  // Show quality slider for lossy images
  if (category === "image-lossy") {
    qualityGroup.style.display = "block";
    algoSelect.innerHTML = `<option value="jpeg">JPEG Re-encode (Lossy)</option>`;
  } else {
    qualityGroup.style.display = "none";
    algoSelect.innerHTML = `
      <option value="gzip6">GZIP (Level 6)</option>
      <option value="gzip9">GZIP (Level 9 — Max)</option>
      <option value="gzip1">GZIP (Level 1 — Fast)</option>
    `;
  }

  compressBtn.disabled = false;
}

// Quality slider live update
qualitySlider.addEventListener("input", () => {
  qualityVal.textContent = qualitySlider.value;
});

// ─── Compress ─────────────────────────────────────────────────────────────────

compressBtn.addEventListener("click", handleCompress);

/**
 * Main compression handler. Reads the selected file, applies the appropriate
 * algorithm, computes metrics, and updates the results panel.
 */
async function handleCompress() {
  if (!selectedFile) return;
  hideError();
  hideResults();
  showProgress("Compressing…");
  compressBtn.disabled = true;

  try {
    const category = getFileCategory(selectedFile);
    const buffer = await selectedFile.arrayBuffer();
    const originalSize = buffer.byteLength;

    let resultBytes;
    let isLossy = false;
    let psnrValue = null;
    let ssimValue = null;

    // ── Branch by category ────────────────────────────────
    if (category === "text" || category === "audio" || category === "video") {
      // Lossless GZIP
      const algo = algoSelect.value;
      const level = algo === "gzip9" ? 9 : algo === "gzip1" ? 1 : 6;
      updateProgress("Applying GZIP compression…");
      resultBytes = gzipCompress(new Uint8Array(buffer), level);

      // Compute and store original hash for verification
      updateProgress("Computing SHA-256 hash…");
      originalHash = await sha256(new Uint8Array(buffer));
      isLossy = false;

    } else if (category === "image-lossless") {
      // PNG + GZIP
      updateProgress("Re-encoding PNG…");
      const result = await compressImage(buffer, selectedFile.type, 1.0);
      resultBytes = result.compressed;

      updateProgress("Computing SHA-256 hash…");
      originalHash = await sha256(new Uint8Array(buffer));
      isLossy = false;

    } else if (category === "image-lossy") {
      // JPEG lossy re-encode
      const quality = parseInt(qualitySlider.value, 10) / 100;
      updateProgress("Re-encoding JPEG…");
      const result = await compressImage(buffer, selectedFile.type, quality);
      resultBytes = result.compressed;
      isLossy = true;

      // Compute PSNR and SSIM by comparing original and rebuilt images
      updateProgress("Computing quality metrics…");
      const { psnr, ssim } = await computeImageQualityMetrics(buffer, selectedFile.type, resultBytes, "image/jpeg");
      psnrValue = psnr;
      ssimValue = ssim;
    }

    compressedBytes = resultBytes;
    const compressedSize = resultBytes.byteLength;

    // Build download filename: originalname.gz (or .jpg for JPEG)
    if (category === "image-lossy") {
      compressedFilename = selectedFile.name.replace(/\.[^.]+$/, "") + "_compressed.jpg";
      compressedMime = "image/jpeg";
    } else {
      // Embed original filename in metadata by prefixing the gz file with a header
      compressedFilename = selectedFile.name + ".gz";
      compressedMime = "application/gzip";
      // Store original filename in sessionStorage for decompression tab
      sessionStorage.setItem("zc_orig_name", selectedFile.name);
      sessionStorage.setItem("zc_orig_hash", originalHash);
    }

    // ── Display metrics ────────────────────────────────────
    const { ratio, savings } = computeMetrics(originalSize, compressedSize);
    const savedBytes = originalSize - compressedSize;

    metOriginal.textContent   = formatBytes(originalSize);
    metCompressed.textContent = formatBytes(compressedSize);
    metRatio.textContent      = ratio + ":1";
    metSavings.textContent    = savings + "%";
    metSavingsBytes.textContent = `${savedBytes > 0 ? "-" : "+"}${formatBytes(Math.abs(savedBytes))}`;

    // Colour savings by magnitude
    metSavings.className = "value " + (parseFloat(savings) >= 40 ? "success" : parseFloat(savings) >= 10 ? "accent" : "warning");

    if (isLossy && psnrValue !== null) {
      qualityRow.style.display = "flex";
      hashRow.style.display = "none";

      const psnrLabel = psnrValue === Infinity ? "∞ dB (identical)" :
                        psnrValue > 40 ? `${psnrValue.toFixed(1)} dB ✦` :
                        psnrValue > 30 ? `${psnrValue.toFixed(1)} dB` :
                        `${psnrValue.toFixed(1)} dB ⚠`;

      const ssimLabel = ssimValue !== null ? ssimValue.toFixed(4) : "N/A";
      const qualLabel = psnrValue > 40 ? "EXCELLENT" : psnrValue > 30 ? "GOOD" : "DEGRADED";

      metPSNR.textContent     = psnrLabel;
      metSSIM.textContent     = ssimLabel;
      metQualLevel.textContent = qualLabel;

      metPSNR.style.color  = psnrValue > 40 ? "var(--success)" : psnrValue > 30 ? "var(--accent)" : "var(--warning)";
      metSSIM.style.color  = ssimValue > 0.95 ? "var(--success)" : ssimValue > 0.8 ? "var(--accent)" : "var(--warning)";
      metQualLevel.style.color = psnrValue > 40 ? "var(--success)" : psnrValue > 30 ? "var(--accent)" : "var(--warning)";

    } else {
      qualityRow.style.display = "none";
      hashRow.style.display = "flex";
      const shortHash = originalHash.slice(0, 16) + "…" + originalHash.slice(-8);
      hashDisplay.textContent = shortHash;
      hashBadge.style.display = "none"; // Will show after decompression verify
    }

    hideProgress();
    showResults();
    downloadRow.style.display = "flex";

  } catch (err) {
    console.error("[ZipCraft] Compression error:", err);
    hideProgress();
    showError("Compression failed: " + (err.message || "Unknown error."));
  } finally {
    compressBtn.disabled = false;
  }
}

// ─── Image Quality Metrics ────────────────────────────────────────────────────

/**
 * Renders two ArrayBuffers as images on off-screen canvases, then computes
 * PSNR and SSIM between them.
 *
 * @param {ArrayBuffer} originalBuffer - Original image bytes.
 * @param {string} originalMime - MIME type of original.
 * @param {Uint8Array} compressedBytes - Compressed/rebuilt image bytes.
 * @param {string} compressedMime - MIME type of compressed image.
 * @returns {Promise<{psnr: number, ssim: number}>}
 */
async function computeImageQualityMetrics(originalBuffer, originalMime, compressedBytes, compressedMime) {
  const getImageData = (buffer, mime) =>
    new Promise((resolve, reject) => {
      const blob = new Blob([buffer], { type: mime });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        const c = document.createElement("canvas");
        c.width = img.width; c.height = img.height;
        const ctx = c.getContext("2d");
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        resolve(ctx.getImageData(0, 0, c.width, c.height));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image load failed")); };
      img.src = url;
    });

  const imgDataA = await getImageData(originalBuffer, originalMime);
  const imgDataB = await getImageData(compressedBytes.buffer, compressedMime);

  const psnr = computePSNR(imgDataA, imgDataB);
  const ssim = computeSSIM(imgDataA, imgDataB);
  return { psnr, ssim };
}

// ─── Download Compressed ─────────────────────────────────────────────────────

downloadCompressed.addEventListener("click", () => {
  if (!compressedBytes) return;
  triggerDownload(compressedBytes, compressedFilename, compressedMime);
});

/**
 * Triggers a browser download for the given byte array.
 * @param {Uint8Array} bytes - File bytes to download.
 * @param {string} filename - Download filename.
 * @param {string} mime - MIME type for the blob.
 */
function triggerDownload(bytes, filename, mime) {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ─── Decompress Tab ───────────────────────────────────────────────────────────

decompFileInput.addEventListener("change", () => {
  if (decompFileInput.files[0]) handleDecompFileSelected(decompFileInput.files[0]);
});

decompUploadZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  decompUploadZone.classList.add("drag-over");
});

decompUploadZone.addEventListener("dragleave", () => {
  decompUploadZone.classList.remove("drag-over");
});

decompUploadZone.addEventListener("drop", (e) => {
  e.preventDefault();
  decompUploadZone.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) handleDecompFileSelected(file);
});

/**
 * Called when a compressed file is selected for decompression.
 * @param {File} file
 */
function handleDecompFileSelected(file) {
  decompFile = file;
  decompressedBytes = null;

  decompTypeBadge.textContent = file.name.split(".").pop().toUpperCase() || "GZ";
  decompFileName.textContent = file.name;
  decompFileSizeLabel.textContent = formatBytes(file.size);
  decompFileInfo.classList.add("visible");

  decompResult.classList.remove("visible");
  hideDecompError();
  decompressBtn.disabled = false;
}

decompressBtn.addEventListener("click", handleDecompress);

/**
 * Decompresses the selected .gz file using GZIP (pako.ungzip).
 * Verifies integrity using SHA-256 against the stored original hash.
 */
async function handleDecompress() {
  if (!decompFile) return;
  hideDecompError();
  decompResult.classList.remove("visible");
  decompProgressWrap.classList.add("visible");
  decompressBtn.disabled = true;

  try {
    const buffer = await decompFile.arrayBuffer();
    const data = new Uint8Array(buffer);

    // Attempt GZIP decompression
    let rebuilt;
    try {
      rebuilt = gzipDecompress(data);
    } catch (e) {
      throw new Error("File does not appear to be a valid GZIP file. Please upload a .gz file created by ZipCraft.");
    }

    decompressedBytes = rebuilt;

    // Compute SHA-256 of decompressed file
    const hash = await sha256(rebuilt);
    const shortHash = hash.slice(0, 16) + "…" + hash.slice(-8);

    decompSize.textContent = formatBytes(rebuilt.byteLength);
    decompHash.textContent = shortHash;

    // Check against stored hash (if compressed with this session)
    const storedHash = sessionStorage.getItem("zc_orig_hash");
    if (storedHash) {
      decompMatchRow.style.display = "flex";
      if (hash === storedHash) {
        decompMatchBadge.textContent = "✓ BYTE-PERFECT";
        decompMatchBadge.className = "hash-badge match";
      } else {
        decompMatchBadge.textContent = "HASH MISMATCH";
        decompMatchBadge.className = "hash-badge mismatch";
      }
    } else {
      decompMatchRow.style.display = "none";
    }

    // Determine download filename
    const storedName = sessionStorage.getItem("zc_orig_name");
    embeddedOriginalFilename = storedName || decompFile.name.replace(/\.gz$/, "");

    decompProgressWrap.classList.remove("visible");
    decompResult.classList.add("visible");

  } catch (err) {
    console.error("[ZipCraft] Decompression error:", err);
    decompProgressWrap.classList.remove("visible");
    showDecompError(err.message || "Decompression failed.");
  } finally {
    decompressBtn.disabled = false;
  }
}

downloadDecompressed.addEventListener("click", () => {
  if (!decompressedBytes) return;
  // Infer mime from stored filename
  const fname = embeddedOriginalFilename || "decompressed_file";
  const ext = fname.split(".").pop().toLowerCase();
  const mimeMap = {
    txt: "text/plain", csv: "text/csv",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    gif: "image/gif", mp3: "audio/mpeg", wav: "audio/wav",
    mp4: "video/mp4", webm: "video/webm"
  };
  const mime = mimeMap[ext] || "application/octet-stream";
  triggerDownload(decompressedBytes, fname, mime);
});

// ─── UI Helpers ───────────────────────────────────────────────────────────────

/** Shows the progress indicator with an optional status message. */
function showProgress(msg = "Processing…") {
  progressStatus.textContent = msg;
  progressWrap.classList.add("visible");
  progressFill.classList.add("indeterminate");
}

/** Updates the progress status label without touching the bar. */
function updateProgress(msg) {
  progressStatus.textContent = msg;
}

/** Hides the progress indicator. */
function hideProgress() {
  progressWrap.classList.remove("visible");
}

/** Shows an error message in the UI. */
function showError(msg) {
  errorText.textContent = msg;
  errorMsg.classList.add("visible");
}

/** Hides the error message. */
function hideError() {
  errorMsg.classList.remove("visible");
}

/** Shows the results panel. */
function showResults() {
  resultsPanel.classList.add("visible");
}

/** Hides the results panel. */
function hideResults() {
  resultsPanel.classList.remove("visible");
  downloadRow.style.display = "none";
  compressedBytes = null;
}

/** Shows a decompression-tab error. */
function showDecompError(msg) {
  decompErrorText.textContent = msg;
  decompErrorMsg.classList.add("visible");
}

/** Hides the decompression-tab error. */
function hideDecompError() {
  decompErrorMsg.classList.remove("visible");
}
