/**
 * background.js — Service Worker for ZipCraft Extension
 *
 * Handles background tasks such as extension lifecycle events.
 * Compression and decompression are handled in popup.js to keep
 * everything within the extension popup context.
 *
 * @author ZipCraft Team
 */

// Listen for extension installation
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    console.log("ZipCraft installed successfully.");
  } else if (details.reason === "update") {
    console.log(`ZipCraft updated to version ${chrome.runtime.getManifest().version}`);
  }
});
