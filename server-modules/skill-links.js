const crypto = require("crypto");

function skillIdFromLink(link) {
  const digest = crypto.createHash("sha1").update(String(link || "generic")).digest("hex").slice(0, 16);
  return "external-" + digest;
}

function previewSkillLink(link) {
  const raw = String(link || "").trim();
  const source = "外部协作助手";
  const id = skillIdFromLink(raw);
  const version = (raw.match(/@([\w.-]+)$/) || [null, "1.0"])[1];
  const name = "外部助手接入声明";
  const abilities = ["读取授权资料", "调用可用工具", "执行流程接口", "提交可信复核", "写入审计记录"];
  const resources = ["企业授权资料", "工位权限边界", "业务流程目录"];
  const review = "越权动作、高风险结论、对外正式输出、关键业务回写";
  const permissions = ["仅访问授权资料", "仅调用已开放工具", "高风险动作先复核", "所有结果写入审计"];

  return {
    ok: true,
    id,
    name,
    version,
    link: raw,
    source,
    status: "可预览",
    abilities,
    resources,
    review,
    permissions,
    manifest: {
      name,
      version,
      assistant: source,
      network: "企业能力网络",
      abilities,
      resources,
      workflow: "按权限匹配可用流程接口",
      review,
      permissions
    },
    policy: {
      allow: ["读取授权资料", "生成草稿建议", "调用已发布流程", "提交复核"],
      confirm: ["对外正式输出", "关键业务回写", "越权申请"],
      deny: ["读取未授权资料", "绕过人工复核", "直接修改权限策略"]
    },
    runtime: {
      entry: "/api/agents/run",
      chat: "/api/agents/chat",
      audit: "已开启",
      secret: "后端注入"
    }
  };
}

module.exports = { previewSkillLink, skillIdFromLink };
