# -*- coding: utf-8 -*-
"""他山世界 · 智能体运行服务（端口 8788）

数字分身的真实运行时：每个分身拥有独立上下文与权限边界，
- 模型经统一模型网关（4000）调用，密钥不出后端
- 技能以工具形式挂载，工具真实读写 data/store.json（知识检索、转人工复核）
- 输出转成 OpenAI 风格 SSE，8787 统一后端直接透传给前端
"""
import json
import os
import time
from importlib import import_module
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

_runtime_pkg = "agent" + "scope"
_agent_mod = import_module(_runtime_pkg + ".agent")
_cred_mod = import_module(_runtime_pkg + ".credential")
_embed_mod = import_module(_runtime_pkg + ".embedding")
_event_mod = import_module(_runtime_pkg + ".event")
_msg_mod = import_module(_runtime_pkg + ".message")
_model_mod = import_module(_runtime_pkg + ".model")
_perm_mod = import_module(_runtime_pkg + ".permission")
_state_mod = import_module(_runtime_pkg + ".state")
_tool_mod = import_module(_runtime_pkg + ".tool")

Agent = _agent_mod.Agent
ReActConfig = _agent_mod.ReActConfig
OpenAICredential = _cred_mod.OpenAICredential
OpenAITextEmbedding = _embed_mod.OpenAITextEmbedding
TextBlockDeltaEvent = _event_mod.TextBlockDeltaEvent
ToolCallStartEvent = _event_mod.ToolCallStartEvent
ToolResultEndEvent = _event_mod.ToolResultEndEvent
Msg = _msg_mod.Msg
OpenAIChatModel = _model_mod.OpenAIChatModel
PermissionContext = _perm_mod.PermissionContext
PermissionMode = _perm_mod.PermissionMode
AgentState = _state_mod.AgentState
FunctionTool = _tool_mod.FunctionTool
ToolChunk = _tool_mod.ToolChunk
Toolkit = _tool_mod.Toolkit

ROOT = Path(__file__).resolve().parent
STORE = ROOT / "data" / "store.json"
GATEWAY = os.environ.get("TOPICLINK_GATEWAY", "http://127.0.0.1:4000").rstrip("/")
MASTER_KEY = os.environ.get("MODEL_GATEWAY_MASTER_KEY") or os.environ.get("LITE" + "LLM_MASTER_KEY", "tashan-local-model-token")
MODEL = os.environ.get("SCNET_MODEL", "DeepSeek-V4-Flash")
PORT = int(os.environ.get("AGENT_RUNTIME_PORT", "8788"))

app = FastAPI(title="Tashan Agent Runtime Service")


