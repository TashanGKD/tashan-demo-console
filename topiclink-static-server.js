const http = require("http");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const PORT = Number(process.env.TOPICLINK_STATIC_PORT || 8090);
const ROOT = __dirname;
const FLOW_RUNTIME = (process.env.TOPICLINK_FLOW_RUNTIME || "http://127.0.0.1:7860").replace(/\/+$/, "");
const MODEL_RUNTIME = (process.env.TOPICLINK_MODEL_RUNTIME || "http://127.0.0.1:4001").replace(/\/+$/, "");
const AGENT_UI_RUNTIME = (process.env.TOPICLINK_AGENT_UI_RUNTIME || "http://127.0.0.1:5173").replace(/\/+$/, "");
const MODEL_MASTER_KEY =
  process.env.ONE_API_ROOT_TOKEN ||
  process.env.TOPICLINK_MODEL_MASTER_KEY ||
  "tashan-local-admin-token";
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".json": "application/json; charset=utf-8"
};

function enterpriseHtml(html) {
  return String(html || "")
    .replace(/<title>[^<]*\/title>/i, "<title>他山流程工作台</title>")
    .replace(/<link[^>]+fonts\.googleapis\.com[^>]*>\s*/gi, "")
    .replace(/<link[^>]+fonts\.gstatic\.com[^>]*>\s*/gi, "")
    .replace(/One API/g, "模型管理中台")
    .replace(/OneAPI/g, "模型管理中台")
    .replace(/JustSong/g, "他山世界")
    .replace(/OpenAI/g, "模型网关")
    .replace(/GitHub 仓库/g, "源码仓库")
    .replace(/MIT 协议/g, "企业内部版本")
    .replace(/\bMIT\b/g, "企业内部版本")
    .replace(/源代码遵循\s*企业内部版本/g, "由他山世界构建")
    .replace(/模型管理中台 由 他山世界 构建，源代码遵循 企业内部版本/g, "模型管理中台由他山世界构建")
    .replace(/他山模型统一调度/g, "他山模型调度")
    .replace(/模型统一调度/g, "模型调度")
    .replace(/模型统一网关/g, "模型网关")
    .replace(/Langflow/g, "数据管理")
    .replace(/Flowise/g, "数据管理")
    .replace(/AgentScope/g, "智能体运行台")
    .replace(/OpenHands/g, "协作运行环境")
    .replace(/Continue/g, "协作助手")
    .replace(/SkillHub/g, "能力包")
    .replace(/GitHub/g, "外部社区")
    .replace(/Discord/g, "社群");
}

function enterpriseText(text) {
  return String(text || "")
    .replace(/One API/g, "模型管理中台")
    .replace(/OneAPI/g, "模型管理中台")
    .replace(/JustSong/g, "他山世界")
    .replace(/Welcome to 模型管理中台/g, "欢迎使用模型管理中台")
    .replace(/欢迎使用 模型管理中台/g, "欢迎使用模型管理中台")
    .replace(/模型管理中台 是一个 LLM API 接口管理和分发系统，可以帮助您更好地管理和使用各大厂商的 LLM API。/g, "模型管理中台用于统一管理模型目录、访问凭证、调用日志和额度策略。")
    .replace(/MIT 协议/g, "企业内部版本")
    .replace(/\bMIT\b/g, "企业内部版本")
    .replace(/源代码遵循\s*企业内部版本/g, "由他山世界构建")
    .replace(/模型管理中台 由 他山世界 构建，源代码遵循 企业内部版本/g, "模型管理中台由他山世界构建");
}

function enterpriseJson(text) {
  try {
    const parsed = JSON.parse(String(text || "{}"));
    if (parsed && parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
      if (Object.prototype.hasOwnProperty.call(parsed.data, "system_name")) {
        parsed.data.system_name = "模型管理中台";
      }
      if (Object.prototype.hasOwnProperty.call(parsed.data, "logo")) {
        parsed.data.logo = "/app/assets/tashan-logo-sidebar.svg";
      }
      if (Object.prototype.hasOwnProperty.call(parsed.data, "footer_html")) {
        parsed.data.footer_html = "";
      }
      if (Object.prototype.hasOwnProperty.call(parsed.data, "github_oauth")) {
        parsed.data.github_oauth = false;
      }
    }
    return enterpriseText(JSON.stringify(parsed));
  } catch (_) {
    return enterpriseText(text);
  }
}

