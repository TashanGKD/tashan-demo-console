/* TopicLink 企业版 · 共享页面外壳与工具函数 */
(function () {
  "use strict";

  var ICONS = {
    overview: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></svg>',
    route: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="6" cy="6" r="2.4"/><circle cx="18" cy="6" r="2.4"/><circle cx="12" cy="18" r="2.4"/><path d="M7.6 7.8 10.6 16M16.4 7.8 13.4 16M8.4 6h7.2"/></svg>',
    avatar: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.4"/><path d="M3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><path d="M16 4.5a3.4 3.4 0 0 1 0 7M17.5 14.6c2 .7 3 2.3 3 4.9"/></svg>',
    station: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="12" rx="1.6"/><path d="M8 20h8M12 16v4M7 9.5l2.5 2L7 13.5M12.5 13h4"/></svg>',
    knowledge: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20M8 7.5h7"/></svg>',
    workflow: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="6" height="6" rx="1.4"/><rect x="15" y="9" width="6" height="6" rx="1.4"/><rect x="3" y="15" width="6" height="6" rx="1.4"/><path d="M9 6h4a2 2 0 0 1 2 2v1M9 18h4a2 2 0 0 0 2-2v-1"/></svg>',
    review: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6l-7-3Z"/><path d="m9 11.5 2.2 2.2L15.5 9"/></svg>',
    settings: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M19 12a7 7 0 0 0-.14-1.4l2-1.55-2-3.46-2.35.95a7 7 0 0 0-2.42-1.4L13.7 2.6h-3.4l-.39 2.54a7 7 0 0 0-2.42 1.4l-2.35-.95-2 3.46 2 1.55a7.06 7.06 0 0 0 0 2.8l-2 1.55 2 3.46 2.35-.95a7 7 0 0 0 2.42 1.4l.39 2.54h3.4l.39-2.54a7 7 0 0 0 2.42-1.4l2.35.95 2-3.46-2-1.55A7 7 0 0 0 19 12Z"/></svg>'
  };

  var NAV = [
    { group: null, items: [
      { key: "overview", icon: "overview", label: "总览控制台", href: "index.html", title: "企业能力运营中心", sub: "业务运行全景与任务调度" }
    ]},
    { group: "能力管理", items: [
      { key: "route", icon: "route", label: "模型调度", href: "model-routing.html", title: "模型调度", sub: "模型接入与调度策略" },
      { key: "avatar", icon: "avatar", label: "数字员工", href: "digital-assistants.html", title: "数字员工", sub: "个人助手、专家员工、外部接入与权限委托" },
      { key: "station", icon: "station", label: "虚拟工位", href: "workstations.html", title: "虚拟工位", sub: "技能上岗与边界管理" }
    ]},
    { group: null, items: [
      { key: "workflow", icon: "workflow", label: "数据管理", href: "workflows.html", title: "数据管理", sub: "流程、知识资源与工作流挂载" }
    ]},
    { group: "协同管理", items: [
      { key: "review", icon: "review", label: "人工复核", href: "review.html", badge: 23, title: "人工复核", sub: "复核队列、证据链与决策处理" },
      { key: "settings", icon: "settings", label: "系统设置", href: "settings.html", title: "系统设置", sub: "组织、权限与安全配置" }
    ]}
  ];

  var DEFAULT_SKILL_AGENT = {
    id: "skill-agent",
    name: "通用接入",
    agent: "外部协作助手",
    team: "企业能力网络",
    packageName: "企业版接入声明",
    version: "1.0",
    link: "codex.local/skills/platform-admin-demo/skill.md",
    skill: "读取授权资料、调用可用工具、执行流程接口、提交可信复核、写入审计记录",
    knowledge: ["企业授权资料", "工位权限边界", "业务流程目录"],
    workflow: "按权限匹配可用流程接口",
    review: "越权动作、高风险结论、对外正式输出、关键业务回写",
    task: "演示一个外部协作助手通过接入声明进入企业版后，如何进入受控能力网络，读取授权资料、调用工具和流程，并在高风险动作前进入人工复核。"
  };
  var AGENT_DEMO_URL = "http://127.0.0.1:5173/";
  var AGENT_DEMO_PROMPTS = [
    {
      label: "接入声明",
      text: "请接入这个外部助手声明，并说明声明解析、权限边界、可调用工具、流程接口和复核边界：codex.local/skills/platform-admin-demo/skill.md"
    },
    {
      label: "财务票据",
      text: "以财务票据员工身份试运行：读取授权票据规则，检查一张供应商发票是否需要三单匹配、预算校验和人工复核，并说明会在首页、模型调度、虚拟工位、数据管理和人工复核留下哪些记录。"
    },
    {
      label: "法务合同",
      text: "以合同法务员工身份试运行：检查一份合同续签任务的高风险条款、复核边界和允许回写的动作，并说明接入后各管理页指标会如何变化。"
    },
    {
      label: "人力入职",
      text: "以人力入职员工身份试运行：根据入职清单和工位权限矩阵，判断新员工账号开通、越级权限和人工确认步骤，并说明员工本人在虚拟工位会看到什么。"
    },
    {
      label: "客户工单",
      text: "以客户服务员工身份试运行：对一条赔付类工单做分诊、回复建议和升级判断，列出哪些动作可以自动执行、哪些必须人工复核。"
    }
  ];
  var AGENT_DEMO_SELECTED_PROMPT = AGENT_DEMO_PROMPTS[0].text;

  function findPage(key) {
    for (var g = 0; g < NAV.length; g++) {
      for (var i = 0; i < NAV[g].items.length; i++) {
        if (NAV[g].items[i].key === key) return NAV[g].items[i];
      }
    }
    return NAV[0].items[0];
  }

  function renderShell() {
    var key = document.body.getAttribute("data-page") || "overview";
    var page = findPage(key);
    var allowAgentDemo = key === "overview";

    var navHtml = NAV.map(function (g) {
      var head = g.group ? '<div class="tl-nav-group">' + g.group + "</div>" : "";
      var items = g.items.map(function (it) {
        return '<a href="' + it.href + '"' + (it.key === key ? ' class="active"' : "") + ">" +
          ICONS[it.icon] + "<span>" + it.label + "</span>" +
          (it.badge ? '<span class="badge">' + it.badge + "</span>" : "") + "</a>";
      }).join("");
      return head + items;
    }).join("");

    var sidebar = document.createElement("aside");
    sidebar.className = "tl-sidebar";
    sidebar.id = "tlSidebar";
    sidebar.innerHTML =
      '<div class="tl-brand"><div class="tl-brand-plate"><img src="assets/tashan-logo-sidebar.svg" alt="他山"></div>' +
      '<div class="tl-brand-tag">企业版</div></div>' +
      '<nav class="tl-nav">' + navHtml + "</nav>" +
      '<div class="tl-side-foot">他山世界 · 企业工作台<br>v2.3.1</div>';

    var topbar = document.createElement("header");
    topbar.className = "tl-topbar";
    topbar.innerHTML =
      '<button class="tl-menu-btn" id="tlMenuBtn" aria-label="菜单">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>' +
      '<div class="tl-page-head"><div class="tl-page-title">' + page.title + '</div>' +
      '<div class="tl-page-sub">' + page.sub + "</div></div>" +
      '<div class="tl-topbar-right">' +
      '<div class="tl-search"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>' +
      '<input placeholder="搜索任务、知识或助手"></div>' +
      '<div class="tl-model-chip offline" id="tlModelChip"><span class="dot"></span><span id="tlModelName">模型服务检测中</span></div>' +
      '<div class="tl-bell"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M18 9a6 6 0 0 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"/><path d="M10.3 19a2 2 0 0 0 3.4 0"/></svg><span class="n">12</span></div>' +
      '<div class="tl-avatar">张</div></div>';

    var mask = document.createElement("div");
    mask.className = "mask";
    mask.id = "tlNavMask";

    var main = document.createElement("div");
    main.className = "tl-main";
    var content = document.querySelector(".tl-content");
    document.body.insertBefore(sidebar, document.body.firstChild);
    document.body.insertBefore(mask, sidebar.nextSibling);
    document.body.insertBefore(main, mask.nextSibling);
    main.appendChild(topbar);
    if (content) main.appendChild(content);

    document.getElementById("tlMenuBtn").addEventListener("click", function () {
      sidebar.classList.add("open");
      mask.classList.add("show");
    });
    mask.addEventListener("click", function () {
      sidebar.classList.remove("open");
      mask.classList.remove("show");
    });
    var copyBtn = document.getElementById("tlSkillCopyBtn");
    if (copyBtn) copyBtn.addEventListener("click", function () { copySkillLink(copyBtn); });

    if (allowAgentDemo && document.getElementById("tlAgentDemoBtn")) renderAgentDemo();
    checkModel();
  }

  function copySkillLink(btn) {
    var text = DEFAULT_SKILL_AGENT.link;
    var done = function () {
      if (!btn) return;
      var old = btn.textContent;
      btn.textContent = "已复制";
      btn.classList.add("copied");
      if (window.TL && TL.toast) TL.toast("接入 Skill 链接已复制");
      setTimeout(function () {
        btn.textContent = old || "接入 Skill";
        btn.classList.remove("copied");
      }, 1400);
    };
    fallbackCopy(text);
    done();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () {});
    }
  }

  function fallbackCopy(text) {
    var input = document.createElement("textarea");
    input.value = text;
    input.setAttribute("readonly", "readonly");
    input.style.position = "fixed";
    input.style.left = "-9999px";
    document.body.appendChild(input);
    input.select();
    try { document.execCommand("copy"); } catch (e) {}
    document.body.removeChild(input);
  }

  function renderAgentDemoPromptBar() {
    var buttons = AGENT_DEMO_PROMPTS.map(function (item, index) {
      return '<button class="agent-demo-prompt-chip" data-agent-demo-prompt="' + index + '" type="button">' + escapeHtml(item.label) + "</button>";
    }).join("");
    return '<div class="agent-demo-prompt-bar" aria-label="预设任务">' +
      '<span class="agent-demo-prompt-label">预设任务</span>' +
      buttons +
      '<button class="agent-demo-chain-btn" id="tlAgentDemoRunChain" type="button">运行链路</button>' +
      '<span class="agent-demo-prompt-note">点击预设任务会执行真实后端链路，并刷新右侧本人上岗视图</span>' +
    "</div>";
  }

  function renderAgentDemoImpactPanel() {
    return '<aside class="agent-demo-impact" id="tlAgentDemoImpact" aria-live="polite">' +
      '<div class="agent-demo-impact-head"><b>我的上岗视图</b><span id="tlAgentDemoImpactState">待接入</span></div>' +
      '<div class="agent-demo-impact-metrics" id="tlAgentDemoImpactMetrics">' +
        '<div><b>--</b><span>我的产出</span></div><div><b>--</b><span>待我确认</span></div><div><b>--</b><span>能力成长</span></div>' +
      '</div>' +
      '<div class="agent-demo-impact-change" id="tlAgentDemoImpactChange">' +
        '<div class="agent-demo-change-title">本次接入会改变什么</div>' +
        '<div class="agent-demo-change-grid"><span>身份待确认</span><span>工位待确认</span><span>任务待触发</span></div>' +
      '</div>' +
      '<div class="agent-demo-impact-list" id="tlAgentDemoImpactList">' +
        '<div class="agent-demo-impact-empty">这里展示员工本人看到的上岗反馈：身份、授权边界、可用工具、当前任务、复核提醒和价值结果。点击“运行链路”后才读取真实接口。</div>' +
      '</div>' +
    '</aside>';
  }

  function bindAgentDemoPrompts() {
    var chips = document.querySelectorAll("[data-agent-demo-prompt]");
    Array.prototype.forEach.call(chips, function (chip) {
      chip.addEventListener("click", function () {
        var item = AGENT_DEMO_PROMPTS[Number(chip.getAttribute("data-agent-demo-prompt"))];
        if (!item) return;
        AGENT_DEMO_SELECTED_PROMPT = item.text;
        fallbackCopy(item.text);
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(item.text).catch(function () {});
        }
        var log = document.getElementById("tlAgentDemoLog");
        if (log) {
          log.textContent = "已导入预设任务：" + item.label + "\n" + item.text + "\n\n正在执行真实后端链路；左侧运行台可继续对话，右侧会刷新员工本人看到的上岗反馈。";
        }
        if (typeof window.__tlRunAgentDemoChain === "function") {
          window.__tlRunAgentDemoChain();
        }
        var old = chip.textContent;
        chip.textContent = "执行中";
        chip.classList.add("copied");
        if (window.TL && TL.toast) TL.toast("预设任务已进入真实接入链路");
        setTimeout(function () {
          chip.textContent = old;
          chip.classList.remove("copied");
        }, 1800);
      });
    });
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderAgentDemo() {
    var btn = document.getElementById("tlAgentDemoBtn");
    if (!btn || document.getElementById("tlAgentDemoModal")) return;

    var modal = document.createElement("section");
    modal.className = "modal agent-demo-modal";
    modal.id = "tlAgentDemoModal";
    modal.setAttribute("aria-label", "智能体接入演示");
    modal.innerHTML =
      '<button class="agent-demo-close" id="tlAgentDemoClose" type="button" aria-label="关闭">×</button>' +
      '<div class="agent-demo-health" id="tlAgentDemoHealth"><span></span>正在连接真实智能体运行台...</div>' +
      renderAgentDemoPromptBar() +
      '<iframe class="agent-demo-runtime-frame" id="tlAgentDemoRuntimeFrame" src="about:blank" title="智能体运行台"></iframe>' +
      renderAgentDemoImpactPanel() +
      '<div class="agent-demo-fallback" id="tlAgentDemoFallback" aria-live="polite">' +
        '<div class="agent-demo-fallback-head"><b>API 接入助手</b><span>运行台不可用时使用真实后端接口完成接入测试</span></div>' +
        '<div class="agent-demo-row"><input id="tlAgentDemoLink" value="' + escapeHtml(DEFAULT_SKILL_AGENT.link) + '" placeholder="粘贴 AI Skill / skill.md / agent-link 链接"><button id="tlAgentPreview" type="button">解析</button><button id="tlAgentMount" type="button">挂载</button><button id="tlAgentRun" type="button">试运行</button><button id="tlAgentChat" type="button">追问</button></div>' +
        '<pre class="agent-demo-log" id="tlAgentDemoLog">等待操作。这里不会生成固定话术；每一步结果都来自 /api/skill-links 或 /api/agents。</pre>' +
      '</div>';
    document.body.appendChild(modal);

    btn.addEventListener("click", openAgentDemo);
    document.getElementById("tlAgentDemoClose").addEventListener("click", function () { modal.classList.remove("show"); });
    bindAgentDemoPrompts();
    bindAgentDemoFallback();
    if (/[?&]agentdemo=1\b/.test(window.location.search)) {
      modal.classList.add("show");
      checkAgentDemoRuntime();
    }
  }

  function openAgentDemo() {
    var modal = document.getElementById("tlAgentDemoModal");
    if (!modal) return;
    modal.classList.add("show");
    checkAgentDemoRuntime();
  }

  function checkAgentDemoRuntime() {
    var health = document.getElementById("tlAgentDemoHealth");
    var fallback = document.getElementById("tlAgentDemoFallback");
    var frame = document.getElementById("tlAgentDemoRuntimeFrame");
    if (!health) return;
    health.className = "agent-demo-health";
    health.innerHTML = "<span></span>正在准备真实智能体会话...";
    fetch(PROXY + "/api/agent-runtime/session").then(function (r) {
      return r.json().then(function (d) {
        if (!r.ok || !d.ok || !d.runtimeUrl) throw d;
        return d;
      });
    }).then(function (session) {
      health.classList.add("ok");
      health.innerHTML = "<span></span>真实运行台已连接；请选择演示提示词，复制后粘贴到输入框发送";
      if (fallback) fallback.classList.remove("show");
      if (frame) {
        frame.style.display = "block";
        AGENT_DEMO_URL = session.runtimeUrl;
        var runtimeUrl = AGENT_DEMO_URL + (AGENT_DEMO_URL.indexOf("?") >= 0 ? "&" : "?") + "tlReload=" + Date.now();
        frame.setAttribute("src", runtimeUrl);
      }
    }).catch(function () {
      health.classList.add("warn");
      health.innerHTML = "<span></span>运行台会话不可用，已切换为真实 API 接入助手";
      if (frame) frame.style.display = "none";
      if (fallback) fallback.classList.add("show");
    });
  }

  /* 模型服务状态（本地代理，Key 只在后端） */
  var PROXY = "http://127.0.0.1:8787";
  function bindAgentDemoFallback() {
    var log = document.getElementById("tlAgentDemoLog");
    var linkInput = document.getElementById("tlAgentDemoLink");
    function currentLink() {
      return (linkInput && linkInput.value ? linkInput.value : DEFAULT_SKILL_AGENT.link).trim();
    }
    function writeLog(title, data) {
      if (!log) return;
      var preview = data;
      if (data && typeof data === "object") {
        preview = {
          ok: data.ok,
          link: data.link,
          status: data.status,
          mounted: data.mounted,
          onWorkstation: data.onWorkstation,
          stage: data.stage,
          auditCount: data.auditCount,
          reviewCount: data.reviewCount,
          streamed: data.streamed,
          skill: data.skill && { id: data.skill.id, name: data.skill.name, status: data.skill.status },
          result: data.result || data.answer || data.message || data.output || (data.raw ? String(data.raw).slice(0, 240) : undefined)
        };
      }
      log.textContent = title + "\n" + JSON.stringify(preview, null, 2);
    }
    function api(method, path, body) {
      return fetch(PROXY + path, {
        method: method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined
      }).then(function (r) {
        return r.text().then(function (text) {
          var data;
          try { data = text ? JSON.parse(text) : {}; } catch (e) { data = { raw: text }; }
          if (data && data.raw && /^data:\s*/.test(data.raw)) {
            data = parseAgentStream(data.raw);
          }
          if (!r.ok) throw data;
          return data;
        });
      });
    }
    function parseAgentStream(raw) {
      var answer = "";
      var reasoning = "";
      var usage = null;
      String(raw || "").split(/\n\n+/).forEach(function (block) {
        var line = block.trim();
        if (!line || line === "data: [DONE]") return;
        if (line.indexOf("data: ") === 0) line = line.slice(6);
        try {
          var chunk = JSON.parse(line);
          if (chunk.usage) usage = chunk.usage;
          (Array.isArray(chunk.choices) ? chunk.choices : []).forEach(function (choice) {
            var delta = choice.delta || {};
            if (delta.content) answer += delta.content;
            if (delta.reasoning_content) reasoning += delta.reasoning_content;
          });
        } catch (_) {}
      });
      return { ok: true, streamed: true, answer: answer, reasoning: reasoning, usage: usage };
    }
    function safeApi(method, path, body) {
      return api(method, path, body).then(function (data) {
        return { ok: true, data: data };
      }).catch(function (err) {
        return { ok: false, error: err };
      });
    }
    function valueFromStatus(status) {
      var monitor = status && status.valueMonitor;
      if (monitor && monitor.value && monitor.latest) {
        monitor.value.latest = monitor.latest;
      }
      return (monitor && monitor.value) || status.value || {
        outputs: status.outputs || 0,
        savedMinutes: status.savedMinutes || 0,
        auditCount: status.auditCount || 0,
        reviewCount: status.reviewCount || 0
      };
    }
    function metricDelta(after, before, key) {
      var a = Number((after || {})[key] || 0);
      var b = Number((before || {})[key] || 0);
      return { value: a, delta: a - b };
    }
    function setImpactState(text, busy) {
      var el = document.getElementById("tlAgentDemoImpactState");
      if (el) {
        el.textContent = text;
        el.className = busy ? "busy" : "";
      }
    }
    function renderImpactMetrics(status, afterValue, beforeValue) {
      var box = document.getElementById("tlAgentDemoImpactMetrics");
      if (!box) return;
      var outputs = metricDelta(afterValue, beforeValue, "outputs");
      var review = metricDelta(afterValue, beforeValue, "reviewQueueCount");
      var score = Number((afterValue && afterValue.score) || (status && status.score) || (status && status.valueMonitor && status.valueMonitor.score) || 0);
      function cell(item, label, suffix) {
        var delta = item.delta == null ? "" : '<small>' + (item.delta >= 0 ? "+" : "") + item.delta + '</small>';
        return '<div><b>' + item.value + (suffix || "") + delta + '</b><span>' + label + '</span></div>';
      }
      box.innerHTML = cell(outputs, "我的产出") + cell(review, "待我确认") + cell({ value: score, delta: null }, "能力成长", "%");
    }
    function renderImpactChange(status, afterValue, beforeValue, context) {
      var box = document.getElementById("tlAgentDemoImpactChange");
      if (!box) return;
      var tasks = context && context.workstations && context.workstations.data && Array.isArray(context.workstations.data.tasks)
        ? context.workstations.data.tasks
        : [];
      var latestTask = tasks[0] || {};
      var out = metricDelta(afterValue, beforeValue, "outputs");
      var audit = metricDelta(afterValue, beforeValue, "auditCount");
      var review = metricDelta(afterValue, beforeValue, "reviewCount");
      var chips = [
        status && status.mounted ? "声明已接入" : "声明待接入",
        status && status.onWorkstation ? "已在虚拟工位" : "等待上岗",
        out.delta > 0 ? "新增产出 +" + out.delta : "产出无新增",
        audit.delta > 0 ? "审计 +" + audit.delta : "审计无新增",
        review.delta > 0 ? "复核 +" + review.delta : "复核无新增"
      ];
      var taskHtml = latestTask.id
        ? '<div class="agent-demo-current-task"><b>我当前看到的任务</b><span>' + escapeHtml(latestTask.goal || latestTask.output || "虚拟工位任务已写入") + '</span><em>' + escapeHtml((latestTask.status || "已记录") + " · " + (latestTask.source || "虚拟工位")) + '</em></div>'
        : '<div class="agent-demo-current-task muted"><b>我当前看到的任务</b><span>还没有虚拟工位任务；运行链路后会读取真实任务队列。</span></div>';
      box.innerHTML = '<div class="agent-demo-change-title">本次接入改变</div>' +
        '<div class="agent-demo-change-grid">' + chips.map(function (x) { return '<span>' + escapeHtml(x) + '</span>'; }).join("") + '</div>' +
        taskHtml;
    }
    function renderImpactList(items) {
      var list = document.getElementById("tlAgentDemoImpactList");
      if (!list) return;
      list.innerHTML = items.map(function (item) {
        return '<button class="agent-demo-impact-item" type="button" onclick="location.href=\'' + item.href + '\'">' +
          '<span class="agent-demo-impact-page">' + item.page + '</span>' +
          '<b>' + item.title + '</b>' +
          '<em>' + item.detail + '</em>' +
        '</button>';
      }).join("");
    }
    function employeeImpactItems(status, value, context) {
      var skill = status.skill || {};
      var route = context.route && context.route.data || {};
      var knowledge = context.knowledge && context.knowledge.data || {};
      var reviews = context.reviews && context.reviews.data || {};
      var workstations = context.workstations && context.workstations.data || {};
      var routeCalls = Array.isArray(route.calls) ? route.calls.length : 0;
      var resources = Array.isArray(knowledge.resources) ? knowledge.resources : [];
      var queue = Array.isArray(reviews.items) ? reviews.items : [];
      var tasks = Array.isArray(workstations.tasks) ? workstations.tasks : [];
      var latest = Array.isArray(status.latest) ? status.latest : (Array.isArray(value.latest) ? value.latest : []);
      var abilities = Array.isArray(skill.abilities) ? skill.abilities.slice(0, 4).join("、") : "读取授权资料、调用可用工具、提交复核";
      var perms = Array.isArray(skill.perms) ? skill.perms.slice(0, 3).join("；") : "仅访问授权资料；高风险动作先复核";
      var review = Array.isArray(skill.review) ? skill.review.join("、") : "高风险动作、关键回写";
      var latestRun = latest.filter(function (event) {
        return event.kind === "run" || event.kind === "chat" || event.kind === "workstation-task";
      })[0];
      return [
        { page: "身份", href: "digital-assistants.html", title: skill.name || "外部助手接入声明", detail: "我以“" + (skill.agent || "外部协作助手") + "”身份进入企业能力网络，当前状态：" + (status.status || "待上岗") + "。" },
        { page: "工位", href: "workstations.html?skill=" + encodeURIComponent(skill.id || ""), title: status.onWorkstation ? "我已经在虚拟工位上岗" : "我还在等待工位确认", detail: "当前阶段：" + (status.stage || "待观察") + "；工位任务记录 " + tasks.length + " 条。" },
        { page: "权限", href: "settings.html", title: "我能做的事", detail: abilities + "；权限边界：" + perms + "。" },
        { page: "任务", href: "workstations.html?skill=" + encodeURIComponent(skill.id || ""), title: latestRun ? "我刚完成：" + latestRun.detail : "等待第一个真实任务", detail: "我的运行会进入模型调度记录，当前可见调度记录 " + routeCalls + " 条。" },
        { page: "资料", href: "workflows.html", title: "我可使用的数据和流程", detail: "可挂载流程/知识资源 " + resources.length + " 项；入口：" + ((resources[0] && resources[0].api) || "/api/agents/run") + "。" },
        { page: "复核", href: "review.html", title: "我必须交给人工确认的动作", detail: review + "；当前复核队列 " + queue.length + " 项。" },
        { page: "产出", href: "index.html", title: "我已经留下的结果记录", detail: "累计产出 " + (value.outputs || 0) + " 次，节省 " + (value.savedMinutes || 0) + " 分钟，审计 " + (value.auditCount || 0) + " 条。" }
      ];
    }
    function runDemoChain() {
      var chainBtn = document.getElementById("tlAgentDemoRunChain");
      if (chainBtn) {
        chainBtn.disabled = true;
        chainBtn.textContent = "运行中...";
      }
      setImpactState("运行中", true);
      renderImpactList([{ page: "上岗", href: "index.html", title: "正在读取我的真实工位状态", detail: "preview -> mount -> run -> chat -> status/value；不会使用静态话术冒充员工反馈。" }]);
      var link = currentLink();
      var beforeStatus = null;
      var beforeValue = {};
      return safeApi("GET", "/api/skill-links/status?link=" + encodeURIComponent(link))
        .then(function (before) {
          beforeStatus = before.ok ? before.data : {};
          beforeValue = valueFromStatus(beforeStatus);
          return api("POST", "/api/skill-links/preview", { link: link });
        })
        .then(function () {
          return api("POST", "/api/skill-links/mount", { link: link });
        })
        .then(function () {
          return api("POST", "/api/agents/run", {
            link: link,
            stream: false,
            task: AGENT_DEMO_SELECTED_PROMPT || "接入演示真实链路：读取声明、权限边界、可调用工具、流程接口、工位上岗状态、人工复核条件和审计回写。"
          });
        })
        .then(function () {
          return api("POST", "/api/agents/chat", {
            link: link,
            stream: false,
            message: (AGENT_DEMO_SELECTED_PROMPT || "") + "\n请以外部员工本人视角回答：我现在是什么身份、能用哪些资料和工具、在哪个虚拟工位上岗、哪些动作必须人工复核、这次运行留下了哪些产出和审计记录？"
          });
        })
        .then(function () {
          return Promise.all([
            api("GET", "/api/skill-links/status?link=" + encodeURIComponent(link)),
            safeApi("GET", "/api/route/summary"),
            safeApi("GET", "/api/skills"),
            safeApi("GET", "/api/knowledge/resources"),
            safeApi("GET", "/api/review/queue"),
            safeApi("GET", "/api/workstation/tasks")
          ]);
        })
        .then(function (results) {
          var status = results[0] || {};
          var value = valueFromStatus(status);
          var context = {
            route: results[1],
            skills: results[2],
            knowledge: results[3],
            reviews: results[4],
            workstations: results[5]
          };
          renderImpactMetrics(status, value, beforeValue);
          renderImpactChange(status, value, beforeValue, context);
          renderImpactList(employeeImpactItems(status, value, context));
          setImpactState(status.onWorkstation ? "已上岗" : "待确认", false);
          writeLog("真实链路已完成", {
            ok: true,
            link: link,
            before: beforeValue,
            after: value,
            status: status.status,
            onWorkstation: status.onWorkstation,
            stage: status.stage,
            skill: status.skill && { id: status.skill.id, name: status.skill.name, status: status.skill.status }
          });
          if (window.TL && TL.toast) TL.toast("真实接入链路已跑完，右侧已更新员工上岗视图");
        })
        .catch(function (err) {
          setImpactState("失败", false);
          renderImpactList([{ page: "失败", href: "index.html", title: "真实链路未跑通", detail: (err && (err.message || err.error && err.error.message)) || JSON.stringify(err) }]);
          writeLog("真实链路失败", err);
        })
        .then(function () {
          if (chainBtn) {
            chainBtn.disabled = false;
            chainBtn.textContent = "运行链路";
          }
        });
    }
    function runStep(title, fn) {
      if (log) log.textContent = title + "\n请求中...";
      fn().then(function (data) {
        writeLog(title, data);
      }).catch(function (err) {
        writeLog(title + "失败", err);
      });
    }
    var preview = document.getElementById("tlAgentPreview");
    var mount = document.getElementById("tlAgentMount");
    var run = document.getElementById("tlAgentRun");
    var chat = document.getElementById("tlAgentChat");
    var chain = document.getElementById("tlAgentDemoRunChain");
    window.__tlRunAgentDemoChain = runDemoChain;
    if (chain) chain.addEventListener("click", function () { runDemoChain(); });
    if (preview) preview.addEventListener("click", function () {
      runStep("声明解析", function () {
        return api("POST", "/api/skill-links/preview", { link: currentLink() });
      });
    });
    if (mount) mount.addEventListener("click", function () {
      runStep("挂载到企业受控能力网络", function () {
        return api("POST", "/api/skill-links/mount", { link: currentLink() }).then(function (d) {
          return api("GET", "/api/skill-links/status?link=" + encodeURIComponent(currentLink())).then(function (s) {
            s.mountResult = d;
            return s;
          });
        });
      });
    });
    if (run) run.addEventListener("click", function () {
      runStep("真实试运行", function () {
        return api("POST", "/api/agents/run", {
          link: currentLink(),
          stream: false,
          task: "从接入演示发起真实试运行：读取该 Skill 的权限边界、可调用工具、流程接口、复核条件和审计回写状态。"
        }).then(function (d) {
          return api("GET", "/api/skill-links/status?link=" + encodeURIComponent(currentLink())).then(function (s) {
            s.runResult = d;
            return s;
          });
        });
      });
    });
    if (chat) chat.addEventListener("click", function () {
      runStep("连续追问", function () {
        return api("POST", "/api/agents/chat", {
          link: currentLink(),
          stream: false,
          message: "如果这次动作涉及对外输出、关键业务回写或越权资料读取，应该如何进入人工复核并写入审计？"
        }).then(function (d) {
          return api("GET", "/api/skill-links/status?link=" + encodeURIComponent(currentLink())).then(function (s) {
            s.chatResult = d;
            return s;
          });
        });
      });
    });
  }
  function checkModel() {
    var chip = document.getElementById("tlModelChip");
    var name = document.getElementById("tlModelName");
    fetch(PROXY + "/health").then(function (r) { return r.json(); }).then(function (d) {
      chip.classList.remove("offline");
      name.textContent = (d.model || "模型服务") + " 在线";
    }).catch(function () {
      chip.classList.add("offline");
      name.textContent = "模型服务未连接";
    });
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById("tlToast");
    if (!el) {
      el = document.createElement("div");
      el.className = "toast";
      el.id = "tlToast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(function () { el.classList.add("show"); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
  }

  window.TL = { toast: toast, proxy: PROXY, openAgentDemo: openAgentDemo };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderShell);
  } else {
    renderShell();
  }
})();
