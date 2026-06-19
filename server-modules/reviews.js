function buildReviewQueueItems({ store, valueSnapshot }) {
  const explicit = store.runs.filter((r) => r.kind === "review");
  const taskCandidates = (store.workstationTasks || [])
    .filter((t) => !t.reviewDecision)
    .map((t) => {
      const skill = store.skills.find((s) => s.id === t.skillId || s.link === t.link);
      const value = skill ? valueSnapshot(skill) : {};
      const boundary = t.reviewBoundary || (skill && (skill.review || []).join("、")) || "高风险动作、对外正式输出、关键业务回写";
      return {
        id: t.id,
        taskId: t.id,
        time: t.time,
        kind: "review",
        sourceKind: "workstation-task",
        skillId: t.skillId,
        link: t.link,
        agent: t.agent || (skill && skill.name) || "外部协作助手",
        title: `${t.agent || (skill && skill.name) || "外部协作助手"} 自动任务复核`,
        risk: "高",
        source: t.source || "虚拟工位自动队列",
        skillName: skill ? skill.name : (t.agent || "外部 Skill"),
        onWorkstation: value.onWorkstation,
        stage: value.stage,
        score: value.score,
        value,
        boundary,
        routeTarget: "人工复核队列",
        detail: `提交人工复核（高）：${t.agent || "外部协作助手"} 自动任务已执行；任务目标：${t.goal || "自动检查上岗价值"}；输出：${t.output || "已写入运行记录"}；复核边界：${boundary}`,
        ok: true
      };
    });
  const candidates = store.runs
    .filter((r) => ["run", "chat"].includes(r.kind) && r.skillId)
    .map((r) => {
      const skill = store.skills.find((s) => s.id === r.skillId || s.link === r.link);
      if (!skill) return null;
      const boundary = (skill.review || []).join("、") || "高风险动作、对外正式输出、关键业务回写";
      const action = r.kind === "run" ? "试运行" : "连续追问";
      const value = valueSnapshot(skill);
      return {
        time: r.time,
        kind: "review",
        sourceKind: r.kind,
        skillId: skill.id,
        link: skill.link,
        agent: r.agent || (skill.agents && skill.agents[0]) || "外部协作助手",
        title: `${skill.name} ${action}复核`,
        risk: "高",
        source: "虚拟工位提交",
        skillName: skill.name,
        onWorkstation: value.onWorkstation,
        stage: value.stage,
        score: value.score,
        value,
        boundary,
        routeTarget: "人工复核队列",
        detail: `提交人工复核（高）：${skill.name} 已在虚拟工位产生${action}记录；复核边界：${boundary}；请确认是否涉及对外正式输出、关键业务回写或越权资料读取，结论需回写审计。`,
        ok: true
      };
    })
    .filter(Boolean);
  const recentCandidates = candidates
    .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0))
    .slice(0, 6);
  return taskCandidates.concat(recentCandidates, explicit)
    .sort((a, b) => new Date(b.time || 0) - new Date(a.time || 0))
    .slice(0, 12);
}

module.exports = { buildReviewQueueItems };