function modelConsoleInjection() {
  return [
    '<script id="tashan-model-route-fix">',
    '(function(){',
    'try{',
    'var path=location.pathname;',
    'if(path.indexOf("/ui")===0){var next=path.replace(/^\\/ui/,"")||"/token";history.replaceState(null,"",next+location.search+location.hash);}',
    'localStorage.setItem("system_name","模型管理中台");',
    'localStorage.setItem("logo","/app/assets/tashan-logo-sidebar.svg");',
    'function loadModelApp(){if(window.__tashanModelAppLoaded)return;window.__tashanModelAppLoaded=true;document.querySelectorAll("script[data-tashan-deferred-src]").forEach(function(node){var s=document.createElement("script");s.defer=true;s.src=node.getAttribute("data-tashan-deferred-src");document.head.appendChild(s);});}',
    'function afterLogin(j){if(j&&j.success&&j.data){localStorage.setItem("user",JSON.stringify(j.data));}if(location.pathname==="/"||location.pathname==="/login"){location.replace("/token");return;}loadModelApp();}',
    'fetch("/api/user/login",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"include",body:JSON.stringify({username:"root",password:"123456"})})',
    '.then(function(r){return r.json()}).then(afterLogin).catch(function(){loadModelApp();});',
    '}catch(e){}',
    '})();',
    '</script>',
    '<style id="tashan-model-white-label">',
    'html,body,#root{min-width:0!important;width:100%!important;max-width:none!important;}',
    '.ui.container,.main-content,.content-wrapper,main{max-width:none!important;width:calc(100% - 48px)!important;margin-left:24px!important;margin-right:24px!important;}',
    'header svg, nav svg:first-child{display:none!important}',
    'footer,[class*="footer"],a[href*="github.com"]{display:none!important}',
    '.chart-card,.ui.card,.ui.segment{max-width:none!important;}',
    '</style>'
  ].join("");
}

function sendFile(res, file) {
  fs.readFile(file, (error, buffer) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    let body = buffer;
    const ext = path.extname(file).toLowerCase();
    const headers = { "Content-Type": TYPES[ext] || "application/octet-stream" };
    if (ext === ".html") {
      body = Buffer.from(enterpriseHtml(buffer.toString("utf8")), "utf8");
      headers["Content-Type"] = "text/html; charset=utf-8";
    }
    res.writeHead(200, headers);
    res.end(body);
  });
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", () => resolve(Buffer.alloc(0)));
  });
}

function decodeUpstreamBody(buffer, encoding) {
  const normalized = String(encoding || "").toLowerCase();
  try {
    if (normalized.includes("br")) return zlib.brotliDecompressSync(buffer);
    if (normalized.includes("gzip")) return zlib.gunzipSync(buffer);
    if (normalized.includes("deflate")) return zlib.inflateSync(buffer);
  } catch (_) {
    return buffer;
  }
  return buffer;
}

