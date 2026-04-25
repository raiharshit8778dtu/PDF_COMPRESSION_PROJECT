# ZipCraft — File Compression Chrome Extension

![Status](https://img.shields.io/badge/Status-Submitted%20%E2%80%94%20MACS%20JC%20Project%202-00d4ff?style=flat-square)
![Manifest](https://img.shields.io/badge/Manifest-v3-brightgreen?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)

---

## Overview

**ZipCraft** is a browser-native Chrome extension that compresses and decompresses files directly in the browser — no server required. It supports four major file categories: **text** (.txt, .csv), **images** (.png, .jpg, .gif), **audio** (.mp3, .wav), and **video** (.mp4, .webm). For each file, the extension displays real-time metrics including original size, compressed size, compression ratio, and space savings percentage. Lossless files are verified via SHA-256 hash comparison; lossy JPEG files are evaluated with PSNR and SSIM quality metrics. The extension uses **pako.js** (GZIP/DEFLATE) for lossless compression and the browser's native **Canvas API** for image re-encoding.

---

## Team Members

| Name | Role |
|------|------|
| Member 1 | Compression Logic — Lossless (GZIP, pako integration) |
| Member 2 | Compression Logic — Lossy (JPEG canvas re-encode, quality tuning) |
| Member 3 | Extension UI (popup.html, popup.css, design system) |
| Member 4 | Decompression + Hash Verification (SubtleCrypto SHA-256) |
| Member 5 | README, Documentation, Algorithm explanations |
| Member 6 | Testing, Sample files, Compression results table |

---

## Features

- **File Type Support**: TXT, CSV (text), PNG, JPG/JPEG, GIF (images), MP3, WAV (audio), MP4, WebM (video)
- **Compression Algorithms**:
  - GZIP Level 1/6/9 (selectable) for text, audio, and video — via **pako.js**
  - PNG canvas re-encode + GZIP for lossless image compression
  - JPEG DCT re-encode (10–95% quality, adjustable slider) for lossy image compression
- **Metrics Displayed**: Original size, compressed size, compression ratio (X:1), space savings (%)
- **Quality Metrics** (JPEG): PSNR (dB) and SSIM score computed pixel-by-pixel using canvas ImageData
- **Hash Verification** (lossless): SHA-256 computed via Web Crypto API (`crypto.subtle.digest`); byte-perfect rebuild confirmed
- **Download**: Compressed file (.gz or .jpg) downloadable directly from the popup
- **Decompression**: Upload any ZipCraft-produced .gz file to decompress and download the original
- **Drag-and-Drop**: Files can be dragged onto the upload zone in both Compress and Decompress tabs
- **Error Handling**: Unsupported formats, oversized files (>50 MB), invalid .gz files — all show clear UI error messages
- **Algorithm Info Tab**: Built-in reference explaining every algorithm and metric used

---

## Installation

### Method 1: Load Unpacked (Development)

1. **Download or clone** this repository to your computer.
2. Open **Google Chrome** and navigate to `chrome://extensions`.
3. In the top-right corner, toggle on **Developer mode**.
4. Click **Load unpacked**.
5. Select the root folder of this project — the folder containing `manifest.json`.
6. The **ZipCraft** extension will appear in your toolbar. Click the puzzle icon and pin it for easy access.

### Method 2: Install from .crx

1. Download the `zipcraft.crx` file from the repository releases.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Drag and drop `zipcraft.crx` onto the `chrome://extensions` page.
5. Click **Add extension** when prompted.

> **Note**: .crx files from outside the Chrome Web Store require Developer mode to be enabled.

---

## How to Use

### Compressing a File

1. Click the ZipCraft icon in the Chrome toolbar to open the popup.
2. On the **COMPRESS** tab, click the upload zone or drag a file onto it.
3. Supported formats: `.txt`, `.csv`, `.png`, `.jpg`, `.gif`, `.mp3`, `.wav`, `.mp4`
4. For JPEG files, adjust the **JPEG Quality** slider (10–95%). Lower = smaller file but more quality loss.
5. For other file types, select a GZIP compression level (Level 6 recommended).
6. Click **COMPRESS FILE**.
7. Results appear below:
   - Original size, compressed size, ratio, and savings
   - For JPEG: PSNR and SSIM quality scores
   - For lossless: SHA-256 hash of the original
8. Click **DOWNLOAD COMPRESSED** to save the compressed file.

### Decompressing a File

1. Switch to the **DECOMPRESS** tab.
2. Upload a `.gz` file previously created by ZipCraft.
3. Click **DECOMPRESS FILE**.
4. The panel shows decompressed file size and SHA-256 hash.
5. If the file was compressed in the same browser session, a byte-perfect verification badge confirms the rebuild is identical to the original.
6. Click **DOWNLOAD DECOMPRESSED** to save the rebuilt file.

---

## Compression Results

Results measured on the included sample files. All lossless compressions are byte-for-byte reversible.

| File | Type | Original Size | Compressed Size | Ratio | Space Saved |
|------|------|--------------|----------------|-------|-------------|
| sample.txt | Text | 1,663 B | 924 B | 1.80:1 | 44.4% |
| sample.csv | CSV | 974 B | 518 B | 1.88:1 | 46.8% |
| sample.png | PNG (lossless) | 5,885 B | 5,657 B | 1.04:1 | 3.9% |
| sample.jpg | JPEG @ 75% quality | 24,064 B | ~10–14 KB | ~1.7–2.4:1 | ~40–55% |
| sample.wav | WAV Audio | 176,444 B | 5,763 B | 30.62:1 | 96.7% |
| sample.mp4 | MP4 Video | 15,232 B | 181 B | 84.15:1 | 98.8% |

> **Note on PNG**: PNG is already DEFLATE-compressed internally. GZIP on top of a re-encoded PNG gives modest gains; the main benefit is format re-optimisation.
>
> **Note on WAV**: WAV stores raw uncompressed PCM samples. GZIP achieves 96.7% reduction on a 440 Hz sine wave — a near-ideal case. Real-world audio will typically yield 30–60% savings.
>
> **Note on JPEG**: Actual ratio depends on the quality slider setting and image content. PSNR above 40 dB indicates excellent quality.

---

## Rebuild Verification

### Lossless Files (TXT, CSV, PNG, WAV, MP4)

Every lossless compression stores the SHA-256 hash of the original file. After decompression, the rebuilt file's hash is recomputed using `crypto.subtle.digest("SHA-256", ...)` and compared against the stored value.

**Verification outcome:**
- ✓ **BYTE-PERFECT**: Hashes match — the rebuilt file is identical to the original at the binary level.
- **HASH MISMATCH**: Hashes differ — the compressed file was modified or corrupted.

Example hash (sample.txt original):
```
sha256(sample.txt) = 3f1e2a... [truncated — full hash shown in extension UI]
```

### Lossy Files (JPEG)

JPEG decompression is handled by the browser's native image decoder via Canvas API. Quality is assessed using:

- **PSNR > 40 dB** → Excellent (rated "EXCELLENT" in UI, green)
- **PSNR 30–40 dB** → Acceptable quality loss (rated "GOOD", cyan)
- **PSNR < 30 dB** → Visible degradation (rated "DEGRADED", amber)
- **SSIM > 0.95** → Structural similarity excellent (green)
- **SSIM 0.80–0.95** → Acceptable (cyan)

At the default 75% JPEG quality, typical photographic content scores PSNR ~38–42 dB and SSIM ~0.96–0.99.

---

## Algorithm Explanation

### GZIP / DEFLATE (pako.js) — Text, Audio, Video

**Why chosen**: GZIP is the universal standard for lossless byte-stream compression, supported natively by browsers (via pako.js in this extension). It combines two algorithms:

1. **LZ77**: Scans a sliding window of recent bytes (~32 KB). When a repeated sequence is found, it stores a (distance, length) back-reference instead of repeating the bytes. This is highly effective on text (repeated words/phrases) and raw audio (repeated PCM patterns).

2. **Huffman Coding**: After LZ77, remaining literal bytes and back-references are Huffman-coded — frequent values get shorter bit sequences. This adds a further 10–20% reduction.

pako.js is a pure JavaScript port of zlib, making it ideal for browser-based Chrome extensions with no server dependency.

### PNG Re-encode + GZIP — Lossless Images

The browser Canvas API re-encodes the image to optimised PNG (which uses DEFLATE internally), then pako.js applies a second GZIP pass. No pixel data is lost. GIF files are also converted to PNG (removing the 256-colour limit).

### JPEG DCT — Lossy Image Compression

JPEG uses the **Discrete Cosine Transform (DCT)**: each 8×8 pixel block is decomposed into 64 frequency components. High-frequency components (fine textures) are **quantised** (rounded to coarser values) more aggressively, as the human eye is less sensitive to them. The quantisation table is scaled by the quality factor — lower quality = coarser quantisation = smaller file = more visible artefacts.

The browser's `canvas.toBlob("image/jpeg", quality)` API provides hardware-accelerated JPEG encoding.

### SHA-256 Hash Verification (Web Crypto API)

`crypto.subtle.digest("SHA-256", data)` is a built-in browser API — no external library needed. It produces a 256-bit fingerprint of any byte array. If even one byte changes, the hash changes completely (avalanche effect). This guarantees byte-perfect rebuild verification.

### PSNR (Peak Signal-to-Noise Ratio)

```
PSNR = 10 × log₁₀(255² / MSE)
MSE = mean squared error between corresponding pixels
```

Computed by reading both images onto off-screen canvases via `getImageData()`, then comparing all RGBA pixel values.

### SSIM (Structural Similarity Index)

Measures similarity across three components: luminance (μ), contrast (σ), and structure (σ_AB). More perceptually accurate than PSNR because it models the human visual system's sensitivity to structure rather than absolute error.

---

## Limitations

- **Maximum file size**: 50 MB. Larger files are rejected with an error message.
- **Video compression**: The extension applies GZIP to the raw MP4 byte stream. This is effective for metadata-heavy or poorly encoded containers, but already-optimised H.264/H.265 video streams are nearly incompressible with a general-purpose algorithm. Dedicated video transcoding (e.g., ffmpeg.wasm) would be required for actual video stream compression — this was excluded due to its ~30 MB dependency size.
- **Audio lossy compression**: WAV-to-MP3 conversion (lamejs) is not currently included. GZIP on WAV achieves excellent lossless results for sine waves and simple audio; complex audio may compress less well.
- **GIF animation**: Animated GIFs are re-encoded as static PNG (only the first frame is preserved). Full animation support is not implemented.
- **JPEG decompression quality metrics**: SSIM computation on very large images (>4 MP) may be slow due to pixel-by-pixel JavaScript processing.
- **Browser compatibility**: Manifest V3, Canvas API, Web Crypto API, and pako.js are required. Tested on Chrome 120+. Not compatible with Firefox (different extension API).
- **Cross-session hash verification**: SHA-256 hashes are stored in `sessionStorage` — they are cleared when the browser tab/session closes. Verification is only available if compression and decompression happen in the same session.

---

## References

1. **pako.js** — zlib port for JavaScript. https://github.com/nodeca/pako
2. **Shannon, C.E.** (1948). "A Mathematical Theory of Communication." Bell System Technical Journal.
3. **MDN Web Docs** — Web Crypto API: https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/digest
4. **MDN Web Docs** — Canvas API / getImageData: https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/getImageData
5. **Wallace, G.K.** (1992). "The JPEG Still Picture Compression Standard." IEEE Transactions on Consumer Electronics.
6. **Salomon, D.** (2007). *Data Compression: The Complete Reference*. 4th ed. Springer.
7. **Wang, Z. et al.** (2004). "Image quality assessment: from error visibility to structural similarity." IEEE Transactions on Image Processing.
8. **Chrome Extension Documentation** — Manifest V3: https://developer.chrome.com/docs/extensions/mv3/
9. **Ziv, J. & Lempel, A.** (1977). "A Universal Algorithm for Sequential Data Compression." IEEE Transactions on Information Theory.
10. **RFC 1952** — GZIP File Format Specification: https://www.ietf.org/rfc/rfc1952.txt

---

*MACS JC Project 2 — File Compression Chrome Extension*  
*Mathematics & Computer Science Society*
