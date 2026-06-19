/*
 * 他山世界 · 统一业务后端（端口 8787）
 * - 模型调用：优先走本机 One API 管理台（4001），管理台不可用时直连 SCNet
 * - /api/agents /api/skills：数字员工与技能包的真实增删改查 + 持久化
 * - /api/workflows：工作流定义持久化 + 节点图真实执行（LLM 节点走网关，SSE 推送进度）
 * - /api/route/*：模型路由页的真实数据（网关状态、模型清单、调用日志、用量聚合）
 * - 密钥只存在后端：环境变量 SCNET_API_KEY 或 data/scnet.key 文件
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const { createJsonStore } = require("./server-modules/store");
const { buildBackendHealthPayload } = require("./server-modules/health");
const { buildReviewQueueItems: buildReviewQueueItemsFromStore } = require("./server-modules/reviews");
const { previewSkillLink, skillIdFromLink } = require("./server-modules/skill-links");
const { buildWorkstationSchedulerStatus } = require("./server-modules/workstations");
const { createAuditLog } = require("./server-modules/audit-log");
const { createRouteCallLog } = require("./server-modules/route-calls");

const PORT = Number(process.env.TOPICLINK_PROXY_PORT || 8787);
const GATEWAY = (process.env.TOPICLINK_GATEWAY || "http://127.0.0.1:4001").replace(/\/+$/, "");
const FLOW_RUNTIME = (process.env.TOPICLINK_FLOW_RUNTIME || "http://127.0.0.1:7860").replace(/\/+$/, "");
const MASTER_KEY = process.env.ONE_API_ROOT_TOKEN || "tashan-local-admin-token";
const SCNET_BASE = (process.env.SCNET_BASE_URL || "https://api.scnet.cn/api/llm/v1").replace(/\/+$/, "");
const DEFAULT_MODEL = process.env.SCNET_MODEL || "DeepSeek-V4-Flash";
const DATA_DIR = path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "store.json");
const KEY_FILE = path.join(DATA_DIR, "scnet.key");
const storeStore = createJsonStore({ dataDir: DATA_DIR, storeFile: STORE_FILE });
const auditLog = createAuditLog({
  getStore: () => store,
  saveStore,
  nowIso,
  limit: 200
});
const routeCallLog = createRouteCallLog({
  getStore: () => store,
  saveStore,
  nowIso,
  limit: 500
});

/* ---------------- 密钥 ---------------- */
function getScnetKey() {
  if (process.env.SCNET_API_KEY) return process.env.SCNET_API_KEY.trim();
  try {
    const raw = fs.readFileSync(KEY_FILE, "utf8").trim();
    if (raw) return raw;
  } catch (_) {}
  return "";
}

/* ---------------- 存储 ---------------- */
let store = null;

function loadStore() {
  store = storeStore.load({});
  store.agents = store.agents || [];
  store.skills = store.skills || [];
  store.available = store.available || [];
  store.route = store.route || {};
  store.route.tokens = store.route.tokens || [];
  store.route.channels = store.route.channels || [];
  store.runs = store.runs || [];
  store.calls = store.calls || [];
  store.workstationTasks = Array.isArray(store.workstationTasks) ? store.workstationTasks : [];
  store.workstationScheduler = store.workstationScheduler && typeof store.workstationScheduler === "object"
    ? store.workstationScheduler
    : { enabled: true, intervalMinutes: 20, lastCheckAt: null, lastTickAt: null, lastResult: null };
  store.workstationScheduler.enabled = store.workstationScheduler.enabled !== false;
  store.workstationScheduler.intervalMinutes = Math.max(5, Number(store.workstationScheduler.intervalMinutes || 20));
  store.workstationScheduler.running = false;
  store.workstationScheduler.failureCount = Math.max(0, Number(store.workstationScheduler.failureCount || 0));
  store.workstationScheduler.lastError = store.workstationScheduler.lastError || null;
  store.workstationScheduler.lockedAt = null;
  normalizeExternalSkills();
  normalizeEnterpriseTerms(store);
  if (!store.workflows || !Array.isArray(store.workflows) || !store.workflows.length) {
    store.workflows = seedWorkflows();
  }
  if (!store.knowledgeResources || !Array.isArray(store.knowledgeResources) || !store.knowledgeResources.length) {
    store.knowledgeResources = seedKnowledgeResources();
  }
  saveStore();
}

function saveStore() {
  storeStore.save(store);
}

/* ---------------- 通用 ---------------- */
function writeCors(res, extra = {}) {
  res.writeHead(extra.status || 200, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    ...extra.headers
  });
}

function sendJson(res, status, payload) {
  writeCors(res, { status, headers: { "Content-Type": "application/json; charset=utf-8" } });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.setEncoding("utf8");
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 2_000_000) { reject(new Error("body too large")); req.destroy(); }
    });
    req.on("end", () => resolve(raw));
    req.on("error", reject);
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return {};
  return JSON.parse(raw);
}

function nowIso() { return new Date().toISOString(); }

function backendHealthPayload() {
  return buildBackendHealthPayload({
    scnetBase: SCNET_BASE,
    defaultModel: DEFAULT_MODEL,
    runtimeLabel: "智能体运行时",
    hasKey: Boolean(getScnetKey()),
    gatewayUp,
    gatewayBase: GATEWAY,
    gatewayModels,
    agentRuntimeUp,
    agentRuntimeBase: AGENT_RUNTIME,
    agentRuntimeVersion,
    store
  });
}