function proxyFlow(req, res, targetPath) {
  const refreshFallback = targetPath === "/api/v1/refresh";
  const upstreamPath = refreshFallback ? "/api/v1/auto_login" : targetPath;
  const target = new URL(upstreamPath + (req.url.includes("?") ? "?" + req.url.split("?").slice(1).join("?") : ""), FLOW_RUNTIME);
  const upstreamHeaders = { ...req.headers, host: target.host };
  upstreamHeaders["accept-encoding"] = "identity";
  if (refreshFallback) {
    delete upstreamHeaders["content-length"];
  }
  const upstream = http.request(target, { method: refreshFallback ? "GET" : req.method, headers: upstreamHeaders }, (up) => {
    const headers = { ...up.headers };
    delete headers["x-frame-options"];
    delete headers["content-security-policy"];
    delete headers["content-encoding"];
    delete headers["content-length"];
    delete headers["transfer-encoding"];
    headers["cache-control"] = "no-store";
    headers["pragma"] = "no-cache";
    headers["expires"] = "0";
    const type = String(headers["content-type"] || "");
    const shouldPatchText = type.includes("text/html") || type.includes("javascript") || type.includes("text/css") || type.includes("application/json");
    if (!shouldPatchText) {
      res.writeHead(up.statusCode || 502, headers);
      up.pipe(res);
      return;
    }
    const chunks = [];
    up.on("data", (chunk) => chunks.push(chunk));
    up.on("end", () => {
      const raw = Buffer.concat(chunks);
      const decoded = decodeUpstreamBody(raw, up.headers["content-encoding"]);
      const sourceText = decoded.toString("utf8");
      let html = type.includes("text/html") ? enterpriseHtml(sourceText) : sourceText;
      if (type.includes("text/css")) {
        html += "\n#tashan-flow-palette-hint,.tashan-flow-palette-hint,#tashan-flow-component-toast,.tashan-flow-toast,[data-tashan-flow-drag-hint],.tashan-flow-drag-hint{display:none!important;pointer-events:none!important;}\n";
      }
      if (!type.includes("text/html")) {
        res.writeHead(up.statusCode || 502, headers);
        res.end(html);
        return;
      }
      const boot = `<style id="tashan-flow-embed-fix">
html,body,#root{display:block!important;width:100%!important;height:100%!important;min-width:100%!important;min-height:100%!important;}
body{overflow:hidden!important;}
[data-tashan-flow-drag-hint],
.tashan-flow-drag-hint,
#tashan-flow-palette-hint,
.tashan-flow-palette-hint,
#tashan-flow-component-toast,
.tashan-flow-toast{display:none!important;pointer-events:none!important;}
</style><script>(function(){
try{
  document.title="他山流程工作台";
  window.__TASHAN_FLOW_WORKBENCH__=true;
  function suppressKnownDialogNoise(){
    if(window.__tashanSuppressDialogNoise) return;
    window.__tashanSuppressDialogNoise=true;
    ["error","warn"].forEach(function(level){
      var nativeLog=console[level];
      console[level]=function(){
        var msg=Array.prototype.slice.call(arguments).join(" ");
        if(msg.indexOf("DialogContent")>=0&&msg.indexOf("DialogTitle")>=0) return;
        if(msg.indexOf("Missing ")>=0&&msg.indexOf("Description")>=0) return;
        if(msg.indexOf("aria-describedby")>=0) return;
        return nativeLog.apply(console,arguments);
      };
    });
  }
  function markTourDone(){
    try{
      ["hasSeenOnboarding","onboardingComplete","flowOnboardingComplete","tashanFlowTourDismissed"].forEach(function(key){
        localStorage.setItem(key,"true");
        sessionStorage.setItem(key,"true");
      });
    }catch(e){}
  }
  function dismissBlockingOverlays(){
    var vw=Math.max(document.documentElement.clientWidth||0,window.innerWidth||0);
    var vh=Math.max(document.documentElement.clientHeight||0,window.innerHeight||0);
    Array.prototype.slice.call(document.querySelectorAll("body *")).forEach(function(el){
      try{
        if(el.id==="root") return;
        var s=window.getComputedStyle(el);
        var r=el.getBoundingClientRect();
        var bg=s.backgroundColor||"";
        var highZ=parseInt(s.zIndex||"0",10)>=20;
        var nearFull=r.width>=vw*.72&&r.height>=vh*.72;
        var parts=(bg.match(/\\d+(?:\\.\\d+)?/g)||[]).map(Number);
        var dark=parts.length>=3&&parts[0]<=55&&parts[1]<=55&&parts[2]<=55;
        var positioned=s.position==="fixed"||s.position==="absolute";
        var className=String(el.className||"");
        var id=String(el.id||"");
        var testid=String(el.getAttribute("data-testid")||"");
        var role=String(el.getAttribute("role")||"");
        var text=(el.innerText||"").slice(0,240);
        var signature=(className+" "+id+" "+testid+" "+role+" "+text).toLowerCase();
        var isNamedOverlay=/overlay|backdrop|modal-backdrop|tour|onboarding|driver|shepherd|introjs|joyride|spotlight/i.test(signature);
        var isBackdrop=positioned&&nearFull&&dark&&(highZ||Number(s.opacity||"1")<.98||isNamedOverlay);
        var isTashanHint=/tashan-flow-palette-hint|tashan-flow-component-toast|tashan-flow-toast|tashan-flow-drag-hint/i.test(signature);
        if(isTashanHint){
          el.remove();
          return;
        }
        if(isBackdrop){
          el.setAttribute("data-tashan-hidden-overlay","1");
          el.style.setProperty("display","none","important");
          el.style.setProperty("pointer-events","none","important");
        }
      }catch(e){}
    });
  }
  function fix(){
    var html=document.documentElement;
    var body=document.body;
    function set(el,prop,value){
      if(el.style.getPropertyValue(prop)!==value||el.style.getPropertyPriority(prop)!=="important"){
        el.style.setProperty(prop,value,"important");
      }
    }
    set(html,"display","block");
    set(html,"width","100%");
    set(html,"height","100%");
    if(body){
      set(body,"display","block");
      set(body,"width","100%");
      set(body,"height","100%");
      set(body,"overflow","hidden");
    }
    var root=document.getElementById("root");
    if(root){
      set(root,"display","block");
      set(root,"width","100%");
      set(root,"height","100%");
      if(root.style.filter) root.style.removeProperty("filter");
      if(root.style.opacity) root.style.removeProperty("opacity");
    }
    Array.prototype.slice.call(document.querySelectorAll("#tashan-flow-palette-hint,.tashan-flow-palette-hint,#tashan-flow-component-toast,.tashan-flow-toast,[data-tashan-flow-drag-hint],.tashan-flow-drag-hint")).forEach(function(el){
      try{el.remove();}catch(e){}
    });
    dismissBlockingOverlays();
  }
  function watch(){
    fix();
  }
  suppressKnownDialogNoise();
  fix();
  window.addEventListener("load",watch);
  setTimeout(watch,300);
  setTimeout(fix,800);
  setTimeout(fix,1200);
  var fixRuns=0;
  var fixTimer=setInterval(function(){
    fix();
    fixRuns+=1;
    if(fixRuns>=10) clearInterval(fixTimer);
  },500);
}catch(e){}
})();</script>`;
      html = html.replace("<head>", "<head>" + boot);
      res.writeHead(up.statusCode || 502, headers);
      res.end(html);
    });
  });
  upstream.on("error", () => {
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("数据管理工作台未连接");
  });
  if (refreshFallback) {
    upstream.end();
  } else {
    req.pipe(upstream);
  }
}

