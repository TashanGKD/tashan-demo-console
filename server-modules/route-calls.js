"use strict";

function createRouteCallLog({ getStore, saveStore, nowIso, limit = 500 }) {
  if (typeof getStore !== "function") throw new Error("getStore is required");
  if (typeof saveStore !== "function") throw new Error("saveStore is required");
  if (typeof nowIso !== "function") throw new Error("nowIso is required");

  function ensureCalls() {
    const store = getStore();
    store.calls = Array.isArray(store.calls) ? store.calls : [];
    return store.calls;
  }

  function logCall(entry = {}) {
    const calls = ensureCalls();
    const record = { time: nowIso(), ...entry };
    calls.unshift(record);
    if (calls.length > limit) calls.length = limit;
    saveStore();
    return record;
  }

  function recentCalls(count = 50) {
    return ensureCalls().slice(0, count);
  }

  function usageByDay(daysBack = 7) {
    const days = {};
    const today = new Date();
    for (let i = daysBack - 1; i >= 0; i -= 1) {
      const d = new Date(today.getTime() - i * 86400000);
      days[d.toISOString().slice(0, 10)] = {};
    }
    ensureCalls().forEach((call) => {
      const day = String(call.time || "").slice(0, 10);
      if (!(day in days)) return;
      days[day][call.model] = (days[day][call.model] || 0) + 1;
    });
    return days;
  }

  return { logCall, recentCalls, usageByDay };
}

module.exports = { createRouteCallLog };
