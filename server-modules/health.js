function buildBackendHealthPayload(context) {
  const store = context.store || {};
  const gatewayModels = Array.isArray(context.gatewayModels) ? context.gatewayModels : [];
  return {
    ok: true,
    baseUrl: context.scnetBase,
    model: context.defaultModel,
    runtime: context.runtimeLabel || "智能体运行时",
    api: "openai-completions",
    hasKey: Boolean(context.hasKey),
    gateway: {
      up: Boolean(context.gatewayUp),
      base: context.gatewayBase,
      models: gatewayModels.length
    },
    agentRuntime: {
      up: Boolean(context.agentRuntimeUp),
      base: context.agentRuntimeBase,
      version: context.agentRuntimeVersion || null
    },
    agents: Array.isArray(store.agents) ? store.agents.length : 0,
    skills: Array.isArray(store.skills) ? store.skills.length : 0,
    workflows: Array.isArray(store.workflows) ? store.workflows.length : 0
  };
}

module.exports = { buildBackendHealthPayload };