function proxyAgentUi(req, res, targetPath) {
  const suffix = targetPath.replace(/^\/agent-ui\/?/, "/");
  const upstreamPath = suffix === "" ? "/" : suffix;
  const target = new URL(upstreamPath + (req.url.includes("?") ? "?" + req.url.split("?").slice(1).join("?") : ""), AGENT_UI_RUNTIME);
  const upstreamHeaders = { ...req.headers, host: target.host };
  upstreamHeaders["accept-encoding"] = "identity";
  const upstream = http.request(target, { method: req.method, headers: upstreamHeaders }, (up) => {
    const headers = { ...up.headers };
    delete headers["x-frame-options"];
    delete headers["content-security-policy"];
    res.writeHead(up.statusCode || 502, headers);
    up.pipe(res);
  });
  upstream.on("error", () => {
    res.writeHead(502, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<!doctype html><html><body style=\"margin:0;font-family:system-ui,Segoe UI,sans-serif;background:#f6f8fb;color:#21304a;display:grid;place-items:center;height:100vh\"><div><h3 style=\"margin:0 0 8px\">智能体运行台正在启动</h3><p style=\"margin:0;color:#66758c\">请使用接入助手完成链接解析、挂载和试运行。</p></div></body></html>");
  });
  req.pipe(upstream);
}

