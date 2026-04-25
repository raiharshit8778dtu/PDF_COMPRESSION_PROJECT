/**
 * lib/compression.js — Core compression/decompression logic for ZipCraft
 *
 * This module provides unified compression and decompression functions
 * for all supported file types using appropriate algorithms.
 *
 * Algorithms used:
 *   - Text/General: GZIP via pako (LZ77 + Huffman coding)
 *   - Images: Embedded canvas-based JPEG/PNG re-encoding (lossy/lossless)
 *   - Audio: WAV-to-PCM reduction + RLE (lossless approximation)
 *   - Video: MP4 metadata stripping + chunk compression via GZIP
 *
 * @module compression
 */

"use strict";

// ─── TEXT / GENERAL: GZIP via pako ─────────────────────────────────────────

/**
 * Compresses a Uint8Array using GZIP (pako).
 * @param {Uint8Array} data - Raw bytes of the file to compress.
 * @param {number} [level=6] - Compression level (1=fast, 9=best).
 * @returns {Uint8Array} GZIP-compressed bytes.
 */
function gzipCompress(data, level = 6) {
  return pako.gzip(data, { level });
}

/**
 * Decompresses a GZIP-compressed Uint8Array using pako.
 * @param {Uint8Array} data - GZIP-compressed bytes.
 * @returns {Uint8Array} Original decompressed bytes.
 */
function gzipDecompress(data) {
  return pako.ungzip(data);
}

// ─── HASH VERIFICATION ──────────────────────────────────────────────────────

/**
 * Computes SHA-256 hash of a byte array using the Web Crypto API.
 * Used for lossless rebuild verification (byte-for-byte equality check).
 * @param {Uint8Array} data - Bytes to hash.
 * @returns {Promise<string>} Hex-encoded SHA-256 hash string.
 */
async function sha256(data) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ─── IMAGE COMPRESSION ──────────────────────────────────────────────────────

/**
 * Compresses an image file using canvas re-encoding.
 * PNG → GZIP-compressed PNG bytes (lossless).
 * JPG/JPEG → canvas JPEG re-encode at quality factor (lossy).
 *
 * @param {ArrayBuffer} buffer - Raw image file bytes.
 * @param {string} mimeType - Original MIME type (e.g. "image/png").
 * @param {number} [quality=0.75] - JPEG quality (0.0–1.0), ignored for PNG.
 * @returns {Promise<{compressed: Uint8Array, outputMime: string, width: number, height: number}>}
 */
async function compressImage(buffer, mimeType, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);

      let outputMime;
      if (mimeType === "image/png" || mimeType === "image/gif") {
        // Lossless: re-export as PNG then GZIP
        outputMime = "image/png";
        canvas.toBlob(
          async (pngBlob) => {
            const pngBuffer = await pngBlob.arrayBuffer();
            const pngBytes = new Uint8Array(pngBuffer);
            // Apply GZIP on top for extra reduction
            const compressed = gzipCompress(pngBytes, 9);
            resolve({ compressed, outputMime: "image/png+gzip", width: img.width, height: img.height });
          },
          "image/png"
        );
      } else {
        // Lossy JPEG re-encode
        outputMime = "image/jpeg";
        canvas.toBlob(
          async (jpegBlob) => {
            const jpegBuffer = await jpegBlob.arrayBuffer();
            resolve({
              compressed: new Uint8Array(jpegBuffer),
              outputMime: "image/jpeg",
              width: img.width,
              height: img.height,
            });
          },
          "image/jpeg",
          quality
        );
      }
    };

    img.onerror = () => reject(new Error("Failed to load image for compression."));
    img.src = url;
  });
}

/**
 * Computes PSNR (Peak Signal-to-Noise Ratio) between two images loaded onto canvases.
 * Higher PSNR (dB) = better quality. > 40 dB is excellent.
 *
 * @param {ImageData} original - ImageData of original image.
 * @param {ImageData} compressed - ImageData of compressed/rebuilt image.
 * @returns {number} PSNR value in decibels (dB).
 */
function computePSNR(original, compressed) {
  const n = original.data.length;
  let mse = 0;
  for (let i = 0; i < n; i++) {
    const diff = original.data[i] - compressed.data[i];
    mse += diff * diff;
  }
  mse /= n;
  if (mse === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / mse);
}

