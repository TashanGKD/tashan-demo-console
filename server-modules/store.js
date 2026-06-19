const fs = require("fs");

function createJsonStore({ dataDir, storeFile, delayMs = 200 }) {
  let current = null;
  let saveTimer = null;

  function load(fallback = {}) {
    try {
      current = JSON.parse(fs.readFileSync(storeFile, "utf8"));
    } catch (_) {
      current = fallback;
    }
    return current;
  }

  function get() {
    return current;
  }

  function save(next = current) {
    current = next;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
        fs.writeFileSync(storeFile, JSON.stringify(current, null, 1), "utf8");
      } catch (err) {
        console.error("store save failed:", err.message);
      }
    }, delayMs);
  }

  function flush() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(storeFile, JSON.stringify(current || {}, null, 1), "utf8");
      return true;
    } catch (err) {
      console.error("store flush failed:", err.message);
      return false;
    }
  }

  return { load, get, save, flush };
}

module.exports = { createJsonStore };