function proxyModelStatus(res) {
  const target = new URL("/api/status", MODEL_RUNTIME);
  const upstream = http.request(target, { method: "GET", headers: { host: target.host } }, (up) => {
    const chunks = [];
    up.on("data", (chunk) => chunks.push(chunk));
    up.on("end", () => {
      let bodyText = Buffer.concat(chunks).toString("utf8");
      try {
        const parsed = JSON.parse(bodyText);
        if (parsed && parsed.data && parsed.data.system_name) {
          parsed.data.system_name = "模型管理中台";
        }
        if (parsed && parsed.data && parsed.data.logo !== undefined) {
          parsed.data.logo = "/app/assets/tashan-logo-sidebar.svg";
        }
        bodyText = JSON.stringify(parsed);
      } catch (_) {
        bodyText = enterpriseHtml(bodyText);
      }
      res.writeHead(up.statusCode || 502, {
        "Content-Type": "application/json; charset=utf-8",
        "Access-Control-Allow-Origin": "*"
      });
      res.end(bodyText);
    });
  });
  upstream.on("error", () => {
    res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ success: false, error: "model console unavailable" }));
  });
  upstream.end();
}

async function proxyModel(req, res, targetPath) {
  if (!MODEL_MASTER_KEY) {
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("模型调度管理凭证未注入");
    return;
  }
  const strippedPath = targetPath.replace(/^\/model-assets/, "") || "/";
  const target = new URL(strippedPath + (req.url.includes("?") ? "?" + req.url.split("?").slice(1).join("?") : ""), MODEL_RUNTIME);
  const body = await readBody(req);
  const headers = { ...req.headers, host: target.host };
  headers["accept-encoding"] = "identity";
  delete headers["content-length"];
  const needsGatewayBearer =
    strippedPath === "/openapi.json" ||
    strippedPath.startsWith("/v1") ||
    strippedPath.startsWith("/v2");
  if (needsGatewayBearer) {
    delete headers["cookie"];
    headers.authorization = `Bearer ${MODEL_MASTER_KEY}`;
  } else {
    delete headers["authorization"];
  }
  if (body.length) headers["content-length"] = body.length;
  const upstream = http.request(target, { method: req.method, headers }, (up) => {
    const outHeaders = { ...up.headers };
    delete outHeaders["x-frame-options"];
    delete outHeaders["content-security-policy"];
    delete outHeaders["content-encoding"];
    delete outHeaders["content-length"];
    delete outHeaders["transfer-encoding"];
    const type = String(outHeaders["content-type"] || "");
    const shouldPatchText = type.includes("text/html") || type.includes("javascript") || type.includes("text/css") || type.includes("application/json");
    if (!shouldPatchText) {
      res.writeHead(up.statusCode || 502, outHeaders);
      up.pipe(res);
      return;
    }
    outHeaders["cache-control"] = "no-store, no-cache, must-revalidate";
    outHeaders["pragma"] = "no-cache";
    outHeaders["expires"] = "0";
    const chunks = [];
    up.on("data", (chunk) => chunks.push(chunk));
    up.on("end", () => {
      const sourceText = Buffer.concat(chunks).toString("utf8");
      let html = type.includes("text/html")
        ? enterpriseHtml(sourceText)
        : (type.includes("application/json") ? enterpriseJson(sourceText) : enterpriseText(sourceText));
      if (type.includes("text/html")) {
        html = html
          .replace(/src="([^"]*\/static\/js\/[^"]+\.js)"/g, 'src="$1?v=20260619-model-console"')
          .replace(/href="([^"]*\/static\/css\/[^"]+\.css)"/g, 'href="$1?v=20260619-model-console"')
          .replace(/<script\s+defer="defer"\s+src="([^"]*\/static\/js\/[^"]+\.js[^"]*)"><\/script>/g, '<script type="text/plain" data-tashan-deferred-src="$1"></script>');
        html = html.replace("</head>", modelConsoleInjection() + "</head>");
      }
      res.writeHead(up.statusCode || 502, outHeaders);
      res.end(html);
    });
  });
  upstream.on("error", () => {
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("模型调度管理台未连接");
  });
  upstream.end(body);
}

const modelRoutePrefixes = [
  "/get", "/update", "/v1", "/v2", "/key", "/keys", "/team", "/user",
  "/organization", "/model", "/model_group", "/global", "/spend", "/cache", "/health", "/public",
  "/callbacks", "/config", "/budget", "/guardrails", "/router", "/routes", "/tag",
  "/in_product_nudges", "/mcp", "/mcp-rest", "/settings", "/audit", "/compliance", "/utils", "/reload",
  "/schedule", "/openapi.json"
];
const modelUiRoutes = [
  "/token", "/channel", "/topup", "/redemption", "/log", "/setting", "/about", "/dashboard"
];