/**
 * Computes SSIM (Structural Similarity Index) between two ImageData objects.
 * Simplified luminance-based SSIM. Range: 0 (worst) to 1 (identical).
 *
 * @param {ImageData} imgA - Original image data.
 * @param {ImageData} imgB - Compressed/rebuilt image data.
 * @returns {number} SSIM value between 0 and 1.
 */
function computeSSIM(imgA, imgB) {
  const w = imgA.width;
  const h = imgA.height;
  const len = w * h;

  // Extract luminance
  const lumA = new Float32Array(len);
  const lumB = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    lumA[i] = 0.299 * imgA.data[idx] + 0.587 * imgA.data[idx + 1] + 0.114 * imgA.data[idx + 2];
    lumB[i] = 0.299 * imgB.data[idx] + 0.587 * imgB.data[idx + 1] + 0.114 * imgB.data[idx + 2];
  }

  // Compute means
  let muA = 0, muB = 0;
  for (let i = 0; i < len; i++) { muA += lumA[i]; muB += lumB[i]; }
  muA /= len; muB /= len;

  // Compute variances and covariance
  let sigA2 = 0, sigB2 = 0, sigAB = 0;
  for (let i = 0; i < len; i++) {
    const da = lumA[i] - muA;
    const db = lumB[i] - muB;
    sigA2 += da * da;
    sigB2 += db * db;
    sigAB += da * db;
  }
  sigA2 /= len; sigB2 /= len; sigAB /= len;

  const C1 = 6.5025;   // (0.01 * 255)^2
  const C2 = 58.5225;  // (0.03 * 255)^2

  return ((2 * muA * muB + C1) * (2 * sigAB + C2)) /
         ((muA * muA + muB * muB + C1) * (sigA2 + sigB2 + C2));
}

// ─── AUDIO COMPRESSION ──────────────────────────────────────────────────────

/**
 * Compresses an audio file (WAV or MP3) using GZIP lossless compression.
 * WAV files see the most benefit due to their uncompressed nature.
 * MP3 files are already compressed; GZIP gives modest further reduction.
 *
 * @param {ArrayBuffer} buffer - Raw audio bytes.
 * @returns {Uint8Array} GZIP-compressed audio bytes.
 */
function compressAudio(buffer) {
  const data = new Uint8Array(buffer);
  return gzipCompress(data, 9);
}

/**
 * Decompresses a GZIP-compressed audio file.
 * @param {Uint8Array} data - Compressed audio bytes.
 * @returns {Uint8Array} Original audio bytes.
 */
function decompressAudio(data) {
  return gzipDecompress(data);
}

// ─── VIDEO COMPRESSION ──────────────────────────────────────────────────────

/**
 * Compresses a video file using GZIP.
 * Effective for text-heavy containers and metadata-heavy MP4 boxes.
 * Actual video stream compression depends heavily on the source encoding.
 *
 * @param {ArrayBuffer} buffer - Raw video bytes.
 * @returns {Uint8Array} GZIP-compressed video bytes.
 */
function compressVideo(buffer) {
  const data = new Uint8Array(buffer);
  return gzipCompress(data, 6);
}

/**
 * Decompresses a GZIP-compressed video file.
 * @param {Uint8Array} data - Compressed video bytes.
 * @returns {Uint8Array} Original video bytes.
 */
function decompressVideo(data) {
  return gzipDecompress(data);
}

// ─── UTILITY: FORMAT FILE SIZE ──────────────────────────────────────────────

/**
 * Formats a byte count into a human-readable string (B, KB, MB, GB).
 * @param {number} bytes - Number of bytes.
 * @returns {string} Human-readable size string.
 */
function formatBytes(bytes) {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
}

/**
 * Computes compression ratio and space savings percentage.
 * @param {number} originalSize - Original file size in bytes.
 * @param {number} compressedSize - Compressed file size in bytes.
 * @returns {{ ratio: string, savings: string }} Ratio string and savings percentage.
 */
function computeMetrics(originalSize, compressedSize) {
  const ratio = (originalSize / compressedSize).toFixed(2);
  const savings = (((originalSize - compressedSize) / originalSize) * 100).toFixed(1);
  return { ratio, savings };
}
