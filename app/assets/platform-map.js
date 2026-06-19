(function () {
  "use strict";

  window.TL_PLATFORM_MAP = {
    modelGateway: {
      name: "模型调度",
      adminUrl: "",
      primary: "模型调度",
      fallback: "备用兼容层暂不作为主链路展示",
      capabilities: [
        { name: "模型目录与健康检测", status: "已接入", level: "green", detail: "当前页面已读取本地模型清单，并可对指定模型发起连通测试。", path: "模型目录 · 连通测试" },
        { name: "访问凭证与模型范围", status: "部分接入", level: "amber", detail: "已支持业务访问凭证启停、额度展示与模型范围展示；下一步对齐企业后端的新建、删除和只展示一次。", path: "访问凭证管理" },
        { name: "预算、限流与团队额度", status: "部分接入", level: "amber", detail: "已补企业团队额度视图；下一步由后端对接调度管理接口完成真实写入。", path: "团队预算 · 调用限速" },
        { name: "路由策略与故障回退", status: "已展示", level: "green", detail: "已补策略链路视图，覆盖主用模型、备用通道、重试、限流、缓存与复核边界。", path: "路由策略面板" },
        { name: "调用日志与成本归因", status: "部分接入", level: "amber", detail: "已有实时调用日志，下一步按访问凭证、组织、团队沉淀成本归因和留存策略。", path: "调用日志 · 成本归因" },
        { name: "安全策略与缓存", status: "部分接入", level: "amber", detail: "已补安全策略展示；真实启停需由后端代理写入调度服务。", path: "安全策略 · 响应缓存 · 标签预算" },
        { name: "深度配置", status: "已运行", level: "green", detail: "深度配置由企业后端承接，普通前端只展示业务侧策略结果。", path: "企业后端配置" }
      ],
      teamPolicies: [
        { team: "财务团队", owner: "财务域", budget: 50000, used: 20400, rpm: 180, models: "DeepSeek-V4-Flash / Qwen3.6-Max", guard: "大额付款需复核" },
        { team: "法务团队", owner: "法务域", budget: 32000, used: 8200, rpm: 90, models: "DeepSeek-V4-Pro / Kimi-K2.6", guard: "对外意见需确认" },
        { team: "人力团队", owner: "人力域", budget: 18000, used: 4300, rpm: 60, models: "Qwen3.6-Flash / GLM-5.1", guard: "越级权限禁止直出" },
        { team: "客户服务团队", owner: "客户服务域", budget: 42000, used: 15800, rpm: 220, models: "DeepSeek-V4-Flash / Qwen3.6-Plus", guard: "赔付退款转人工" },
        { team: "供应链团队", owner: "供应链域", budget: 26000, used: 9600, rpm: 100, models: "Qwen3.6-Max / DeepSeek-V4-Flash", guard: "付款建议需留痕" }
      ],
      safetyPolicies: [
        { name: "敏感数据遮蔽", scope: "合同、票据、员工档案", status: "待写入", detail: "前端已展示策略位，真实策略由后端统一写入调度服务。" },
        { name: "响应缓存", scope: "资源检索、合同模板检索", status: "待写入", detail: "适合低风险高频查询，涉及个人或付款数据默认不缓存。" },
        { name: "标签预算", scope: "组织、流程、凭证", status: "待写入", detail: "用于把调用成本归因到团队、流程和业务来源。" }
      ],
      routePolicies: [
        { scene: "合同与法务", primary: "DeepSeek-V4-Pro", fallback: "Kimi-K2.6", retry: "2 次", cache: "关闭", guard: "对外意见必须人工确认", owner: "法务域" },
        { scene: "财务票据", primary: "DeepSeek-V4-Flash", fallback: "Qwen3.6-Max", retry: "2 次", cache: "低风险模板缓存 30 分钟", guard: "大额付款与异常税率转复核", owner: "财务域" },
        { scene: "客户服务", primary: "Qwen3.6-Plus", fallback: "DeepSeek-V4-Flash", retry: "1 次", cache: "常见问答缓存 2 小时", guard: "赔付、退款、投诉升级转人工", owner: "客户服务域" },
        { scene: "人力入职", primary: "Qwen3.6-Flash", fallback: "GLM-5.1", retry: "1 次", cache: "工位制度缓存 2 小时", guard: "权限委托和薪酬信息禁止直出", owner: "人力域" },
        { scene: "供应链协同", primary: "Qwen3.6-Max", fallback: "DeepSeek-V4-Flash", retry: "2 次", cache: "供应商规则缓存 1 小时", guard: "付款建议与合同差异必须留痕", owner: "供应链域" }
      ]
    },
    workflowEngine: {
      name: "数据管理底座",
      engine: "流程引擎",
      displayName: "流程引擎",
      url: "/flow/",
      version: "1.10.0",
      status: "运行中，流程接口需要授权",
      capabilities: [
        { name: "拖拽编排", status: "由流程底座提供", level: "green", detail: "高级画布、节点组件、连线和调试由本地流程编排底座承担。" },
        { name: "流程运行接口", status: "待授权接入", level: "amber", detail: "本机接口已可访问，流程列表和运行接口需要企业后端完成授权代理调用。" },
        { name: "企业流程目录", status: "本页承载", level: "green", detail: "本页保留面向业务的流程选择、试运行、发布状态和复核边界，不自研替代底座画布。" },
        { name: "版本与测试", status: "待接入", level: "red", detail: "后续接入流程导入导出、测试用例、环境变量和发布审批。" }
      ],
      interfaces: [
        { name: "流程目录", local: "企业流程目录", engine: "流程底座目录", status: "目录已接入" },
        { name: "流程试运行", local: "/api/workflows/{id}/run", engine: "运行接口由后端代理", status: "试运行已接入" },
        { name: "版本发布", local: "发布审批", engine: "流程导入导出", status: "待接入" },
        { name: "变量与凭据", local: "后端注入", engine: "运行环境配置", status: "待接入" }
      ],
      runRecords: [
        { time: "14:32", flow: "发票审核流程", result: "完成", nodes: 7, review: "1 项进入人工复核", route: "企业后端试运行" },
        { time: "13:48", flow: "合同续签提醒", result: "完成", nodes: 6, review: "高风险条款转法务确认", route: "企业后端试运行" },
        { time: "10:15", flow: "入职办理流程", result: "草稿测试", nodes: 6, review: "越级权限需审批", route: "本页草稿试跑" }
      ]
    },
    agentRuntime: {
      name: "智能体运行时",
      primary: "智能体运行时",
      capabilities: [
        { name: "个人助手会话", status: "已接入", level: "green", detail: "已通过企业后端调用智能体运行接口，并能提交人工复核。" },
        { name: "多智能体团队", status: "目录已配置", level: "amber", detail: "前端已按团队、队长、成员、任务模式和边界沉淀目录；真实团队编排接口待接入。" },
        { name: "工具与权限上下文", status: "部分接入", level: "amber", detail: "已有复核提交工具和权限上下文，后续补业务工具注册、外部工具边界和审批回放。" },
        { name: "运行留痕与观测", status: "部分接入", level: "amber", detail: "已有节点级输出和复核记录，后续接入完整事件流、会话存储和运行观测台。" }
      ],
      agentTeams: [
        {
          name: "财务票据多智能体团队",
          status: "编排待接入",
          mode: "队长调度",
          leader: "财务票据助手",
          members: ["票据识别专员", "费用归类专员", "付款检查专员"],
          mission: "完成发票验真、费用归类、三单匹配和付款前风险提示。",
          skills: ["票据识别与验真", "费用归类", "三单匹配"],
          knowledge: ["发票识别规则", "费用科目表", "付款审批规则"],
          workflows: ["发票审核流程", "供应商对账流程"],
          review: ["金额超阈值", "凭证缺失", "付款条件异常"],
          tools: ["票据影像读取", "费用科目匹配", "复核任务提交"],
          permissions: ["财务票据只读", "供应商付款台账只读", "付款指令禁止"],
          audit: "节点结果、引用依据、复核结论全量留痕。"
        },
        {
          name: "合同初审多智能体团队",
          status: "编排待接入",
          mode: "分工会审",
          leader: "合同法务助手",
          members: ["条款比对专员", "风险识别专员", "续签提醒专员"],
          mission: "对合同模板偏离、续签到期和高风险条款形成可追溯初审意见。",
          skills: ["条款比对", "风险条款识别", "续签清单生成"],
          knowledge: ["合同模板资源", "风险条款词典", "历史审查意见"],
          workflows: ["合同续签提醒", "合同初审流程"],
          review: ["高风险条款", "对外正式意见", "模板变更"],
          tools: ["合同资源读取", "条款比对", "复核任务提交"],
          permissions: ["法务合同只读", "审批记录只读", "模板变更禁止"],
          audit: "保留条款命中、修改建议、确认人和确认时间。"
        },
        {
          name: "入职办理多智能体团队",
          status: "编排待接入",
          mode: "流程接力",
          leader: "入职服务助手",
          members: ["材料核验专员", "权限申请专员", "节点提醒专员"],
          mission: "围绕新员工入职批次完成材料检查、账号申请和流程提醒。",
          skills: ["材料核验", "工位权限匹配", "申请单生成"],
          knowledge: ["入职清单模板", "工位权限矩阵", "组织架构表"],
          workflows: ["入职办理流程", "权限申请流程"],
          review: ["越级权限", "材料异常", "档案变更"],
          tools: ["材料完整性核验", "权限申请生成", "复核任务提交"],
          permissions: ["入职批次读写", "工位权限矩阵只读", "直接开通权限禁止"],
          audit: "保留材料核验、权限建议、人工审批和回写状态。"
        },
        {
          name: "工单分诊多智能体团队",
          status: "编排待接入",
          mode: "并行研判",
          leader: "客户工单助手",
          members: ["问题分类专员", "优先级判定专员", "回复建议专员"],
          mission: "对客户工单做分类、排序、回复建议和升级提示。",
          skills: ["工单分类", "优先级判定", "回复建议"],
          knowledge: ["服务文档资源", "回复模板库", "产品问题库"],
          workflows: ["客户工单处理", "服务升级流程"],
          review: ["赔付退款", "工单升级", "负面舆情"],
          tools: ["工单读取与分类", "回复草稿生成", "复核任务提交"],
          permissions: ["本组工单读写", "客户等级只读", "赔付承诺禁止"],
          audit: "保留分类依据、建议回复、复核结果和客户触达状态。"
        },
        {
          name: "供应商对账多智能体团队",
          status: "编排待接入",
          mode: "队长调度",
          leader: "供应商对账助手",
          members: ["账单匹配专员", "差异定位专员", "付款建议专员"],
          mission: "完成采购单、入库单、发票对齐，输出差异原因和付款建议。",
          skills: ["账单匹配", "差异定位", "履约提醒"],
          knowledge: ["供应商准入标准", "对账规则库", "采购合同模板"],
          workflows: ["供应商对账流程", "采购异常处理"],
          review: ["新供应商", "提前付款", "差异超容差"],
          tools: ["采购单读取", "入库记录核验", "复核任务提交"],
          permissions: ["供应商台账读写", "采购订单只读", "银行账户访问禁止"],
          audit: "保留三单匹配、差异解释、复核结论和付款建议版本。"
        }
      ]
    },
    scenarioSkillMap: [
      {
        scenario: "财务",
        assistants: ["财务票据助手", "付款前检查助手"],
        teams: ["票据审核团队", "月结对账团队"],
        skillPacks: ["票据识别与验真", "费用归类", "三单匹配", "差异解释"],
        tools: ["票据影像库接口", "财务核算接口", "供应商台账接口"],
        knowledge: ["发票识别规则", "费用科目表", "付款审批规则"],
        workflows: ["发票审核流程", "供应商对账流程"],
        review: ["金额超阈值", "凭证缺失", "差异率超容差"]
      },
      {
        scenario: "法务",
        assistants: ["合同法务助手", "续签提醒助手"],
        teams: ["合同初审团队", "高风险条款复核团队"],
        skillPacks: ["条款比对", "风险条款识别", "续签清单生成", "审查意见起草"],
        tools: ["合同库接口", "审批记录接口", "客户主数据接口"],
        knowledge: ["合同模板库", "风险条款词典", "历史审查意见"],
        workflows: ["合同续签提醒", "合同初审流程"],
        review: ["高风险条款", "对外正式意见", "模板变更"]
      },
      {
        scenario: "人力",
        assistants: ["入职服务助手", "工位权限助手"],
        teams: ["入职办理团队", "权限申请团队"],
        skillPacks: ["材料核验", "工位权限匹配", "节点提醒", "申请单生成"],
        tools: ["员工档案接口", "IT 服务台接口", "消息通知接口"],
        knowledge: ["入职清单模板", "工位权限矩阵", "组织架构表"],
        workflows: ["入职办理流程", "权限申请流程"],
        review: ["越级权限", "材料异常", "档案变更"]
      },
      {
        scenario: "客户服务",
        assistants: ["客户工单助手", "服务质检助手"],
        teams: ["工单分诊团队", "重点客户响应团队"],
        skillPacks: ["工单分类", "优先级判定", "回复建议", "服务质检"],
        tools: ["工单系统接口", "客户等级接口", "消息通知接口"],
        knowledge: ["服务文档资源", "回复模板库", "产品问题库"],
        workflows: ["客户工单处理", "服务升级流程"],
        review: ["赔付退款", "工单升级", "负面舆情"]
      },
      {
        scenario: "供应链",
        assistants: ["供应商对账助手", "采购履约助手"],
        teams: ["供应商协同团队", "采购异常处理团队"],
        skillPacks: ["账单匹配", "差异定位", "准入检查", "履约提醒"],
        tools: ["采购订单接口", "入库记录接口", "供应商台账接口"],
        knowledge: ["供应商准入标准", "对账规则库", "采购合同模板"],
        workflows: ["供应商对账流程", "采购异常处理"],
        review: ["新供应商", "提前付款", "差异超容差"]
      }
    ]
  };
})();