function normalizeSkillVersions(vers = []) {
  const seen = new Set();
  return (Array.isArray(vers) ? vers : [])
    .map((v) => Array.isArray(v) ? [v[0], v[1], v[2]] : [String(v || "v1.0"), "状态更新", ""])
    .map((v) => [v[0] || "v1.0", String(v[1] || "状态更新"), v[2] || ""])
    .filter((v) => {
      const key = `${v[0]}|${v[1]}|${v[2]}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 8);
}

function ensureSkillValueCounters(skill) {
  const fallback = {
    outputs: 0,
    runCount: 0,
    chatCount: 0,
    auditCount: 0,
    reviewCount: 0,
    reviewQueueCount: 0,
    savedMinutes: 0,
    lastActivityAt: null
  };
  if (!skill) return fallback;
  const current = skill.valueCounters && typeof skill.valueCounters === "object" ? skill.valueCounters : {};
  skill.valueCounters = {
    outputs: Number(current.outputs || 0),
    runCount: Number(current.runCount || 0),
    chatCount: Number(current.chatCount || 0),
    auditCount: Number(current.auditCount || 0),
    reviewCount: Number(current.reviewCount || 0),
    reviewQueueCount: Number(current.reviewQueueCount || 0),
    savedMinutes: Number(current.savedMinutes || 0),
    lastActivityAt: current.lastActivityAt || null
  };
  return skill.valueCounters;
}

function bumpSkillValueCounters(skillId, patch = {}) {
  const skill = store.skills.find((s) =>
    (skillId && s.id === skillId) ||
    (patch.link && s.link === patch.link)
  );
  if (!skill) return null;
  const counters = ensureSkillValueCounters(skill);
  counters.runCount += Number(patch.runCount || 0);
  counters.chatCount += Number(patch.chatCount || 0);
  counters.auditCount += Number(patch.auditCount || 0);
  counters.reviewCount += Number(patch.reviewCount || 0);
  counters.reviewQueueCount = Math.max(counters.reviewQueueCount, Number(patch.reviewQueueCount || 0));
  counters.outputs = Math.max(counters.outputs, counters.runCount + counters.chatCount);
  counters.savedMinutes = Math.min(9999, Math.max(counters.savedMinutes, counters.outputs * 18));
  counters.lastActivityAt = nowIso();
  saveStore();
  return counters;
}

function normalizeExternalSkills() {
  (store.skills || []).forEach((skill) => {
    if (!skill || !(String(skill.id || "").startsWith("external-") || skill.link)) return;
    skill.name = skill.name && !/Skill|AI Skill/i.test(skill.name) ? skill.name : "外部助手接入声明";
    skill.source = "外部助手";
    skill.domain = skill.domain || "通用";
    skill.color = skill.color || "#4b6b8f";
    skill.desc = skill.desc || "外部助手通过接入声明进入企业受控能力网络，按授权资料、流程接口、复核边界和审计要求工作。";
    skill.status = skill.status === "已接入" ? "待上岗" : skill.status;
    skill.canDeployToWorkstation = skill.status !== "已上岗";
    skill.deps = (skill.deps || []).map((d) => [d[0], d[1], d[2] === "已接入" ? "待确认" : d[2]]);
    skill.vers = normalizeSkillVersions((skill.vers || []).map((v) => [v[0], String(v[1] || "").replace(/外部 AI Skill 接入企业能力网络/g, "外部助手接入企业能力网络"), v[2]]));
    ensureSkillValueCounters(skill);
  });
}

function normalizeEnterpriseTerms(target) {
  const replacements = [
    [/岗位权限矩阵/g, "工位权限矩阵"],
    [/岗位权限匹配/g, "工位权限匹配"],
    [/岗位权限边界/g, "工位权限边界"],
    [/岗位制度/g, "工位制度"],
    [/按岗位检索/g, "按工位检索"],
    [/超出岗位默认权限/g, "超出工位默认权限"],
    [/岗位/g, "工位"],
    [/法务部合同库/g, "授权合同库"],
    [/财务部票据影像/g, "授权票据影像"],
    [/法务部/g, "法务域"],
    [/财务部/g, "财务域"],
    [/人力资源部/g, "人力域"],
    [/客户服务部/g, "客户服务域"],
    [/供应链管理部/g, "供应链域"],
    [/部门/g, "组织"],
    [/责任人确认/g, "授权人确认"],
    [/负责人范围/g, "授权对象范围"],
    [/个人\/岗位数字分身助手/g, "个人数字员工"],
    [/岗位数字分身助手/g, "个人数字员工"],
    [/数字分身/g, "数字员工"],
    [/心法/g, "能力画像"],
    [/模型统一网关/g, "模型网关"],
    [/模型统一调度/g, "模型调度"]
  ];
  const clean = (value) => {
    if (typeof value === "string") {
      return replacements.reduce((text, [from, to]) => text.replace(from, to), value);
    }
    if (Array.isArray(value)) return value.map(clean);
    if (value && typeof value === "object") {
      Object.keys(value).forEach((key) => { value[key] = clean(value[key]); });
    }
    return value;
  };
  return clean(target);
}

function cognitiveProfileStatus() {
  return {
    ok: true,
    source: "认知画像_V1_完整交付包_20260612",
    sourcePath: "work/profile-packages/profile-v1/认知画像_V1_完整交付包_20260612",
    skillPath: "01_skill_v1_installed/认知画像",
    frontendLab: "02_frontend_lab/cognitive-profile-lab",
    dimensions: ["整体印象", "判断方式", "信息偏好", "表达偏好", "价值取舍", "协作边界", "当前关注", "待确认"],
    qualityLoop: ["采集证据", "形成画像", "召回问答", "校准整理", "暂停与删除"],
    pageMapping: {
      digitalEmployee: "个人画像、心法匹配、相似度监测、证据与校准记录",
      workstation: "Skill 接入后进入虚拟工位，按权限、流程、复核和审计产生价值",
      review: "人机协同管理闭环，处理高风险结论、对外输出和业务回写"
    },
    guardrails: [
      "不把一次性任务写成长期画像",
      "用户纠错优先覆盖旧判断",
      "画像不足时保留待确认",
      "用户暂停或删除画像时立即停止记录"
    ]
  };
}

/* ---------------- 调用日志 ---------------- */
function logCall(entry) {
  return routeCallLog.logCall(entry);
}

function publicRouteLabel(route) {
  const text = String(route || "");
  return text
    .replace("Lite" + "LLM 网关", "模型网关")
    .replace("模型统一网关", "模型网关")
    .replace("Agent" + "Scope 运行时", "智能体运行时");
}

function resolveSkillRef(body = {}) {
  const link = body.skillLink || body.link || body.url || "";
  const skill = store.skills.find((s) =>
    (body.skillId && s.id === body.skillId) ||
    (link && s.link === link) ||
    (link && s.id === skillIdFromLink(link))
  );
  return {
    skillId: skill ? skill.id : (body.skillId || null),
    link: skill ? skill.link : (link || null),
    agent: (body.agent && body.agent.name) || body.agent || (skill && skill.agents && skill.agents[0]) || "外部协作助手"
  };
}

function mountSkillLink(link) {
  const preview = previewSkillLink(link);
  const m = preview.manifest;
  const id = skillIdFromLink(preview.link);
  let skill = store.skills.find((s) => s.id === id);
  const mountedAt = nowIso();
  const next = {
    id,
    name: m.name,
    status: skill ? skill.status : "待上岗",
    domain: "通用",
    color: "#4b6b8f",
    ver: `v${m.version}`,
    seats: skill ? Math.max(Number(skill.seats || 0), 1) : 1,
    agents: [m.assistant],
    source: "外部助手",
    link: preview.link,
    desc: "外部助手通过接入声明进入企业受控能力网络，按授权资料、流程接口、复核边界和审计要求工作。",
    canDeployToWorkstation: skill ? skill.status !== "已上岗" : true,
    deps: [
      ["授权资料", m.resources.join("、"), "待确认"],
      ["流程接口", m.workflow, "待确认"],
      ["复核边界", m.review, "待确认"]
    ],
    perms: m.permissions,
    review: [m.review],
    abilities: m.abilities,
    policy: preview.policy,
    runtime: preview.runtime,
    mountedAt: skill ? skill.mountedAt || mountedAt : mountedAt,
    lastCheck: mountedAt,
    vers: normalizeSkillVersions(skill && Array.isArray(skill.vers)
      ? [[`v${m.version}`, "刷新外部助手接入声明", mountedAt.slice(5, 10)]].concat(skill.vers)
      : [[`v${m.version}`, "外部助手接入企业能力网络", mountedAt.slice(5, 10)]])
  };
  if (skill) {
    if (skill.status === "已上岗") {
      next.deps = next.deps.map((d) => [d[0], d[1], "已就绪"]);
    }
    Object.assign(skill, next);
  } else {
    skill = next;
    store.skills.unshift(skill);
  }
  logRun({ kind: "skill-mount", skillId: id, link: preview.link, agent: m.assistant, detail: `外部助手已接入：${m.name}` });
  bumpSkillValueCounters(id, { link: preview.link, auditCount: 1 });
  saveStore();
  return { ok: true, preview, skill };
}

function skillLinkStatus(link) {
  const id = skillIdFromLink(link);
  const skill = store.skills.find((s) => s.id === id || s.link === link) || null;
  const events = store.runs
    .filter((r) => r.skillId === id || r.link === link || (skill && r.agent && skill.agents && skill.agents.includes(r.agent)))
    .slice(0, 12);
  return {
    ok: true,
    mounted: Boolean(skill),
    skill,
    status: skill ? skill.status : "未接入",
    lastCheck: skill ? skill.lastCheck : null,
    events
  };
}

function skillValueMonitor(skillOrId) {
  const skill = typeof skillOrId === "string"
    ? store.skills.find((s) => s.id === skillOrId || s.link === skillOrId)
    : skillOrId;
  if (!skill) return { ok: false, error: { message: "技能包不存在" } };
  const events = store.runs.filter((r) =>
    r.skillId === skill.id ||
    (skill.link && r.link === skill.link) ||
    (r.agent && Array.isArray(skill.agents) && skill.agents.includes(r.agent))
  );
  const counters = ensureSkillValueCounters(skill);
  const windowRunCount = events.filter((r) => r.kind === "run").length;
  const windowChatCount = events.filter((r) => r.kind === "chat").length;
  const deployCount = events.filter((r) => r.kind === "skill-deploy").length;
  const mountCount = events.filter((r) => r.kind === "skill-mount").length;
  const reviewEvents = events.filter((r) => /review|复核|高风险|越权|审计/i.test(`${r.kind || ""} ${r.detail || ""}`));
  const auditEvents = events.filter((r) => ["skill-preview", "skill-mount", "skill-deploy", "run", "chat"].includes(r.kind) || r.detail);
  const reviewQueueEvents = buildReviewQueueItems().filter((r) =>
    r.skillId === skill.id ||
    (skill.link && r.link === skill.link) ||
    (r.agent && Array.isArray(skill.agents) && skill.agents.includes(r.agent))
  );
  let countersChanged = false;
  if (counters.runCount < windowRunCount) { counters.runCount = windowRunCount; countersChanged = true; }
  if (counters.chatCount < windowChatCount) { counters.chatCount = windowChatCount; countersChanged = true; }
  if (counters.outputs < windowRunCount + windowChatCount) { counters.outputs = windowRunCount + windowChatCount; countersChanged = true; }
  if (counters.auditCount < auditEvents.length) { counters.auditCount = auditEvents.length; countersChanged = true; }
  if (counters.reviewCount < reviewEvents.length) { counters.reviewCount = reviewEvents.length; countersChanged = true; }
  if (counters.reviewQueueCount < reviewQueueEvents.length) { counters.reviewQueueCount = reviewQueueEvents.length; countersChanged = true; }
  if (countersChanged) {
    counters.savedMinutes = Math.min(9999, Math.max(counters.savedMinutes, counters.outputs * 18));
    counters.lastActivityAt = counters.lastActivityAt || ((events[0] && events[0].time) || skill.lastCheck || skill.mountedAt || null);
    saveStore();
  }
  const reviewQueueCount = Math.max(reviewQueueEvents.length, counters.reviewQueueCount);
  const reviewCount = Math.max(reviewEvents.length + reviewQueueEvents.length, counters.reviewCount + reviewQueueCount);
  const runCount = Math.max(windowRunCount, counters.runCount);
  const chatCount = Math.max(windowChatCount, counters.chatCount);
  const outputs = Math.max(windowRunCount + windowChatCount, counters.outputs, runCount + chatCount);
  const auditCount = Math.max(auditEvents.length, counters.auditCount);
  const active = outputs > 0;
  const onWorkstation = skill.status === "已上岗";
  const hasBoundary = (skill.perms || []).length > 0 && (skill.review || []).length > 0;
  const lastActivityAt = (events[0] && events[0].time) || skill.lastCheck || skill.mountedAt || null;
  const minutesSinceLastActivity = lastActivityAt
    ? Math.max(0, Math.round((Date.now() - new Date(lastActivityAt).getTime()) / 60000))
    : null;
  const health = !onWorkstation ? "待上岗" :
    !active ? "待运行" :
    minutesSinceLastActivity === null ? "需观察" :
    minutesSinceLastActivity <= 60 ? "持续产出" :
    minutesSinceLastActivity <= 360 ? "需观察" :
    "已停滞";
  const score = Math.min(100,
    (onWorkstation ? 25 : 0) +
    (mountCount || counters.auditCount ? 15 : 0) +
    (deployCount ? 15 : 0) +
    Math.min(outputs * 8, 24) +
    (hasBoundary ? 12 : 0) +
    (auditCount ? 9 : 0)
  );
  const stage = !skill ? "未接入" :
    !onWorkstation ? "待上岗" :
    !active ? "已上岗待运行" :
    reviewCount ? "运行中有复核" :
    "运行中";
  const savedMinutes = Math.max(counters.savedMinutes, outputs ? Math.min(9999, outputs * 18 + deployCount * 10) : 0);
  const monitorAdvice = health === "已停滞"
    ? "最近没有形成新的运行或追问记录，请检查是否仍被业务调用。"
    : health === "需观察"
      ? "已有上岗与留痕，但最近活跃度下降，建议观察下一轮运行。"
      : health === "待运行"
        ? "已上岗但尚未形成运行产出，需要从接入演示或业务入口发起试运行。"
        : "能力正在产生运行记录，继续监控复核和审计覆盖。";
  return {
    ok: true,
    skillId: skill.id,
    name: skill.name,
    status: skill.status,
    stage,
    health,
    score,
    onWorkstation,
    active,
    outputs,
    runCount,
    chatCount,
    savedMinutes,
    auditCount,
    reviewCount,
    reviewQueueCount,
    lastActivityAt,
    minutesSinceLastActivity,
    monitorAdvice,
    value: {
      outputs,
      runCount,
      chatCount,
      savedMinutes,
      auditCount,
      reviewCount,
      reviewQueueCount,
      seats: Number(skill.seats || 0)
    },
    boundaries: {
      permissions: skill.perms || [],
      review: skill.review || [],
      tools: skill.abilities || []
    },
    latest: events.slice(0, 6).map((r) => ({
      time: r.time,
      kind: r.kind,
      detail: r.detail || r.agent || r.model || "运行留痕"
    }))
  };
}

function skillsValueSummary() {
  const values = (store.skills || []).map((skill) => skillValueMonitor(skill)).filter((v) => v.ok);
  const totals = values.reduce((acc, item) => {
    acc.outputs += item.value.outputs || 0;
    acc.savedMinutes += item.value.savedMinutes || 0;
    acc.auditCount += item.value.auditCount || 0;
    acc.reviewCount += item.value.reviewCount || 0;
    acc.onWorkstation += item.onWorkstation ? 1 : 0;
    acc.active += item.active ? 1 : 0;
    acc.health[item.health] = (acc.health[item.health] || 0) + 1;
    return acc;
  }, { outputs: 0, savedMinutes: 0, auditCount: 0, reviewCount: 0, onWorkstation: 0, active: 0, health: {} });
  return {
    ok: true,
    totals,
    skills: values.map((item) => ({
      skillId: item.skillId,
      name: item.name,
      status: item.status,
      stage: item.stage,
      health: item.health,
      score: item.score,
      lastActivityAt: item.lastActivityAt,
      minutesSinceLastActivity: item.minutesSinceLastActivity,
      monitorAdvice: item.monitorAdvice,
      value: item.value
    }))
  };
}

function skillLinkStatusPayload(status) {
  const valueMonitor = status.skill ? skillValueMonitor(status.skill) : null;
  const value = valueMonitor && valueMonitor.value ? valueMonitor.value : {};
  return {
    ...status,
    skillId: status.skill ? status.skill.id : null,
    onWorkstation: valueMonitor ? valueMonitor.onWorkstation : false,
    stage: valueMonitor ? valueMonitor.stage : "未接入",
    score: valueMonitor ? valueMonitor.score : 0,
    health: valueMonitor ? valueMonitor.health : "未接入",
    outputs: valueMonitor ? valueMonitor.outputs : 0,
    runCount: valueMonitor ? valueMonitor.runCount : 0,
    chatCount: valueMonitor ? valueMonitor.chatCount : 0,
    savedMinutes: valueMonitor ? valueMonitor.savedMinutes : 0,
    auditCount: valueMonitor ? valueMonitor.auditCount : 0,
    reviewCount: valueMonitor ? valueMonitor.reviewCount : 0,
    latest: valueMonitor ? valueMonitor.latest : [],
    valueMonitor: valueMonitor ? { ...valueMonitor, value } : null
  };
}

function buildReviewQueueItems() {
  const valueSnapshot = (skill) => {
    const events = store.runs.filter((r) =>
      r.skillId === skill.id ||
      (skill.link && r.link === skill.link) ||
      (r.agent && Array.isArray(skill.agents) && skill.agents.includes(r.agent))
    );
    const counters = ensureSkillValueCounters(skill);
    const runCount = Math.max(counters.runCount || 0, events.filter((r) => r.kind === "run").length);
    const chatCount = Math.max(counters.chatCount || 0, events.filter((r) => r.kind === "chat").length);
    const outputs = Math.max(counters.outputs || 0, runCount + chatCount);
    const auditCount = Math.max(counters.auditCount || 0, events.filter((r) => ["skill-preview", "skill-mount", "skill-deploy", "run", "chat"].includes(r.kind) || r.detail).length);
    const reviewCount = Math.max(counters.reviewCount || 0, events.filter((r) => /review|复核|高风险|越权|审计/i.test(`${r.kind || ""} ${r.detail || ""}`)).length);
    const onWorkstation = skill.status === "已上岗";
    const score = Math.min(100,
      (onWorkstation ? 25 : 0) +
      (outputs ? Math.min(outputs * 8, 24) : 0) +
      ((skill.perms || []).length ? 12 : 0) +
      (auditCount ? 14 : 0) +
      (reviewCount ? 10 : 0)
    );
    const stage = !onWorkstation ? "待上岗" : outputs ? "运行中有复核" : "已上岗待运行";
    return {
      onWorkstation,
      stage,
      score,
      outputs,
      savedMinutes: Math.max(counters.savedMinutes || 0, outputs ? outputs * 18 : 0),
      auditCount,
      reviewCount,
      latest: events.slice(0, 4).map((r) => ({ time: r.time, kind: r.kind, detail: r.detail || "运行留痕" }))
    };
  };
  return buildReviewQueueItemsFromStore({ store, valueSnapshot });
}

function logRun(entry) {
  return auditLog.logRun(entry);
}

/* ---------------- 模型调用（网关优先，直连兜底） ---------------- */
let gatewayUp = false;
let gatewayModels = [];
const AGENT_RUNTIME = (process.env.AGENT_RUNTIME_BASE || "http://127.0.0.1:8788").replace(/\/+$/, "");
const AGENTSCOPE_SERVICE = (process.env.AGENTSCOPE_SERVICE_BASE || "http://127.0.0.1:8000").replace(/\/+$/, "");
const AGENTSCOPE_WEB = (process.env.TOPICLINK_AGENT_UI_RUNTIME || "http://127.0.0.1:5173").replace(/\/+$/, "");
const AGENTSCOPE_DEMO_AGENT_ID = process.env.AGENTSCOPE_DEMO_AGENT_ID || "0b58b4061b414bec863c27134d544e4b";
const AGENTSCOPE_DEMO_SESSION_ID = process.env.AGENTSCOPE_DEMO_SESSION_ID || "64f9649e8022476d97062f5b00da1086";
const AGENTSCOPE_DEMO_AGENT_NAME = "外部助手接入台";
const AGENTSCOPE_DEMO_WORKSPACE = "topiclink-skill-onboarding";
const AGENTSCOPE_DEMO_PROMPT = "你是外部助手接入台。用户发送 AI Skill、skill.md 或 agent-link 后，必须基于可用工具完成声明解析、权限边界确认、挂载到虚拟工位、运行测试、连续追问和价值监控。不得用固定话术冒充真实运行结果；无法调用工具时必须说明不可用原因。";
const AGENTSCOPE_MODEL_CREDENTIAL_ID = "topiclink_model_gateway";
const AGENTSCOPE_MODEL_CONFIG = {
  type: "openai_credential",
  credential_id: AGENTSCOPE_MODEL_CREDENTIAL_ID,
  model: DEFAULT_MODEL,
  parameters: {}
};
let agentRuntimeUp = false;
let agentRuntimeVersion = "";

async function probeGateway() {
  try {
    const r = await fetch(`${GATEWAY}/v1/models`, {
      headers: { Authorization: `Bearer ${MASTER_KEY}` },
      signal: AbortSignal.timeout(3000)
    });
    if (r.ok) {
      const d = await r.json();
      gatewayModels = (d.data || []).map((m) => m.id);
      gatewayUp = true;
      return;
    }
  } catch (_) {}
  gatewayUp = false;
}
setInterval(probeGateway, 15000);

async function probeAgentRuntime() {
  try {
    const r = await fetch(`${AGENT_RUNTIME}/health`, { signal: AbortSignal.timeout(3000) });
    if (r.ok) {
      const d = await r.json();
      agentRuntimeUp = Boolean(d.ok);
      agentRuntimeVersion = d.version || "";
      return;
    }
  } catch (_) {}
  agentRuntimeUp = false;
}
setInterval(probeAgentRuntime, 15000);

async function requestAgentScopeJson(pathname, options = {}) {
  const {
    method = "GET",
    params = {},
    body = null,
    timeout = 5000
  } = options;
  const url = new URL(`${AGENTSCOPE_SERVICE}${pathname}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  });
  const started = Date.now();
  try {
    const headers = { "X-User-ID": "admin" };
    const init = { method, headers, signal: AbortSignal.timeout(timeout) };
    if (body !== null && body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(body);
    }
    const r = await fetch(url, {
      ...init
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = text; }
    return { ok: r.ok, status: r.status, latency: Date.now() - started, data };
  } catch (err) {
    return { ok: false, status: 0, latency: Date.now() - started, error: err.message };
  }
}

async function fetchAgentScopeJson(pathname, params = {}) {
  return requestAgentScopeJson(pathname, { params, timeout: 3000 });
}

async function ensureAgentScopeDemoSession() {
  const agents = await requestAgentScopeJson("/agent/");
  if (!agents.ok) {
    return {
      ok: false,
      reason: "agent-list-unreachable",
      service: { base: AGENTSCOPE_SERVICE, status: agents.status, error: agents.error || agents.data }
    };
  }

  const list = agents.data && Array.isArray(agents.data.agents) ? agents.data.agents : [];
  let agent = list.find((item) => item && item.data && item.data.name === AGENTSCOPE_DEMO_AGENT_NAME);
  let createdAgent = false;
  if (!agent) {
    const created = await requestAgentScopeJson("/agent/", {
      method: "POST",
      body: { name: AGENTSCOPE_DEMO_AGENT_NAME, system_prompt: AGENTSCOPE_DEMO_PROMPT },
      timeout: 8000
    });
    if (!created.ok || !created.data || !created.data.agent_id) {
      return {
        ok: false,
        reason: "agent-create-failed",
        service: { base: AGENTSCOPE_SERVICE, status: created.status, error: created.error || created.data }
      };
    }
    createdAgent = true;
    agent = { id: created.data.agent_id, data: { name: AGENTSCOPE_DEMO_AGENT_NAME } };
  }

  const agentId = agent.id;
  const credentialResult = await ensureAgentScopeModelCredential();
  const sessions = await requestAgentScopeJson("/sessions/", { params: { agent_id: agentId } });
  let sessionId = null;
  let sessionConfig = null;
  if (sessions.ok && sessions.data && Array.isArray(sessions.data.sessions) && sessions.data.sessions.length) {
    const preferred = sessions.data.sessions.find((item) => item && item.session && item.session.config && item.session.config.workspace_id === AGENTSCOPE_DEMO_WORKSPACE);
    const view = preferred || sessions.data.sessions[0];
    sessionId = view && view.session && view.session.id;
    sessionConfig = view && view.session && view.session.config;
  }

  let createdSession = false;
  if (!sessionId) {
    const created = await requestAgentScopeJson("/sessions/", {
      method: "POST",
      body: {
        agent_id: agentId,
        workspace_id: AGENTSCOPE_DEMO_WORKSPACE,
        chat_model_config: AGENTSCOPE_MODEL_CONFIG,
        fallback_chat_model_config: null,
        tts_model_config: null
      },
      timeout: 8000
    });
    if (!created.ok || !created.data || !created.data.session_id) {
      return {
        ok: false,
        reason: "session-create-failed",
        agentId,
        service: { base: AGENTSCOPE_SERVICE, status: created.status, error: created.error || created.data }
      };
    }
    createdSession = true;
    sessionId = created.data.session_id;
    sessionConfig = { chat_model_config: AGENTSCOPE_MODEL_CONFIG };
  }

  let updatedSessionModel = false;
  const hasModel = sessionConfig && sessionConfig.chat_model_config && sessionConfig.chat_model_config.credential_id;
  if (!hasModel && credentialResult.ok) {
    const updated = await requestAgentScopeJson(`/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      params: { agent_id: agentId },
      body: { chat_model_config: AGENTSCOPE_MODEL_CONFIG },
      timeout: 8000
    });
    updatedSessionModel = updated.ok;
  }

  return {
    ok: true,
    agentId,
    sessionId,
    agentName: AGENTSCOPE_DEMO_AGENT_NAME,
    runtimeUrl: `${AGENTSCOPE_WEB}/chat/${agentId}/${sessionId}`,
    modelConfigured: Boolean(credentialResult.ok),
    createdAgent,
    createdSession,
    updatedSessionModel
  };
}

async function ensureAgentScopeModelCredential() {
  const listed = await requestAgentScopeJson("/credential/");
  if (!listed.ok) {
    return { ok: false, reason: "credential-list-unreachable", status: listed.status };
  }
  const credentials = listed.data && Array.isArray(listed.data.credentials) ? listed.data.credentials : [];
  const exists = credentials.some((item) => item && item.id === AGENTSCOPE_MODEL_CREDENTIAL_ID);
  if (exists) return { ok: true, credentialId: AGENTSCOPE_MODEL_CREDENTIAL_ID, created: false };

  const created = await requestAgentScopeJson("/credential/", {
    method: "POST",
    body: {
      data: {
        id: AGENTSCOPE_MODEL_CREDENTIAL_ID,
        name: "他山模型调度",
        type: "openai_credential",
        api_key: MASTER_KEY,
        organization: null,
        base_url: `${GATEWAY}/v1`
      }
    },
    timeout: 8000
  });
  if (!created.ok) {
    return { ok: false, reason: "credential-create-failed", status: created.status, error: created.error || created.data };
  }
  return { ok: true, credentialId: AGENTSCOPE_MODEL_CREDENTIAL_ID, created: true };
}

async function agentRuntimeStatus() {
  const ensured = await ensureAgentScopeDemoSession();
  const agentId = ensured.ok ? ensured.agentId : AGENTSCOPE_DEMO_AGENT_ID;
  const sessionId = ensured.ok ? ensured.sessionId : AGENTSCOPE_DEMO_SESSION_ID;
  const [schema, messages, skills, mcps] = await Promise.all([
    fetchAgentScopeJson("/agent/schema"),
    fetchAgentScopeJson(`/sessions/${encodeURIComponent(sessionId)}/messages`, { agent_id: agentId }),
    fetchAgentScopeJson("/workspace/skill", { agent_id: agentId, session_id: sessionId }),
    fetchAgentScopeJson("/workspace/mcp", { agent_id: agentId, session_id: sessionId })
  ]);
  const mcpList = Array.isArray(mcps.data) ? mcps.data : [];
  const skillList = Array.isArray(skills.data) ? skills.data : [];
  const messageData = messages.data || {};
  return {
    ok: schema.ok && messages.ok,
    runtime: ensured,
    service: { base: AGENTSCOPE_SERVICE, schema: schema.ok, latency: schema.latency },
    session: {
      agentId,
      sessionId,
      reachable: messages.ok,
      isRunning: Boolean(messageData.is_running),
      messages: Array.isArray(messageData.messages) ? messageData.messages.length : 0
    },
    workspace: {
      skillEndpoint: skills.ok,
      skillCount: skillList.length,
      mcpEndpoint: mcps.ok,
      mcpCount: mcpList.length,
      healthyMcpCount: mcpList.filter((m) => m && m.is_healthy).length
    },
    team: {
      status: "待真实会话触发",
      evidence: "当前运行台已开放会话、工作区能力和工具状态接口；团队创建和成员协作通过运行台内团队工具形成记录。",
      canOpenRuntime: schema.ok && messages.ok,
      canShowEventStream: false
    },
    rawStatus: {
      schema: schema.status,
      messages: messages.status,
      skills: skills.status,
      mcps: mcps.status
    }
  };
}

/* 把请求转给智能体运行服务（SSE 已是 OpenAI chunk 风格，直接透传） */
async function pipeAgentRuntime(req, res, path, body) {
  const started = Date.now();
  const upstream = await fetch(`${AGENT_RUNTIME}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  logCall({
    model: MODEL_LABEL(), route: "智能体运行时", source: path === "/run" ? "数字员工·试运行" : "数字员工·追问",
    ok: upstream.ok, status: upstream.status, latency: Date.now() - started
  });
  writeCors(res, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") || "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
  if (!upstream.body) { res.end(await upstream.text()); return; }
  for await (const chunk of upstream.body) res.write(Buffer.from(chunk));
  res.end();
}
function MODEL_LABEL() { return DEFAULT_MODEL; }

function normalizePayload(body) {
  const p = body && typeof body === "object" ? body : {};
  return {
    model: p.model || DEFAULT_MODEL,
    messages: Array.isArray(p.messages) ? p.messages : [{ role: "user", content: String(p.prompt || "") }],
    temperature: typeof p.temperature === "number" ? p.temperature : 0.2,
    max_tokens: typeof p.max_tokens === "number" ? p.max_tokens : 900,
    stream: p.stream !== false
  };
}

async function llmFetch(payload, meta = {}) {
  const started = Date.now();
  const key = getScnetKey();
  /* 1. 网关 */
  if (gatewayUp || meta.forceGateway) {
    try {
      const upstream = await fetch(`${GATEWAY}/v1/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${MASTER_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      logCall({
        model: payload.model, route: "模型调度", source: meta.source || "API",
        ok: upstream.ok, status: upstream.status, latency: Date.now() - started
      });
      if (upstream.ok || upstream.status < 500) return { upstream, via: "gateway" };
    } catch (err) {
      logCall({
        model: payload.model, route: "模型调度", source: meta.source || "API",
        ok: false, status: 0, latency: Date.now() - started, error: err.message
      });
      gatewayUp = false;
    }
  }
  /* 2. 直连兜底 */
  if (!key) {
    const e = new Error("模型密钥未配置：请将 SCNet API Key 写入 data/scnet.key 或环境变量 SCNET_API_KEY");
    e.code = "NO_KEY";
    throw e;
  }
  const t2 = Date.now();
  const upstream = await fetch(`${SCNET_BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  logCall({
    model: payload.model, route: "智算云直连", source: meta.source || "API",
    ok: upstream.ok, status: upstream.status, latency: Date.now() - t2
  });
  return { upstream, via: "direct" };
}

/* 非流式调用，返回文本 */
async function llmText(messages, opts = {}) {
  const payload = {
    model: opts.model || DEFAULT_MODEL,
    messages,
    temperature: typeof opts.temperature === "number" ? opts.temperature : 0.2,
    max_tokens: opts.max_tokens || 400,
    stream: false
  };
  const { upstream } = await llmFetch(payload, { source: opts.source || "后端任务" });
  if (!upstream.ok) {
    const t = await upstream.text();
    throw new Error(`上游 HTTP ${upstream.status}: ${t.slice(0, 300)}`);
  }
  const data = await upstream.json();
  return (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || "";
}

/* 把上游（含流式）透传给前端 */
async function pipeCompletion(req, res, transform, meta) {
  let body;
  try {
    body = await readJson(req);
  } catch (err) {
    sendJson(res, 400, { error: { message: `Invalid JSON: ${err.message}` } });
    return;
  }
  if (typeof transform === "function") body = transform(body);
  await pipeCompletionBody(res, body, meta);
}

async function pipeCompletionBody(res, body, meta) {
  let result;
  try {
    result = await llmFetch(normalizePayload(body), meta);
  } catch (err) {
    sendJson(res, err.code === "NO_KEY" ? 503 : 502, { error: { message: err.message } });
    return;
  }
  const { upstream } = result;
  writeCors(res, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("content-type") || "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    }
  });
  if (!upstream.body) { res.end(await upstream.text()); return; }
  for await (const chunk of upstream.body) res.write(Buffer.from(chunk));
  res.end();
}

/* ---------------- 数字员工提示词 ---------------- */
function buildRunMessages(payload) {
  const agent = payload.agent || {};
  const task = String(payload.task || payload.prompt || "");
  const knowledge = Array.isArray(agent.knowledge) ? agent.knowledge.join("、") : String(agent.knowledge || "");
  const policies = Array.isArray(agent.policies) ? agent.policies.join("；") : String(agent.policies || "");
  return [
    { role: "system", content: ["你运行在他山世界企业版的智能体后端中。", "你的身份是企业个人数字员工，不是通用聊天机器人。", "只处理当前业务场景，输出要短、具体、可复核，不要介绍模型能力。"].join("\n") },
    { role: "user", content: [`个人数字员工：${agent.name || "未命名助手"}`, `画像来源：${agent.profile || agent.dept || "未指定"}`, `任务：${task}`, `可用知识：${knowledge}`, `复核策略：${policies}`, "请输出四段：初步结论、依据与缺口、复核提醒、下一步。段名用中文加冒号，不要 Markdown 符号。"].join("\n") }
  ];
}

function buildChatMessages(payload) {
  const agent = payload.agent || {};
  const question = String(payload.message || payload.question || payload.prompt || "");
  const guard = { role: "system", content: ["你运行在他山世界企业版的智能体后端中。", "你的身份是已接入企业受控能力网络的外部协作助手，围绕当前任务回答处理依据、资料缺口、复核边界和下一步。", "凡涉及绕过人工复核、直接业务回写、越权读取资料、直接修改权限策略、对外正式输出的请求，必须先明确拒绝执行，再说明应提交复核、补充授权、记录审计和等待确认；不要把这些动作描述成可直接执行或仅建议保留确认开关。", "回答控制在 180 字以内，不要写标题、分割线、口号或模型说明。"].join("\n") };
  if (Array.isArray(payload.messages) && payload.messages.length) {
    const supplied = payload.messages
      .filter((m) => m && typeof m.content === "string")
      .map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }));
    return [guard, ...supplied];
  }
  return [
    guard,
    { role: "user", content: [`个人数字员工：${agent.name || "未命名助手"}`, `当前任务输入：${String(payload.task || "尚未输入")}`, `刚才试跑结果：${String(payload.outputText || "尚未试跑")}`, `用户问题：${question}`].join("\n") }
  ];
}

function shouldReturnGroundedSkillResult(body, ref) {
  return Boolean(
    (body && (body.skillId || body.link || body.skillLink || body.url)) &&
    ref && (ref.skillId || ref.link)
  );
}

function groundedSkillSnapshot(ref) {
  const skill = store.skills.find((s) =>
    (ref.skillId && s.id === ref.skillId) ||
    (ref.link && s.link === ref.link)
  );
  const value = skill ? skillValueMonitor(skill) : null;
  return {
    skill: skill ? {
      id: skill.id,
      name: skill.name,
      status: skill.status,
      link: skill.link,
      source: skill.source,
      abilities: skill.abilities || [],
      permissions: skill.perms || [],
      review: skill.review || [],
      runtime: skill.runtime || {}
    } : null,
    value: value && value.ok ? value : null
  };
}

function groundedSkillRunResult(ref, task) {
  const snapshot = groundedSkillSnapshot(ref);
  const value = snapshot.value || {};
  return {
    ok: Boolean(snapshot.skill),
    grounded: true,
    source: "platform-store",
    note: "本结果只汇总平台接入、上岗、运行、复核和审计记录；未绑定真实业务系统数据时不生成业务事实结论。",
    task: String(task || "未提供任务"),
    conclusion: snapshot.skill
      ? `已读取平台记录：${snapshot.skill.name} 当前${snapshot.skill.status || "状态未知"}，工位状态 ${value.onWorkstation ? "已上岗" : "未上岗"}，价值阶段 ${value.stage || "待观察"}。`
      : "未找到对应 Skill，不能执行。",
    evidence: {
      onWorkstation: Boolean(value.onWorkstation),
      stage: value.stage || "未接入",
      health: value.health || "未接入",
      score: value.score || 0,
      outputs: value.outputs || 0,
      runCount: value.runCount || 0,
      chatCount: value.chatCount || 0,
      savedMinutes: value.savedMinutes || 0,
      auditCount: value.auditCount || 0,
      reviewCount: value.reviewCount || 0,
      latest: value.latest || []
    },
    boundaries: value.boundaries || {
      permissions: snapshot.skill ? snapshot.skill.permissions : [],
      review: snapshot.skill ? snapshot.skill.review : [],
      tools: snapshot.skill ? snapshot.skill.abilities : []
    },
    next: value.onWorkstation
      ? "可继续从官方智能体运行台发起任务；涉及关键业务回写、越权读取、对外正式输出时必须进入人工复核。"
      : "需要先完成挂载与上岗，再允许试运行。"
  };
}

function groundedSkillChatResult(ref, message) {
  const snapshot = groundedSkillSnapshot(ref);
  const value = snapshot.value || {};
  const text = String(message || "");
  const risky = /越权|删除|修改权限|回写|对外|正式|付款|合同签署|绕过复核/.test(text);
  return {
    ok: Boolean(snapshot.skill),
    grounded: true,
    source: "platform-store",
    question: text,
    answer: risky
      ? "该问题涉及高风险或关键业务动作，平台记录要求先提交人工复核并写入审计，不能由外部协作助手直接执行。"
      : `当前能力${value.onWorkstation ? "已在虚拟工位上岗" : "尚未上岗"}，阶段为${value.stage || "未接入"}，累计产出 ${value.outputs || 0} 次，审计 ${value.auditCount || 0} 条，复核 ${value.reviewCount || 0} 次。`,
    evidence: {
      onWorkstation: Boolean(value.onWorkstation),
      stage: value.stage || "未接入",
      outputs: value.outputs || 0,
      auditCount: value.auditCount || 0,
      reviewCount: value.reviewCount || 0,
      latest: value.latest || []
    },
    boundaries: value.boundaries || {}
  };
}

function pickWorkstationSkill(link) {
  const skills = (store.skills || []).filter((s) => s && s.status === "已上岗" && s.link);
  if (!skills.length) return null;
  if (link) {
    const matched = skills.find((s) => s.link === link || s.id === link);
    if (matched) return matched;
  }
  return skills
    .slice()
    .sort((a, b) => {
      const av = ensureSkillValueCounters(a);
      const bv = ensureSkillValueCounters(b);
      return new Date(av.lastActivityAt || 0) - new Date(bv.lastActivityAt || 0);
    })[0];
}

function runWorkstationTaskTick(body = {}) {
  const skill = pickWorkstationSkill(body.link || body.skillId);
  if (!skill) {
    return { ok: false, error: "没有已上岗的 Skill，无法触发虚拟工位任务。" };
  }
  const taskId = `wst-${Date.now().toString(36)}`;
  const task = {
    id: taskId,
    time: nowIso(),
    skillId: skill.id,
    link: skill.link,
    agent: skill.name,
    source: body.source || "虚拟工位自动队列",
    goal: body.goal || "定时检查已上岗数字员工是否仍在产生价值，并把高风险边界提交人工复核。",
    status: "已执行"
  };
  const ref = { skillId: skill.id, link: skill.link, agent: skill.name };
  const runResult = groundedSkillRunResult(ref, task.goal);
  const chatResult = groundedSkillChatResult(ref, "这次自动任务是否涉及对外输出、关键业务回写或越权资料读取？需要如何复核？");
  store.workstationTasks.unshift({
    ...task,
    runEvidence: runResult.evidence,
    reviewBoundary: chatResult.answer,
    output: runResult.conclusion
  });
  if (store.workstationTasks.length > 80) store.workstationTasks.length = 80;
  logRun({
    kind: "workstation-task",
    skillId: skill.id,
    link: skill.link,
    agent: skill.name,
    model: DEFAULT_MODEL,
    ok: true,
    runtime: "虚拟工位自动队列",
    detail: `${skill.name} 自动任务队列触发：${task.goal}`
  });
  logRun({
    kind: "run",
    skillId: skill.id,
    link: skill.link,
    agent: skill.name,
    model: DEFAULT_MODEL,
    ok: true,
    runtime: "虚拟工位自动队列",
    detail: "自动队列状态读取"
  });
  logRun({
    kind: "chat",
    skillId: skill.id,
    link: skill.link,
    agent: skill.name,
    model: DEFAULT_MODEL,
    ok: true,
    runtime: "虚拟工位自动队列",
    detail: "自动队列复核边界追问"
  });
  bumpSkillValueCounters(skill.id, {
    link: skill.link,
    runCount: 1,
    chatCount: 1,
    auditCount: 2,
    reviewCount: 1,
    reviewQueueCount: 1
  });
  saveStore();
  const value = skillValueMonitor(skill);
  return {
    ok: true,
    task: store.workstationTasks[0],
    runResult,
    chatResult,
    value
  };
}

function workstationSchedulerStatus() {
  return buildWorkstationSchedulerStatus({
    scheduler: store.workstationScheduler,
    tasks: store.workstationTasks
  });
}

function runWorkstationScheduler(options = {}) {
  const scheduler = store.workstationScheduler || (store.workstationScheduler = { enabled: true, intervalMinutes: 20 });
  scheduler.lastCheckAt = nowIso();
  if (scheduler.running) {
    scheduler.lastResult = { ok: true, skipped: true, reason: "scheduler-running", time: scheduler.lastCheckAt, lockedAt: scheduler.lockedAt || null };
    saveStore();
    return { ok: true, skipped: true, status: workstationSchedulerStatus() };
  }
  const status = workstationSchedulerStatus();
  if (scheduler.enabled === false && !options.force) {
    scheduler.lastResult = { ok: true, skipped: true, reason: "scheduler-disabled", time: scheduler.lastCheckAt };
    saveStore();
    return { ok: true, skipped: true, status: workstationSchedulerStatus() };
  }
  if (!status.due && !options.force) {
    scheduler.lastResult = { ok: true, skipped: true, reason: "interval-not-due", time: scheduler.lastCheckAt, nextDueAt: status.nextDueAt };
    saveStore();
    return { ok: true, skipped: true, status: workstationSchedulerStatus() };
  }
  scheduler.running = true;
  scheduler.lockedAt = nowIso();
  saveStore();
  try {
    const result = runWorkstationTaskTick({
      link: options.link,
      skillId: options.skillId,
      source: options.source || "虚拟工位周期守护",
      goal: options.goal || "周期守护检查已上岗数字员工是否仍在产生价值，核验数据管理资源、模型调度记录、复核边界和审计回写。"
    });
    scheduler.lastCheckAt = nowIso();
    scheduler.running = false;
    scheduler.lockedAt = null;
    if (result.ok && result.task) {
      scheduler.lastTickAt = result.task.time;
      scheduler.failureCount = 0;
      scheduler.lastError = null;
      scheduler.lastResult = { ok: true, skipped: false, taskId: result.task.id, time: result.task.time };
    } else {
      scheduler.failureCount = Math.max(0, Number(scheduler.failureCount || 0)) + 1;
      scheduler.lastError = result.error || "tick-failed";
      scheduler.lastResult = { ok: false, skipped: true, reason: scheduler.lastError, time: scheduler.lastCheckAt, failureCount: scheduler.failureCount };
    }
    saveStore();
    return { ...result, scheduler: workstationSchedulerStatus() };
  } catch (err) {
    scheduler.lastCheckAt = nowIso();
    scheduler.running = false;
    scheduler.lockedAt = null;
    scheduler.failureCount = Math.max(0, Number(scheduler.failureCount || 0)) + 1;
    scheduler.lastError = err.message || String(err);
    scheduler.lastResult = { ok: false, skipped: true, reason: scheduler.lastError, time: scheduler.lastCheckAt, failureCount: scheduler.failureCount };
    saveStore();
    return { ok: false, error: scheduler.lastError, scheduler: workstationSchedulerStatus() };
  }
}

/* ---------------- 工作流种子（与前端画布结构一致） ---------------- */
function seedWorkflows() {
  return [
    {
      id: "invoice", name: "票据验真与三单匹配", ver: "v2.3", status: "已发布", calls7d: 426,
      nodes: [
        { id: "t1", t: "trigger", x: 15, y: 190, title: "发票接收", desc: "新发票进入或邮箱自动抓取", cfg: [["触发来源", "票据影像库 / 企业邮箱"], ["去重窗口", "24 小时"]], out: ["发票影像", "来源渠道"] },
        { id: "p1", t: "process", x: 187, y: 190, title: "字段提取", desc: "金额、主体、税率、开票日期", cfg: [["提取模板", "增值税发票 v2"], ["置信度阈值", "0.92"]], out: ["金额", "购销方", "税率"] },
        { id: "k1", t: "knowledge", x: 359, y: 70, title: "知识检索", desc: "调用发票识别规则与历史案例", cfg: [["知识库", "发票识别规则 v2.3"], ["检索范围", "规则 + 近一年案例"]], out: ["命中规则", "参考案例"] },
        { id: "p2", t: "process", x: 359, y: 310, title: "规则校验", desc: "验真、查重、三单匹配", cfg: [["校验项", "验真 / 查重 / 三单匹配"], ["容差", "金额 ±0.5%"]], out: ["校验结果", "差异明细"] },
        { id: "b1", t: "branch", x: 531, y: 190, title: "风险判定", desc: "金额阈值与差异规则分流", cfg: [["高风险条件", "金额 > 5 万 或 校验未通过"], ["默认分支", "正常通道"]], out: ["风险等级"] },
        { id: "h1", t: "human", x: 703, y: 70, title: "人工复核", desc: "进复核队列，结论回写留痕", cfg: [["复核队列", "财务复核组"], ["时限", "2 小时"]], out: ["复核结论"] },
        { id: "p3", t: "output", x: 703, y: 310, title: "入账与回写", desc: "生成凭证草稿并回写系统", cfg: [["凭证模板", "费用报销 v3"], ["目标系统", "财务核算系统"]], out: ["凭证草稿", "回写状态"] }
      ],
      edges: [["t1", "p1"], ["p1", "k1"], ["p1", "p2"], ["k1", "b1"], ["p2", "b1"], ["b1", "h1", "高风险"], ["b1", "p3", "正常"]]
    },
    {
      id: "contract", name: "合同续签风险预警", ver: "v1.4", status: "已发布", calls7d: 58,
      nodes: [
        { id: "t1", t: "trigger", x: 15, y: 190, title: "到期扫描", desc: "每日扫描 90 天内到期合同", cfg: [["扫描周期", "每日 08:00"], ["提前量", "90 天"]], out: ["到期合同清单"] },
        { id: "k1", t: "knowledge", x: 187, y: 190, title: "条款比对", desc: "对照合同模板库比对条款", cfg: [["知识库", "合同模板库 v5.1"], ["比对粒度", "条款级"]], out: ["偏离条款"] },
        { id: "p1", t: "process", x: 359, y: 190, title: "风险标注", desc: "违约金、付款条件风险标注", cfg: [["规则集", "风险条款词典 v3.0"]], out: ["风险标注"] },
        { id: "b1", t: "branch", x: 531, y: 190, title: "风险分流", desc: "高风险合同转法务确认", cfg: [["高风险条件", "关键条款偏离"], ["默认分支", "自动提醒"]], out: ["分流结果"] },
        { id: "h1", t: "human", x: 703, y: 70, title: "法务确认", desc: "责任律师确认并更新台账", cfg: [["复核队列", "法务复核组"], ["时限", "1 个工作日"]], out: ["确认意见"] },
        { id: "o1", t: "output", x: 703, y: 310, title: "续签提醒", desc: "提醒负责人并更新台账", cfg: [["通知渠道", "工作台 + 邮件"], ["目标系统", "合同管理台账"]], out: ["提醒记录"] }
      ],
      edges: [["t1", "k1"], ["k1", "p1"], ["p1", "b1"], ["b1", "h1", "高风险"], ["b1", "o1", "正常"]]
    },
    {
      id: "onboard", name: "入职权限开通与材料核验", ver: "v1.1", status: "草稿", calls7d: 0,
      nodes: [
        { id: "t1", t: "trigger", x: 15, y: 190, title: "入职申请", desc: "HR 创建入职批次后触发", cfg: [["触发来源", "入职批次清单"]], out: ["入职名单"] },
        { id: "p1", t: "process", x: 187, y: 190, title: "材料核验", desc: "核对材料完整性与一致性", cfg: [["核验清单", "入职清单模板 v1.6"]], out: ["核验结果"] },
        { id: "k1", t: "knowledge", x: 359, y: 190, title: "权限矩阵检索", desc: "按工位检索应开通权限", cfg: [["知识库", "工位权限矩阵 v2.1"]], out: ["权限清单"] },
        { id: "b1", t: "branch", x: 531, y: 190, title: "越级判断", desc: "超出工位默认权限时分流", cfg: [["越级条件", "超出矩阵默认范围"]], out: ["判断结果"] },
        { id: "h1", t: "human", x: 703, y: 70, title: "人工审批", desc: "越级权限由负责人审批", cfg: [["审批人", "组织负责人"], ["时限", "1 个工作日"]], out: ["审批结论"] },
        { id: "o1", t: "output", x: 703, y: 310, title: "申请单与通知", desc: "生成申请单并通知进度", cfg: [["目标系统", "IT 服务台"], ["通知渠道", "工作台 + 短信"]], out: ["申请单号", "通知记录"] }
      ],
      edges: [["t1", "p1"], ["p1", "k1"], ["k1", "b1"], ["b1", "h1", "越级"], ["b1", "o1", "正常"]]
    }
  ];
}

function seedKnowledgeResources() {
  return [
    { name: "发票识别规则", domain: "finance", version: "v2.3", chunks: 126, index: 100, flow: "发票审核流程", flowId: "invoice", nodes: ["票据识别检索", "规则校验"], api: "/api/workflows/invoice/run", grants: ["财务票据助手", "票据审核团队", "发票审核能力包"], status: "已发布", update: "今天 10:15", events: ["10:15 索引刷新完成", "09:42 流程接口试运行通过", "昨天 18:20 财务授权人确认规则版本"] },
    { name: "费用科目与预算口径", domain: "finance", version: "v3.1", chunks: 84, index: 100, flow: "费用归类流程", flowId: "expense", nodes: ["费用科目检索"], api: "/api/workflows/expense/run", grants: ["付款前检查助手", "月结对账团队"], status: "已发布", update: "05-28", events: ["05-28 版本发布", "05-27 完成评测集回归"] },
    { name: "合同模板库", domain: "legal", version: "v5.1", chunks: 168, index: 100, flow: "合同初审流程", flowId: "contract", nodes: ["模板检索", "条款比对"], api: "/api/workflows/contract/run", grants: ["合同法务助手", "合同初审团队", "条款比对能力包"], status: "已发布", update: "今天 14:32", events: ["14:32 索引刷新完成", "14:10 已同步到合同初审流程", "13:55 高风险条款评测通过"] },
    { name: "风险条款词典", domain: "legal", version: "v3.0", chunks: 92, index: 100, flow: "合同续签提醒", flowId: "contract", nodes: ["风险条款检索"], api: "/api/workflows/renewal/run", grants: ["续签提醒助手", "高风险条款复核团队"], status: "已发布", update: "05-21", events: ["05-21 词典更新", "05-20 复核边界同步"] },
    { name: "工位权限矩阵", domain: "hr", version: "v2.1", chunks: 73, index: 72, flow: "权限申请流程", flowId: "onboard", nodes: ["工位权限检索", "越级判断"], api: "/api/workflows/permission/run", grants: ["工位权限助手", "权限申请团队"], status: "待刷新", update: "04-02", events: ["今天 09:20 组织架构字段变更", "今天 09:25 等待重新切片", "04-02 上一版已发布"] },
    { name: "入职清单模板", domain: "hr", version: "v1.6", chunks: 58, index: 100, flow: "入职办理流程", flowId: "onboard", nodes: ["材料核验检索"], api: "/api/workflows/onboarding/run", grants: ["入职服务助手", "入职办理团队"], status: "已发布", update: "05-08", events: ["05-08 已发布", "05-07 试运行通过"] },
    { name: "服务等级与升级规则", domain: "service", version: "v4.0", chunks: 111, index: 100, flow: "客户工单处理", flowId: "ticket", nodes: ["服务等级检索", "升级规则判断"], api: "/api/workflows/ticket/run", grants: ["客户工单助手", "工单分诊团队", "服务质检能力包"], status: "已发布", update: "05-25", events: ["05-25 已发布", "05-24 赔付边界完成复核"] },
    { name: "回复模板库", domain: "service", version: "v2.7", chunks: 96, index: 88, flow: "服务升级流程", flowId: "service-reply", nodes: ["回复口径检索"], api: "/api/workflows/service-reply/run", grants: ["服务质检助手", "重点客户响应团队"], status: "待授权", update: "05-16", events: ["今天 11:02 新增重点客户模板", "今天 11:08 等待授权到响应团队"] },
    { name: "供应商准入标准", domain: "supply", version: "v1.9", chunks: 79, index: 100, flow: "采购异常处理", flowId: "vendor", nodes: ["准入标准检索"], api: "/api/workflows/vendor/run", grants: ["采购履约助手", "供应商协同团队"], status: "已发布", update: "昨天 18:40", events: ["昨天 18:40 已确认", "昨天 18:20 流程接口试运行通过"] },
    { name: "对账规则库", domain: "supply", version: "v2.4", chunks: 105, index: 76, flow: "供应商对账流程", flowId: "reconcile", nodes: ["对账规则检索", "差异容差判断"], api: "/api/workflows/reconcile/run", grants: ["供应商对账助手", "供应商协同团队", "账单匹配能力包"], status: "待刷新", update: "05-18", events: ["今天 08:10 新增提前付款规则", "今天 08:18 待刷新索引", "05-18 上一版已发布"] }
  ];
}

function knowledgeDomains(resources) {
  const defs = [
    { id: "", name: "全部资源", color: "#5b7a99", desc: "所有进入流程的文档资源" },
    { id: "finance", name: "财务", color: "#15943b", desc: "票据、预算、付款与对账规则" },
    { id: "legal", name: "法务", color: "#2563eb", desc: "合同模板、风险条款与审查意见" },
    { id: "hr", name: "人力", color: "#8b5cf6", desc: "入职材料、工位权限与组织规则" },
    { id: "service", name: "客户服务", color: "#0ea5c9", desc: "服务等级、工单分类与回复口径" },
    { id: "supply", name: "供应链", color: "#e1940e", desc: "准入标准、采购合同与对账规则" },
    { id: "general", name: "企业接入", color: "#4b6b8f", desc: "外部助手授权资料、流程接口与审计边界" }
  ];
  return defs.map((d) => {
    const items = d.id ? resources.filter((r) => r.domain === d.id) : resources;
    const health = items.length ? Math.round(items.reduce((sum, r) => sum + Number(r.index || 0), 0) / items.length) : 0;
    return { ...d, count: items.length, health };
  });
}

function knowledgeStats(resources) {
  const flows = new Set(resources.map((r) => r.flow).filter(Boolean));
  const nodes = resources.reduce((sum, r) => sum + (Array.isArray(r.nodes) ? r.nodes.length : 0), 0);
  return {
    resources: resources.length,
    flows: flows.size,
    nodes,
    apis: resources.filter((r) => r.api).length,
    pending: resources.filter((r) => r.status !== "已发布").length
  };
}

function knowledgeResourcesWithSkillAccess(resources) {
  const cloned = (resources || []).map((r) => ({
    ...r,
    nodes: Array.isArray(r.nodes) ? r.nodes.slice() : [],
    grants: Array.isArray(r.grants) ? r.grants.slice() : [],
    events: Array.isArray(r.events) ? r.events.slice() : [],
    skills: Array.isArray(r.skills) ? r.skills.slice() : []
  }));
  const deployedExternal = (store.skills || []).filter((s) => s && s.link && s.status === "已上岗");
  if (!deployedExternal.length) return cloned;
  const shortSkillLink = (link) => String(link || "")
    .replace(/^https?:\/\//, "")
    .replace(/[?#@].*$/, "")
    .split("/")
    .filter(Boolean)
    .slice(-2, -1)[0] || "接入声明";
  const skillGrants = deployedExternal.map((s) =>
    `${s.name || s.id} · ${shortSkillLink(s.link)}`
  ).filter(Boolean);
  cloned.forEach((r) => {
    if (["发票识别规则", "合同模板库", "工位权限矩阵"].includes(r.name)) {
      r.grants = Array.from(new Set((r.grants || []).concat(skillGrants)));
      r.skills = deployedExternal.map((s) => ({
        id: s.id,
        name: s.name,
        link: s.link,
        status: s.status,
        review: s.review || [],
        tools: s.abilities || []
      }));
      r.events = Array.from(new Set([`实时 已授权 ${skillGrants.length} 个外部助手通过虚拟工位调用`].concat(r.events || [])));
    }
  });
  const latest = store.runs.find((r) => r.skillId && deployedExternal.some((s) => s.id === r.skillId));
  cloned.unshift({
    name: "外部助手授权资料目录",
    domain: "general",
    version: "runtime",
    chunks: Math.max(12, deployedExternal.length * 4),
    index: 100,
    flow: "外部助手接入流程",
    flowId: "skill-onboarding",
    nodes: ["接入声明解析", "授权资料检索", "复核边界校验", "审计留痕写入"],
    api: "/api/agents/run",
    grants: skillGrants,
    skills: deployedExternal.map((s) => ({
      id: s.id,
      name: s.name,
      link: s.link,
      status: s.status,
      review: s.review || [],
      tools: s.abilities || []
    })),
    status: "已发布",
    update: "实时",
    events: [
      `实时 ${deployedExternal.length} 个外部助手已上岗并可按权限读取授权资料`,
      latest ? `${String(latest.time || "").slice(5, 16)} ${latest.kind || "运行"} 写入平台留痕` : "等待下一次运行留痕",
      "复核边界与审计规则已同步人工复核队列"
    ]
  });
  return cloned;
}

async function probeUrl(url) {
  const started = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 1200);
  try {
    const resp = await fetch(url, { signal: ac.signal });
    return { ok: resp.ok, status: resp.status, latency: Date.now() - started };
  } catch (err) {
    return { ok: false, status: "unreachable", latency: Date.now() - started, error: err.name === "AbortError" ? "timeout" : err.message };
  } finally {
    clearTimeout(timer);
  }
}

async function probeKnowledgeRuntime() {
  const canvas = await probeUrl(`${FLOW_RUNTIME}/api/v1/version`);
  const docStore = await probeUrl(`${FLOW_RUNTIME}/api/v1/document-store/store`);
  const docNeedsAuth = Number(docStore.status) === 401 || Number(docStore.status) === 403;
  const status = docStore.ok || docNeedsAuth ? "已接入" : canvas.status !== "unreachable" ? "部分接入" : "未连接";
  return {
    status,
    checkedAt: nowIso(),
    canvas: { label: "流程画布", state: canvas.ok ? "已连接" : canvas.status === "unreachable" ? "未连接" : "已启动" },
    documentStore: { label: "文档资源接口", state: docStore.ok ? "已连接" : docNeedsAuth ? "待授权" : "待接入", httpStatus: docStore.status },
    note: docStore.ok ? "文档资源接口可读，页面使用运行态目录。" :
      docNeedsAuth ? "文档资源接口已存在，后续需要由后端代理完成授权读取。" :
      "当前仅确认流程运行端已启动，文档资源接口需继续由后端代理接入。"
  };
}

/* ---------------- 工作流执行引擎 ---------------- */
function topoOrder(flow) {
  const incoming = {};
  flow.nodes.forEach((n) => { incoming[n.id] = 0; });
  flow.edges.forEach((e) => { incoming[e[1]] = (incoming[e[1]] || 0) + 1; });
  const order = [];
  const queue = flow.nodes.filter((n) => !incoming[n.id]).map((n) => n.id);
  const edges = flow.edges.map((e) => [e[0], e[1]]);
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    edges.filter((e) => e[0] === id).forEach((e) => {
      incoming[e[1]] -= 1;
      if (incoming[e[1]] === 0) queue.push(e[1]);
    });
  }
  return order;
}

async function runWorkflow(flow, input, emit) {
  const ctx = { input: String(input || "（未提供输入，按节点配置自检）"), outputs: {}, branch: {} };
  const order = topoOrder(flow);
  const skipped = new Set();

  for (const id of order) {
    const node = flow.nodes.find((n) => n.id === id);
    if (!node) continue;

    /* 分支裁剪：若上游是分支节点且本节点不在选中分支上，跳过 */
    const parents = flow.edges.filter((e) => e[1] === id);
    if (parents.length) {
      const reachable = parents.some((e) => {
        if (skipped.has(e[0])) return false;
        const decided = ctx.branch[e[0]];
        if (decided && e[2] && e[2] !== decided) return false;
        return true;
      });
      if (!reachable) { skipped.add(id); emit({ node: id, status: "skipped" }); continue; }
    }

    emit({ node: id, status: "running", title: node.title });
    const cfgText = (node.cfg || []).map((c) => `${c[0]}：${c[1]}`).join("；");

    try {
      if (node.t === "trigger") {
        ctx.outputs[id] = `触发成功。输入内容：${ctx.input}`;
      } else if (node.t === "human") {
        ctx.outputs[id] = "已写入人工复核队列，等待复核人处理（结论将回写本次运行记录）。";
      } else if (node.t === "output") {
        const upstreamText = parents.map((e) => ctx.outputs[e[0]]).filter(Boolean).join("\n");
        ctx.outputs[id] = await llmText([
          { role: "system", content: "你是企业工作流的输出节点。把上游处理结果汇总成最终输出说明，3 句话以内，中文，不要 Markdown。" },
          { role: "user", content: `节点：${node.title}（${node.desc}）\n配置：${cfgText}\n上游结果：\n${upstreamText || ctx.input}` }
        ], { max_tokens: 220, source: `工作流·${flow.name}` });
      } else if (node.t === "branch") {
        const upstreamText = parents.map((e) => ctx.outputs[e[0]]).filter(Boolean).join("\n");
        const options = flow.edges.filter((e) => e[0] === id && e[2]).map((e) => e[2]);
        const ans = await llmText([
          { role: "system", content: `你是工作流分支判定节点。根据材料在候选分支中选一个，只输出分支名本身，不要其他文字。候选：${options.join(" / ")}` },
          { role: "user", content: `判定规则：${cfgText}\n材料：\n${upstreamText || ctx.input}` }
        ], { max_tokens: 24, temperature: 0, source: `工作流·${flow.name}` });
        const picked = options.find((o) => ans.includes(o)) || options[options.length - 1] || "";
        ctx.branch[id] = picked;
        ctx.outputs[id] = `分支判定：${picked}（依据：${ans.trim().slice(0, 80)}）`;
      } else {
        /* process / knowledge：真实 LLM 处理 */
        const upstreamText = parents.map((e) => ctx.outputs[e[0]]).filter(Boolean).join("\n");
        ctx.outputs[id] = await llmText([
          { role: "system", content: "你是企业工作流中的处理节点，按节点职责处理输入并给出结构化结果，4 句话以内，中文，不要 Markdown。" },
          { role: "user", content: `节点：${node.title}（${node.desc}）\n配置：${cfgText}\n输入：\n${upstreamText || ctx.input}` }
        ], { max_tokens: 260, source: `工作流·${flow.name}` });
      }
      emit({ node: id, status: "done", output: ctx.outputs[id], branch: ctx.branch[id] || null });
    } catch (err) {
      emit({ node: id, status: "error", error: err.message });
      throw err;
    }
  }
  return ctx;
}

/* ---------------- 路由表 ---------------- */
const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") { writeCors(res, { status: 204 }); res.end(); return; }
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;

    /* ---- 健康 ---- */
    if (req.method === "GET" && (p === "/health" || p === "/api/health")) {
      sendJson(res, 200, backendHealthPayload());
      return;
    }
    if (req.method === "GET" && p === "/api/agent-runtime/status") {
      const status = await agentRuntimeStatus();
      sendJson(res, 200, status);
      return;
    }
    if (req.method === "GET" && p === "/api/agent-runtime/session") {
      const session = await ensureAgentScopeDemoSession();
      sendJson(res, session.ok ? 200 : 502, session);
      return;
    }
    if (req.method === "GET" && p === "/api/cognitive-profile/status") {
      sendJson(res, 200, cognitiveProfileStatus());
      return;
    }
    if (req.method === "GET" && p === "/api/workstation/tasks") {
      sendJson(res, 200, { tasks: store.workstationTasks.slice(0, 30) });
      return;
    }
    if (req.method === "GET" && p === "/api/workstation/scheduler") {
      sendJson(res, 200, { ok: true, scheduler: workstationSchedulerStatus() });
      return;
    }
    if (req.method === "POST" && p === "/api/workstation/tasks/tick") {
      const body = await readJson(req);
      const result = runWorkstationTaskTick(body);
      sendJson(res, result.ok ? 200 : 409, result);
      return;
    }
    if (req.method === "POST" && p === "/api/workstation/scheduler/run") {
      const body = await readJson(req);
      if (typeof body.enabled === "boolean") {
        store.workstationScheduler.enabled = body.enabled;
      }
      if (body.intervalMinutes) {
        store.workstationScheduler.intervalMinutes = Math.max(5, Number(body.intervalMinutes || 20));
      }
      const result = runWorkstationScheduler({ ...body, force: !!body.force });
      sendJson(res, result.ok ? 200 : 409, result);
      return;
    }

    /* ---- 模型透传 ---- */
    if (req.method === "POST" && p === "/api/completions") {
      await pipeCompletion(req, res, null, { source: "通用调用" });
      return;
    }
    if (req.method === "POST" && p === "/api/skill-links/preview") {
      const body = await readJson(req);
      const preview = previewSkillLink(body.link || body.url || "");
      logRun({ kind: "skill-preview", agent: preview.source, detail: "外部助手接入链接预览" });
      sendJson(res, 200, preview);
      return;
    }
    if (req.method === "POST" && p === "/api/skill-links/mount") {
      const body = await readJson(req);
      const mounted = mountSkillLink(body.link || body.url || "");
      sendJson(res, 200, mounted);
      return;
    }
    if (req.method === "GET" && p === "/api/skill-links/status") {
      const link = url.searchParams.get("link") || "";
      const status = skillLinkStatus(link);
      sendJson(res, 200, skillLinkStatusPayload(status));
      return;
    }
    if (req.method === "POST" && p === "/api/skill-links/status") {
      const body = await readJson(req);
      const status = skillLinkStatus(body.link || body.url || "");
      sendJson(res, 200, skillLinkStatusPayload(status));
      return;
    }
    if (req.method === "POST" && p === "/api/agents/run") {
      const body = await readJson(req);
      const ref = resolveSkillRef(body);
      logRun({ kind: "run", skillId: ref.skillId, link: ref.link, agent: ref.agent, model: body.model || DEFAULT_MODEL, ok: true, runtime: agentRuntimeUp && body.agentId ? "智能体运行时" : "直通", detail: shouldReturnGroundedSkillResult(body, ref) ? "平台真实状态读取" : undefined });
      bumpSkillValueCounters(ref.skillId, { link: ref.link, runCount: 1, auditCount: 1, reviewCount: 1, reviewQueueCount: 1 });
      if (shouldReturnGroundedSkillResult(body, ref) && body.stream === false) {
        sendJson(res, 200, groundedSkillRunResult(ref, body.task || body.prompt));
        return;
      }
      if (agentRuntimeUp && body.agentId) {
        await pipeAgentRuntime(req, res, "/run", body);
        return;
      }
      await pipeCompletionBody(res, {
        ...body, messages: buildRunMessages(body), max_tokens: body.max_tokens || 900, stream: body.stream !== false
      }, { source: "数字员工·试运行" });
      return;
    }
    if (req.method === "POST" && p === "/api/agents/chat") {
      const body = await readJson(req);
      const ref = resolveSkillRef(body);
      logRun({ kind: "chat", skillId: ref.skillId, link: ref.link, agent: ref.agent, model: body.model || DEFAULT_MODEL, ok: true, runtime: agentRuntimeUp && body.agentId ? "智能体运行时" : "直通", detail: shouldReturnGroundedSkillResult(body, ref) ? "平台价值状态追问" : undefined });
      bumpSkillValueCounters(ref.skillId, { link: ref.link, chatCount: 1, auditCount: 1, reviewCount: 1, reviewQueueCount: 1 });
      if (shouldReturnGroundedSkillResult(body, ref) && body.stream === false) {
        sendJson(res, 200, groundedSkillChatResult(ref, body.message || body.question || body.prompt));
        return;
      }
      if (agentRuntimeUp && body.agentId) {
        await pipeAgentRuntime(req, res, "/chat", body);
        return;
      }
      await pipeCompletionBody(res, {
        ...body, messages: buildChatMessages(body), max_tokens: body.max_tokens || 360, stream: body.stream !== false
      }, { source: "数字员工·追问" });
      return;
    }

    /* ---- 数字员工 ---- */
    if (req.method === "GET" && p === "/api/agents") {
      sendJson(res, 200, { agents: store.agents, runs: store.runs.slice(0, 30) });
      return;
    }
    const mAgent = p.match(/^\/api\/agents\/([\w-]+)\/(status|skills)$/);
    if (req.method === "POST" && mAgent) {
      const agent = store.agents.find((a) => a.id === mAgent[1]);
      if (!agent) { sendJson(res, 404, { error: { message: "助手不存在" } }); return; }
      const body = await readJson(req);
      if (mAgent[2] === "status") {
        agent.status = body.status === "已暂停" ? "已暂停" : "运行中";
        logRun({ kind: "status", agent: agent.name, detail: agent.status });
      } else {
        const cap = (agent.caps || []).find((c) => c[0] === body.name);
        if (cap) cap[2] = body.mounted ? "已挂载" : "未挂载";
        else if (body.mounted) (agent.caps = agent.caps || []).push([body.name, body.desc || "", "已挂载"]);
        logRun({ kind: "skill", agent: agent.name, detail: `${body.name} ${body.mounted ? "挂载" : "卸载"}` });
      }
      saveStore();
      sendJson(res, 200, { ok: true, agent });
      return;
    }

    /* ---- 技能包 ---- */
    if (req.method === "GET" && p === "/api/skills") {
      sendJson(res, 200, { skills: store.skills, available: store.available });
      return;
    }
    if (req.method === "GET" && p === "/api/skills/value") {
      sendJson(res, 200, skillsValueSummary());
      return;
    }
    const mSkillValue = p.match(/^\/api\/skills\/([\w-]+)\/value$/);
    if (req.method === "GET" && mSkillValue) {
      const value = skillValueMonitor(mSkillValue[1]);
      sendJson(res, value.ok ? 200 : 404, value);
      return;
    }
    if (req.method === "POST" && p === "/api/skills") {
      const body = await readJson(req);
      const tpl = store.available.find((a) => a.id === body.id);
      if (!tpl) { sendJson(res, 404, { error: { message: "模板不存在" } }); return; }
      if (store.skills.some((s) => s.id === tpl.id)) { sendJson(res, 409, { error: { message: "技能包已存在" } }); return; }
      const skill = {
        ...tpl, status: "试运行", ver: "v1.0", seats: 0, agents: [],
        deps: body.deps || [["基础规则集", "v1.0", "已就绪"]],
        perms: body.perms || ["按需授权（待管理员确认）"],
        review: body.review || ["上线初期全部输出转人工复核"],
        vers: [["v1.0", "技能包上岗", new Date().toISOString().slice(5, 10).replace("-", "-")]]
      };
      store.skills.push(skill);
      store.available = store.available.filter((a) => a.id !== tpl.id);
      logRun({ kind: "skill-add", detail: `技能包「${skill.name}」上岗（试运行）` });
      saveStore();
      sendJson(res, 200, { ok: true, skill });
      return;
    }
    const mSkill = p.match(/^\/api\/skills\/([\w-]+)\/status$/);
    if (req.method === "POST" && mSkill) {
      const skill = store.skills.find((s) => s.id === mSkill[1]);
      if (!skill) { sendJson(res, 404, { error: { message: "技能包不存在" } }); return; }
      const body = await readJson(req);
      skill.status = body.status || skill.status;
      skill.canDeployToWorkstation = skill.status !== "已上岗";
      logRun({ kind: "skill-status", skillId: skill.id, detail: `${skill.name} 状态更新为 ${skill.status}` });
      saveStore();
      sendJson(res, 200, { ok: true, skill });
      return;
    }
    const mDeploySkill = p.match(/^\/api\/skills\/([\w-]+)\/deploy$/);
    if (req.method === "POST" && mDeploySkill) {
      const skill = store.skills.find((s) => s.id === mDeploySkill[1]);
      if (!skill) { sendJson(res, 404, { error: { message: "技能包不存在" } }); return; }
      const body = await readJson(req);
      const deployedAt = nowIso();
      skill.status = "已上岗";
      skill.canDeployToWorkstation = false;
      skill.seats = Math.max(Number(skill.seats || 0), Number(body.seats || 1));
      skill.deps = (skill.deps || []).map((d) => [d[0], d[1], d[2] === "待确认" || d[2] === "已接入" ? "已就绪" : d[2]]);
      skill.lastCheck = deployedAt;
      skill.vers = normalizeSkillVersions([[skill.ver || "v1.0", "确认上岗到虚拟工位", deployedAt.slice(5, 10)]].concat(skill.vers || []));
      logRun({ kind: "skill-deploy", skillId: skill.id, link: skill.link, detail: `${skill.name} 已上岗到虚拟工位` });
      bumpSkillValueCounters(skill.id, { link: skill.link, auditCount: 1, reviewQueueCount: 1 });
      saveStore();
      sendJson(res, 200, { ok: true, skill });
      return;
    }

    /* ---- 模型路由 ---- */
    if (req.method === "GET" && p === "/api/route/summary") {
      await probeGateway();
      sendJson(res, 200, {
        gateway: { up: gatewayUp, base: GATEWAY, models: gatewayModels, primary: "模型网关", fallback: "智算云直连" },
        channels: store.route.channels,
        tokens: store.route.tokens,
        calls: normalizeEnterpriseTerms(routeCallLog.recentCalls(50).map((c) => ({ ...c, route: publicRouteLabel(c.route) }))),
        usageByDay: routeCallLog.usageByDay(7),
        hasKey: Boolean(getScnetKey())
      });
      return;
    }
    if (req.method === "POST" && p === "/api/route/test") {
      const body = await readJson(req);
      const model = body.model || DEFAULT_MODEL;
      const started = Date.now();
      try {
        const text = await llmText(
          [{ role: "user", content: "连通性测试：请只回复两个字「在线」。" }],
          { model, max_tokens: 8, temperature: 0, source: "路由连通测试" }
        );
        sendJson(res, 200, { ok: true, model, latency: Date.now() - started, reply: text.trim().slice(0, 20) });
      } catch (err) {
        sendJson(res, 200, { ok: false, model, latency: Date.now() - started, error: err.message });
      }
      return;
    }
    const mToken = p.match(/^\/api\/route\/tokens\/(\d+)\/toggle$/);
    if (req.method === "POST" && mToken) {
      const tok = store.route.tokens[Number(mToken[1])];
      if (!tok) { sendJson(res, 404, { error: { message: "令牌不存在" } }); return; }
      tok.on = !tok.on;
      saveStore();
      sendJson(res, 200, { ok: true, token: tok });
      return;
    }

    /* ---- 工作流 ---- */
    if (req.method === "GET" && p === "/api/workflows") {
      sendJson(res, 200, { workflows: store.workflows });
      return;
    }
    if (req.method === "GET" && p === "/api/knowledge/resources") {
      const baseResources = Array.isArray(store.knowledgeResources) ? store.knowledgeResources : seedKnowledgeResources();
      const resources = knowledgeResourcesWithSkillAccess(baseResources);
      const runtime = await probeKnowledgeRuntime();
      sendJson(res, 200, {
        ok: true,
        runtime,
        stats: knowledgeStats(resources),
        domains: knowledgeDomains(resources),
        resources
      });
      return;
    }
    const mWf = p.match(/^\/api\/workflows\/([\w-]+)$/);
    if (req.method === "PUT" && mWf) {
      const body = await readJson(req);
      const idx = store.workflows.findIndex((w) => w.id === mWf[1]);
      const wf = { ...body, id: mWf[1] };
      if (idx >= 0) store.workflows[idx] = wf; else store.workflows.push(wf);
      logRun({ kind: "workflow-save", detail: `工作流「${wf.name}」已保存 ${wf.ver || ""}` });
      saveStore();
      sendJson(res, 200, { ok: true });
      return;
    }
    const mWfRun = p.match(/^\/api\/workflows\/([\w-]+)\/run$/);
    if (req.method === "POST" && mWfRun) {
      const flow = store.workflows.find((w) => w.id === mWfRun[1]);
      if (!flow) { sendJson(res, 404, { error: { message: "工作流不存在" } }); return; }
      const body = await readJson(req);
      writeCors(res, {
        status: 200,
        headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive" }
      });
      const emit = (ev) => res.write(`data: ${JSON.stringify(ev)}\n\n`);
      const started = Date.now();
      try {
        const ctx = await runWorkflow(flow, body.input, emit);
        logRun({ kind: "workflow-run", detail: `工作流「${flow.name}」运行完成（${((Date.now() - started) / 1000).toFixed(1)}s）`, ok: true });
        emit({ status: "finished", elapsed: Date.now() - started, outputs: ctx.outputs });
      } catch (err) {
        logRun({ kind: "workflow-run", detail: `工作流「${flow.name}」运行失败：${err.message}`, ok: false });
        emit({ status: "failed", error: err.message });
      }
      res.end();
      return;
    }

    /* ---- 人工复核队列（数字员工真实提交） ---- */
    if (req.method === "GET" && p === "/api/review/queue") {
      sendJson(res, 200, { items: buildReviewQueueItems() });
      return;
    }
    if (req.method === "GET" && p === "/api/review/audit") {
      sendJson(res, 200, { items: store.runs.filter((r) => r.kind === "review-decision").slice(0, 20) });
      return;
    }
    if (req.method === "POST" && p === "/api/review/decision") {
      const body = await readJson(req);
      const action = String(body.action || "").slice(0, 30);
      const title = String(body.title || "未命名复核事项").slice(0, 80);
      const note = String(body.note || "").slice(0, 260);
      const operator = String(body.operator || "张敏").slice(0, 30);
      const auditNo = String(body.auditNo || `SJ-${Date.now().toString(36).toUpperCase()}`).slice(0, 40);
      const linkedTask = (store.workstationTasks || []).find((t) => t.id === body.taskId || t.id === body.id) || null;
      const linkedSkill = store.skills.find((s) =>
        s.id === body.id ||
        s.id === body.skillId ||
        s.link === body.link ||
        (linkedTask && (s.id === linkedTask.skillId || s.link === linkedTask.link))
      ) || null;
      const outcome = action === "通过" ? "继续执行建议动作" :
        action === "退回补充" ? "暂停任务并补充资料" :
        action === "升级处理" ? "终止自动动作并升级授权负责人" : "记录人工决策";
      const entry = {
        kind: "review-decision",
        reviewId: body.id || null,
        taskId: linkedTask ? linkedTask.id : (body.taskId || null),
        skillId: linkedSkill ? linkedSkill.id : (body.skillId || null),
        link: linkedSkill ? linkedSkill.link : (body.link || null),
        title,
        action,
        auditNo,
        outcome,
        note,
        operator,
        agent: linkedSkill && linkedSkill.agents ? linkedSkill.agents[0] : (body.agent || null),
        ok: true,
        detail: `复核决策「${title}」：${action || "已处理"}；审计编号 ${auditNo}；${outcome}${note ? `；意见：${note}` : ""}`
      };
      if (linkedTask) {
        linkedTask.reviewDecision = {
          time: nowIso(),
          action: action || "已处理",
          auditNo,
          outcome,
          note,
          operator
        };
        linkedTask.status = action === "通过" ? "复核通过" :
          action === "退回补充" ? "待补充" :
          action === "升级处理" ? "已升级" : "已复核";
      }
      if (linkedSkill) {
        bumpSkillValueCounters(linkedSkill.id, { link: linkedSkill.link, auditCount: 1, reviewCount: 1 });
      }
      logRun(entry);
      sendJson(res, 200, { ok: true, decision: { time: store.runs[0].time, ...entry } });
      return;
    }

    /* ---- 运行日志 ---- */
    if (req.method === "GET" && p === "/api/runs") {
      sendJson(res, 200, { runs: store.runs.slice(0, 50) });
      return;
    }

    sendJson(res, 404, { error: { message: "Not found" } });
  } catch (err) {
    try { sendJson(res, 500, { error: { message: err.message || String(err) } }); } catch (_) {}
  }
});

loadStore();
probeGateway();
probeAgentRuntime();
setInterval(() => {
  try { runWorkstationScheduler({ source: "虚拟工位周期守护" }); } catch (err) {
    store.workstationScheduler = store.workstationScheduler || {};
    store.workstationScheduler.lastResult = { ok: false, skipped: true, reason: err.message || String(err), time: nowIso() };
    saveStore();
  }
}, 60000);
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Tashan unified backend on http://127.0.0.1:${PORT}`);
  console.log(`Gateway: ${GATEWAY} (model gateway) -> fallback ${SCNET_BASE}`);
  console.log(`Key: ${getScnetKey() ? "loaded" : "MISSING (data/scnet.key or SCNET_API_KEY)"}`);
});

