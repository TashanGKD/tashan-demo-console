function buildWorkstationSchedulerStatus({ scheduler, tasks, now = Date.now() }) {
  const current = scheduler || { enabled: true, intervalMinutes: 20 };
  const latestTask = (tasks || [])[0] || null;
  const lastTickAt = current.lastTickAt || (latestTask && latestTask.time) || null;
  const intervalMinutes = Math.max(5, Number(current.intervalMinutes || 20));
  const intervalMs = intervalMinutes * 60 * 1000;
  const lastTickMs = lastTickAt ? new Date(lastTickAt).getTime() : 0;
  const nextDueAt = lastTickAt ? new Date(lastTickMs + intervalMs).toISOString() : null;
  const due = current.enabled !== false && (!lastTickAt || now - lastTickMs >= intervalMs);
  return {
    enabled: current.enabled !== false,
    intervalMinutes,
    running: !!current.running,
    lockedAt: current.lockedAt || null,
    failureCount: Math.max(0, Number(current.failureCount || 0)),
    lastError: current.lastError || null,
    lastCheckAt: current.lastCheckAt || null,
    lastTickAt,
    nextDueAt,
    due,
    lastResult: current.lastResult || null,
    latestTask
  };
}

module.exports = { buildWorkstationSchedulerStatus };
