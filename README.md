# Tashan Demo Console

他山演示中台是一个 Windows 本机可运行的企业 AI 工作台演示原型，聚焦模型调度、数字员工、虚拟工位、数据管理、人工复核和系统设置的串联体验。

## Local run

```powershell
powershell -ExecutionPolicy Bypass -File .\启动他山平台.ps1
```

默认入口：

- 工作台：http://127.0.0.1:8090/app/index.html
- 模型管理中台代理：http://127.0.0.1:8090/app/model-routing.html
- 数据管理：http://127.0.0.1:8090/app/workflows.html

## Preflight

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\演示前自检.ps1
```

自检覆盖端口、健康接口、Skill 接入链路、核心页面 smoke test 和截图输出。

## Repository hygiene

本仓库不提交本地密钥、日志、历史交付 zip、录屏、大型开源源码缓存、过程调研文档和运行期数据库。真实密钥应写入本机 `data/*.key` 或环境变量，并由 `.gitignore` 排除。

