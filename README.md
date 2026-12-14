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

打开 [前端入口](http://127.0.0.1:5173/) 可以看到 Two-To 标识。

**后端**

```sh
cd backend
uv sync --locked
uv run --locked uvicorn app.main:app --reload
```

打开 [FastAPI 文档](http://127.0.0.1:8000/docs) 或 [OpenAPI 描述](http://127.0.0.1:8000/openapi.json)。当前接口列表为空，直接请求后端根路径会返回 404。

两端均可使用默认配置，无需创建 `.env`、启动数据库或配置模型密钥。日常开发只需在对应目录运行启动命令，按 Ctrl+C 停止服务。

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
- [ ] 连接本机 PostgreSQL 和 Redis，验证数据库迁移、读写和限流。
- [ ] 实现健康检查、统一响应和日志，生成 TypeScript 客户端，联调正常及异常场景。
- [ ] 用模拟模型验证 SSE 消息流，确保没有真实模型密钥也能运行测试。
- [ ] 将代码检查、单元测试、端到端测试和构建接入持续集成。

数据层接入时使用本机 PostgreSQL 17 和 Redis 8。开发环境不依赖 Docker。
