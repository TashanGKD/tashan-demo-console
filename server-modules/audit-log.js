function createAuditLog({ getStore, saveStore, nowIso, limit = 200 }) {
  if (typeof getStore !== "function") throw new Error("audit-log requires getStore");
  if (typeof saveStore !== "function") throw new Error("audit-log requires saveStore");
  if (typeof nowIso !== "function") throw new Error("audit-log requires nowIso");

  function logRun(entry) {
    const store = getStore();
    store.runs = Array.isArray(store.runs) ? store.runs : [];
    store.runs.unshift({ time: nowIso(), ...entry });
    if (store.runs.length > limit) store.runs.length = limit;
    saveStore();
    return store.runs[0];
  }

  function recentRuns(count = 50) {
    const store = getStore();
    return (Array.isArray(store.runs) ? store.runs : []).slice(0, count);
  }

  return { logRun, recentRuns };
}

module.exports = { createAuditLog };