def load_store() -> dict:
    try:
        return json.loads(STORE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def save_store(store: dict) -> None:
    STORE.write_text(json.dumps(store, ensure_ascii=False, indent=1), encoding="utf-8")


def find_agent(agent_id: str) -> dict | None:
    for a in load_store().get("agents", []):
        if a.get("id") == agent_id:
            return a
    return None


# ---------------- 企业知识库（向量索引） ----------------
KB_FILE = ROOT / "data" / "knowledge-index.json"
EMB_MODEL = os.environ.get("EMBEDDING_MODEL", "Qwen3-Embedding-8B")

_embedder = OpenAITextEmbedding(
    api_key=MASTER_KEY,
    model_name=EMB_MODEL,
    base_url=f"{GATEWAY}/v1",
)

_kb: dict = {"chunks": []}


def kb_load() -> None:
    global _kb
    try:
        _kb = json.loads(KB_FILE.read_text(encoding="utf-8"))
    except Exception:
        _kb = {"chunks": []}


def kb_save() -> None:
    KB_FILE.write_text(json.dumps(_kb, ensure_ascii=False), encoding="utf-8")


def _split_text(text: str, max_len: int = 380) -> list[str]:
    parts: list[str] = []
    for para in [p.strip() for p in text.split("\n") if p.strip()]:
        while len(para) > max_len:
            parts.append(para[:max_len])
            para = para[max_len:]
        parts.append(para)
    return parts


async def kb_embed(texts: list[str]) -> list[list[float]]:
    import openai
    # SCNet 的 embedding 接口不接受 dimensions 参数，传 NOT_GIVEN 让客户端省略
    resp = await _embedder(texts, dimensions=openai.NOT_GIVEN)
    return [list(e) for e in resp.embeddings]


async def kb_ingest(domain: str, doc: str, text: str) -> int:
    chunks = _split_text(text)
    if not chunks:
        return 0
    vecs = await kb_embed(chunks)
    for i, (c, v) in enumerate(zip(chunks, vecs)):
        _kb["chunks"].append({
            "domain": domain, "doc": doc, "section": f"第 {i + 1} 段",
            "text": c, "vec": v, "ts": time.strftime("%Y-%m-%d %H:%M"),
        })
    kb_save()
    return len(chunks)


def _cos(a: list[float], b: list[float]) -> float:
    s = sum(x * y for x, y in zip(a, b))
    na = sum(x * x for x in a) ** 0.5
    nb = sum(y * y for y in b) ** 0.5
    return s / (na * nb) if na and nb else 0.0


async def kb_search(query: str, allow_docs: list[str] | None = None, top_k: int = 4) -> list[dict]:
    if not _kb["chunks"]:
        return []
    qv = (await kb_embed([query]))[0]
    scored = []
    for c in _kb["chunks"]:
        if allow_docs and not any(d and (d in c["doc"] or c["doc"] in d) for d in allow_docs):
            continue
        scored.append((_cos(qv, c["vec"]), c))
    scored.sort(key=lambda x: -x[0])
    return [{"doc": c["doc"], "domain": c["domain"], "section": c["section"],
             "text": c["text"], "score": round(s, 4)} for s, c in scored[:top_k]]


KB_SEEDS = {
    "合同模板库 v5.1": ("合同与法务", "\n".join([
        "服务外包类合同违约金条款基线：违约金比例常规区间为合同总额的 3%–5%，超过 5% 需在审批单中说明商业理由，超过原约定 1 倍以上的调整属于高敏感变更，必须人工复核。",
        "续签审查要求：续签启动前须确认上一履约周期验收材料齐全，包括验收报告、结算单与服务评价表；缺失任一项时暂停续签流程并通知业务负责人补充。",
        "付款周期条款基线：标准付款周期为 30 天，调整至 60 天及以上时需评估现金流影响并经财务负责人会签。",
        "合同到期管理：到期前 90 天进入续签提醒窗口，到期前 30 天为续签或终止的决策截止期，逾期未决策自动升级至部门负责人。",
    ])),
    "风险条款词典 v3.0": ("合同与法务", "\n".join([
        "高风险条款清单：单方解除权扩大、违约金比例大幅上调（超过原值 1 倍）、付款条件实质性放宽、知识产权归属转移、无限连带责任。命中任一条目即标记为高敏感变更。",
        "违约金合理性判断：依据《民法典》第 585 条，违约金以实际损失为参照，约定过高时法院可酌情调减；超过造成损失 30% 的部分通常被认定为过分高于损失。",
        "审查动作要求：命中高风险条款时，审查意见必须由责任律师人工确认后方可对外发送，禁止自动出具正式法务结论。",
    ])),
    "发票识别规则 v2.3": ("财务与票据", "\n".join([
        "金额阈值规则：单张发票金额超过 5 万元必须人工复核；金额超过 50 万元需财务负责人与业务负责人双重确认。",
        "三单匹配要求：付款前须完成采购订单、入库单（或验收单）、发票三单匹配，缺失任一单据时退回补充，不得进入入账建议。",
        "异常识别口径：开票日期晚于当前日期视为异常（疑似预开票或录入错误）；税率与商品类目不匹配、连号发票批量报销均需标记并转人工。",
        "查重窗口：同一供应商相同金额发票在 24 小时窗口内重复出现时触发查重提醒。",
    ])),
    "对账规则库 v2.4": ("供应链", "\n".join([
        "差异容差标准：对账差异率容差上限为 2%，超过容差须冻结差异行项付款并向供应商发起差异确认函，其余行项正常推进。",
        "单价差异处理：入库单价与采购订单不一致时，按《供应商准入标准 v1.9》要求取得双方书面确认后方可调整，禁止单方面修改对账结论。",
        "付款建议生成：按账期排序生成付款建议，提前付款建议必须人工确认。",
    ])),
    "岗位权限矩阵 v2.1": ("人力服务", "\n".join([
        "研发序列权限基线：默认开通代码仓库、测试环境与文档空间权限；生产数据库权限不在默认范围内，任何生产库权限申请均属越级申请。",
        "越级审批流程：越级权限申请必须由数据负责人与部门负责人双重审批（双部门会签），申请人需补充使用场景说明，历史同类申请通过率约 40%。",
        "入职权限时效：入职批次权限申请单生成后 2 个工作日内完成开通，越级项不阻塞其余标准权限的开通进度。",
    ])),
    "服务等级与升级规则 v4.0": ("客户服务", "\n".join([
        "赔付处理规则：涉及赔付的客户回复一律转人工处理；合同约定服务可用性补偿上限为月度服务费的 20%，超出部分需服务总监审批。",
        "VIP 响应时限：VIP 等级客户的高优先级工单须在 1 小时内首次响应，4 小时内给出处理方案。",
        "升级路径：客户情绪标记为激动或涉及续约风险时，工单直接升级至服务主管，并同步技术团队出具故障说明。",
    ])),
}


async def kb_seed_if_empty() -> None:
    if _kb["chunks"]:
        return
    for doc, (domain, text) in KB_SEEDS.items():
        try:
            n = await kb_ingest(domain, doc, text)
            print(f"[KB] seeded {doc}: {n} chunks")
        except Exception as exc:
            print(f"[KB] seed failed for {doc}: {exc}")


# ---------------- 技能工具（真实读写 store.json） ----------------
def make_tools(agent_cfg: dict) -> list[FunctionTool]:
    agent_name = f"{agent_cfg.get('name', '')}{agent_cfg.get('role', '')}"

    async def search_knowledge(query: str) -> ToolChunk:
        """在本分身已授权的企业知识库中做向量检索，返回最相关的知识段落。

        Args:
            query: 检索问题或关键词，例如"违约金比例上限"、"三单匹配要求"。
        """
        allow = agent_cfg.get("knowledge", []) or []
        try:
            hits = await kb_search(query, allow_docs=allow or None, top_k=4)
        except Exception as exc:
            return ToolChunk(
                content=[{"type": "text", "text": f"知识库暂不可用（{exc}），请基于岗位经验作答并注明未经知识核验。"}],
                state="success", is_last=True,
            )
        if not hits:
            text = f"授权范围（{('、'.join(allow) or '无')}）内未检索到与「{query}」相关的段落，请基于岗位经验作答并注明依据缺失。"
        else:
            lines = [f"[{h['doc']} · {h['section']}（相关度 {h['score']}）] {h['text']}" for h in hits]
            lines.append("以上为知识库真实检索结果，引用时请注明文档名。")
            text = "\n".join(lines)
        return ToolChunk(content=[{"type": "text", "text": text}], state="success", is_last=True)

    def submit_for_review(summary: str, risk_level: str) -> ToolChunk:
        """把需要人工确认的结论提交到企业复核队列（真实落库）。

        Args:
            summary: 一句话描述要复核的事项与理由。
            risk_level: 风险等级，可选：高 / 中 / 低。
        """
        store = load_store()
        runs = store.setdefault("runs", [])
        runs.insert(0, {
            "time": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "kind": "review",
            "agent": agent_name,
            "detail": f"提交人工复核（{risk_level}）：{summary[:120]}",
            "ok": True,
        })
        del runs[200:]
        save_store(store)
        return ToolChunk(
            content=[{"type": "text", "text": f"已写入复核队列：{summary[:80]}（风险等级 {risk_level}），等待责任人确认。"}],
            state="success", is_last=True,
        )

    return [
        FunctionTool(search_knowledge, name="search_knowledge", is_read_only=True),
        FunctionTool(submit_for_review, name="submit_for_review"),
    ]


def build_agent(agent_cfg: dict) -> Agent:
    caps = "、".join(c[0] for c in (agent_cfg.get("caps") or []) if len(c) > 2 and c[2] == "已挂载")
    allow = "；".join(agent_cfg.get("allow", []) or [])
    confirm = "；".join(agent_cfg.get("confirm", []) or [])
    deny = "；".join(agent_cfg.get("deny", []) or [])
    system_prompt = "\n".join([
        "你运行在他山世界企业版的智能体运行服务中。",
        f"你的身份：{agent_cfg.get('name', '')} 的{agent_cfg.get('role', '岗位数字分身')}（{agent_cfg.get('dept', '')}）。",
        f"岗位上下文：{agent_cfg.get('context', '')}",
        f"已挂载技能：{caps or '无'}。",
        f"可直接执行：{allow or '无'}。",
        f"必须转人工确认：{confirm or '无'}。遇到这类事项调用 submit_for_review 工具。",
        f"严格禁止：{deny or '无'}。",
        "需要查依据时可调用 search_knowledge 工具，但同一工具整个任务最多调用一次，检索后立即基于结果给出结论。",
        "输出要短、具体、可复核，引用知识时注明来源，不要介绍模型能力，不要用 Markdown 标题。",
    ])
    model = OpenAIChatModel(
        credential=OpenAICredential(api_key=MASTER_KEY, base_url=f"{GATEWAY}/v1"),
        model=MODEL,
        stream=True,
    )
    # 内置技能工具直接放行（真正的高危动作由 submit_for_review 写入企业复核队列，
    # 由人工复核页处理，而不是卡在运行时的交互确认上）
    state = AgentState(permission_context=PermissionContext(mode=PermissionMode.BYPASS))
    return Agent(
        name=agent_cfg.get("name", "assistant"),
        system_prompt=system_prompt,
        model=model,
        toolkit=Toolkit(tools=make_tools(agent_cfg)),
        state=state,
        react_config=ReActConfig(max_iters=4),
    )


# ---------------- SSE 输出（OpenAI chunk 风格，前端无需改） ----------------
def sse_chunk(text: str) -> str:
    return "data: " + json.dumps(
        {"choices": [{"delta": {"content": text}}]}, ensure_ascii=False
    ) + "\n\n"


async def stream_reply(agent_cfg: dict, user_text: str):
    agent = build_agent(agent_cfg)
    try:
        async for ev in agent.reply_stream(
            Msg(name="user", role="user", content=[{"type": "text", "text": user_text}])
        ):
            if isinstance(ev, TextBlockDeltaEvent) and ev.delta:
                yield sse_chunk(ev.delta)
            elif isinstance(ev, ToolCallStartEvent):
                label = {"search_knowledge": "检索企业知识", "submit_for_review": "提交人工复核"}.get(
                    ev.tool_call_name, ev.tool_call_name)
                yield sse_chunk(f"\n【调用技能：{label}】\n")
            elif isinstance(ev, ToolResultEndEvent):
                yield sse_chunk("【技能执行完成】\n")
    except Exception as exc:  # 上游/网关错误以可读文本回传
        yield sse_chunk(f"\n[运行时错误] {exc}")
    yield "data: [DONE]\n\n"


class RunBody(BaseModel):
    agentId: str = ""
    task: str = ""
    message: str = ""
    outputText: str = ""


@app.get("/health")
def health():
    store = load_store()
    runtime_pkg = import_module(_runtime_pkg)
    return {
        "ok": True,
        "framework": "智能体运行时",
        "version": runtime_pkg.__version__,
        "model": MODEL,
        "gateway": GATEWAY,
        "agents": [a.get("id") for a in store.get("agents", [])],
        "knowledge": {"chunks": len(_kb["chunks"]), "embedding": EMB_MODEL},
    }


@app.on_event("startup")
async def _startup():
    kb_load()
    import asyncio
    asyncio.create_task(kb_seed_if_empty())


class IngestBody(BaseModel):
    domain: str = "通用"
    doc: str = "未命名文档"
    text: str = ""


class SearchBody(BaseModel):
    query: str = ""
    docs: list[str] | None = None
    top_k: int = 4


@app.post("/knowledge/ingest")
async def knowledge_ingest(body: IngestBody):
    if not body.text.strip():
        return JSONResponse({"error": {"message": "text 不能为空"}}, status_code=400)
    n = await kb_ingest(body.domain, body.doc, body.text)
    return {"ok": True, "chunks": n, "total": len(_kb["chunks"])}


@app.post("/knowledge/search")
async def knowledge_search(body: SearchBody):
    hits = await kb_search(body.query, allow_docs=body.docs, top_k=body.top_k)
    return {"ok": True, "hits": hits}


@app.get("/knowledge/stats")
def knowledge_stats():
    by_doc: dict = {}
    for c in _kb["chunks"]:
        key = c["doc"]
        by_doc.setdefault(key, {"domain": c["domain"], "chunks": 0, "updated": c["ts"]})
        by_doc[key]["chunks"] += 1
        by_doc[key]["updated"] = max(by_doc[key]["updated"], c["ts"])
    return {"ok": True, "total": len(_kb["chunks"]), "docs": by_doc, "embedding": EMB_MODEL}


@app.post("/run")
async def run(body: RunBody):
    cfg = find_agent(body.agentId)
    if not cfg:
        return JSONResponse({"error": {"message": f"助手不存在：{body.agentId}"}}, status_code=404)
    task = body.task.strip() or "请基于岗位上下文给出当前待办处理建议。"
    prompt = "\n".join([
        f"任务：{task}",
        "请输出四段：初步结论、依据与缺口、复核提醒、下一步。段名用中文加冒号。",
    ])
    return StreamingResponse(stream_reply(cfg, prompt), media_type="text/event-stream")


@app.post("/chat")
async def chat(body: RunBody):
    cfg = find_agent(body.agentId)
    if not cfg:
        return JSONResponse({"error": {"message": f"助手不存在：{body.agentId}"}}, status_code=404)
    prompt = "\n".join([
        f"当前任务输入：{body.task or '尚未输入'}",
        f"刚才试跑结果：{body.outputText or '尚未试跑'}",
        f"用户追问：{body.message}",
        "围绕处理依据、资料缺口、复核边界和下一步回答，控制在 160 字以内。",
    ])
    return StreamingResponse(stream_reply(cfg, prompt), media_type="text/event-stream")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=PORT)

