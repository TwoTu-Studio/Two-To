# Two-To

Two-To 是一个围绕宠物档案、日常照护和成长记录的 Web 项目。当前版本提供可独立启动的 React 和 FastAPI 工程，尚未实现业务功能。

## 本机启动

准备 Node.js 24、npm 和 uv。以下两组命令分别在仓库根目录的两个终端中运行。首次运行时，uv 会按需下载 Python 3.13。

**前端**

```sh
cd frontend
npm ci
npm run dev
```

打开 [前端入口](http://127.0.0.1:5173/) 会自动检查后端连接。若后端尚未启动，启动后点击「重试」即可。

**后端**

```sh
cd backend
uv sync --locked
uv run --locked uvicorn app.main:app --reload
```

打开 [FastAPI 文档](http://127.0.0.1:8000/docs) 或 [OpenAPI 描述](http://127.0.0.1:8000/openapi.json)。可以直接访问[健康检查接口](http://127.0.0.1:8000/api/v1/system/health) 查看 JSON。

只验证首页和健康检查时，可以使用默认配置，无需数据库或模型密钥。需要数据读写时，按[后端本机数据服务说明](backend/README.md#本机数据服务)配置 PostgreSQL 17 和 Redis 8。日常开发只需在对应目录运行启动命令，按 Ctrl+C 停止服务。

## 验证连接

前端通过 Vite 代理请求 `GET /api/v1/system/health`。连接正常时，页面显示服务名、服务器时间、响应码 `00000` 和日志 ID。点击「重新检查」会发起一次新请求，页面的日志 ID 应与后端同一次请求的 `[health]` 日志一致。该检查只验证浏览器到 FastAPI 的往返，不检查 PostgreSQL 或 Redis。

打开[数据服务连接检查](http://127.0.0.1:8000/api/v1/system/check-dependencies)可以分别查看 `data.postgresql` 和 `data.redis`。两项均为 `ok` 时表示后端能够访问两个服务。若某项为 `unavailable`，先检查对应进程和 `backend/.env` 中的连接地址。

## 从这里开始

| 想了解什么 | 从哪里读起 |
| --- | --- |
| 项目面向谁，包含哪些业务 | [产品愿景与整体架构](docs/product/产品愿景与整体架构设计.md) |
| 技术栈和部署方向 | [技术选型](docs/technical/技术选型.md) |
| 目录、运行环境、字段、接口、错误码和日志 | [工程约定](docs/development/工程约定.md) |
| 前端和后端文件放在哪里 | [前端开发指引](frontend/README.md) · [后端开发指引](backend/README.md) |
| 新会话如何接手，分支如何命名 | [仓库协作规则](AGENTS.md) |
| Git 提交如何分类与自动编号 | [Git 提交规范](AGENTS.md#提交规范) |

## 工程初始化

- [x] 搭建 React 和 FastAPI 工程，锁定依赖版本，提供本机配置示例。
- [x] 验证前端构建、入口渲染、开发代理、后端启动与基础测试。
- [x] 实现健康检查、统一响应和日志，通过 OpenAPI 生成类型并接入 TypeScript 客户端，验证正常、异常和重试场景。
- [x] 接入本机 PostgreSQL 和 Redis，验证迁移、事务提交与回滚、Redis 读写与过期。
- [ ] 在有明确调用频率要求的接口接入 Redis 共享限流并验证。
- [ ] 用模拟模型验证 SSE 消息流，确保没有真实模型密钥也能运行测试。
- [ ] 将代码检查、单元测试、端到端测试和构建接入持续集成。

开发环境使用本机服务，不依赖 Docker。