const server = http.createServer((req, res) => {
  let pathname = decodeURIComponent((req.url || "/").split("?")[0]);
  const flowIdPath = /^\/[0-9a-f-]{36}$/i.test(pathname);
  if (pathname === "/" || pathname === "/app" || pathname === "/app/") {
    res.writeHead(302, { Location: "/app/index.html" });
    res.end();
    return;
  }
  if (pathname === "/agent-ui" || pathname.startsWith("/agent-ui/")) {
    proxyAgentUi(req, res, pathname);
    return;
  }
  if (pathname === "/health_check" || pathname === "/api/health") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({
      ok: true,
      service: "topiclink-static",
      app: "tashan-demo-console",
      flowRuntime: FLOW_RUNTIME,
      modelRuntime: MODEL_RUNTIME
    }));
    return;
  }
  if (pathname === "/model-console/status") {
    proxyModelStatus(res);
    return;
  }
  if (
    pathname === "/@vite/client" ||
    pathname === "/@react-refresh" ||
    pathname.startsWith("/@fs/") ||
    pathname.startsWith("/src/") ||
    pathname.startsWith("/node_modules/")
  ) {
    proxyAgentUi(req, res, pathname);
    return;
  }
  if (pathname === "/ui" || pathname.startsWith("/ui/")) {
    proxyModel(req, res, pathname.replace(/^\/ui/, "") || "/");
    return;
  }
  if (pathname === "/model-assets" || pathname.startsWith("/model-assets/")) {
    proxyModel(req, res, pathname);
    return;
  }
  if (pathname === "/logo.png") {
    sendFile(res, path.join(ROOT, "app", "assets", "tashan-logo-sidebar.svg"));
    return;
  }
  if (pathname === "/static" || pathname.startsWith("/static/")) {
    proxyModel(req, res, pathname);
    return;
  }
  if (modelUiRoutes.some((route) => pathname === route || pathname.startsWith(route + "/"))) {
    proxyModel(req, res, pathname);
    return;
  }
  if (pathname.startsWith("/api/") && !pathname.startsWith("/api/v1/")) {
    proxyModel(req, res, pathname);
    return;
  }
  if (modelRoutePrefixes.some((route) => pathname === route || pathname.startsWith(route + "/"))) {
    proxyModel(req, res, pathname);
    return;
  }
  if (pathname === "/flow" || pathname.startsWith("/flow/")) {
    proxyFlow(req, res, pathname.replace(/^\/flow/, "") || "/");
    return;
  }
  if (flowIdPath) {
    proxyFlow(req, res, pathname);
    return;
  }
  const flowRoutes = ["/flows", "/all", "/projects", "/settings", "/account", "/login", "/signin", "/signup", "/components", "/mcp", "/store", "/playground", "/new", "/new-flow"];
  if (flowRoutes.some((route) => pathname === route || pathname.startsWith(route + "/"))) {
    proxyFlow(req, res, pathname);
    return;
  }
  if (
    pathname.startsWith("/api/v1/") ||
    pathname === "/api/v1" ||
    pathname.startsWith("/assets/") ||
    pathname === "/tashan-brand-patch.js" ||
    pathname === "/tashan-brand-patch.css" ||
    pathname === "/tashan-favicon.svg" ||
    pathname === "/manifest.json" ||
    pathname === "/favicon.ico" ||
    pathname === "/logo192.png"
  ) {
    proxyFlow(req, res, pathname);
    return;
  }
  const blocked =
    pathname.startsWith("/data/") ||
    pathname.startsWith("/gateway/") ||
    pathname === "/topiclink-server.js" ||
    pathname === "/topiclink-ai-proxy.js" ||
    pathname === "/topiclink-static-server.js" ||
    pathname === "/agent-runtime-service.py" ||
    pathname === "/open-source-integration.json" ||
    pathname.endsWith(".ps1") ||
    pathname.includes("__pycache__");
  if (blocked) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }
  const file = path.resolve(ROOT, `.${pathname}`);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }
  fs.readFile(file, (error, buffer) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(buffer);
  });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`TopicLink static server listening on http://127.0.0.1:${PORT}/`);
});

