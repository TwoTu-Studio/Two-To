# Two-To

Two-To 帮助准备养宠的人了解适合自己的猫狗品种，也让已经养宠的人记录相处的日子。当前版本支持养宠测评、邮箱注册和登录、宠物建档、文字日记、时光轴和往年同日回顾。

## 本机启动

准备 Node.js 24、npm 和 uv。以下两组命令分别在仓库根目录的两个终端中运行。首次运行时，uv 会按需下载 Python 3.13。

**前端**

```sh
cd frontend
npm ci
npm run dev
```

打开[首页](http://127.0.0.1:5173/)，按自己的情况选择入口。

- **我还没养宠**　免登录完成 [8 道测评题](http://127.0.0.1:5173/match)，查看推荐的种类、品种、匹配依据和待办事项。可以修改回答、切换品种或选定意向。进度和意向只保留在当前标签页。选定意向不会创建档案。
- **我已经养宠**　注册或登录后直接建档。若从报告进入，可把意向品种带入表单，再按实际情况修改。
- **体验奶糖的空间**　打开[示例空间](http://127.0.0.1:5173/demo)，免注册试写日记、切换时光轴和拖动照片对比。刷新或离开后示例会恢复原样。

**后端**

```sh
cd backend
uv sync --locked
uv run --locked uvicorn app.main:app --reload
```

打开 [FastAPI 文档](http://127.0.0.1:8000/docs) 或 [OpenAPI 描述](http://127.0.0.1:8000/openapi.json)。可以直接访问[健康检查接口](http://127.0.0.1:8000/api/v1/system/health) 查看 JSON。

注册和登录需要 PostgreSQL 17 与 Redis 8。按[后端本机数据服务说明](backend/README.md#本机数据服务)完成配置后，首次使用或拉取新迁移时在 `backend/` 运行 `uv run --locked alembic upgrade head`。养宠测评、示例空间和健康检查不要求数据库或模型密钥。

从[注册页](http://127.0.0.1:5173/register)创建账号后，未建档时可在[个人空间](http://127.0.0.1:5173/app)选择测评或建档。建档需要名字和种类，品种、到家日期选填。已有档案的用户[登录](http://127.0.0.1:5173/login)后直接进入宠物空间。当前每个账号支持一只宠物，个人空间保存文字日记，照片对比仅供示例体验。

## 验证连接

[前端连接检查页](http://127.0.0.1:5173/system/health)通过 Vite 代理请求 `GET /api/v1/system/health`。连接正常时，页面显示服务名、服务器时间、响应码 `00000` 和日志 ID。点击「重新检查」会发起一次新请求，页面的日志 ID 应与后端同一次请求的 `[health]` 日志一致。该检查只验证浏览器到 FastAPI 的往返，不检查 PostgreSQL 或 Redis。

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
| 推送后如何查看自动检查结果 | [持续集成](#持续集成) |

## 工程初始化

- [x] 搭建 React 和 FastAPI 工程，锁定依赖版本，提供本机配置示例。
- [x] 验证前端构建、入口渲染、开发代理、后端启动与基础测试。
- [x] 实现健康检查、统一响应和日志，通过 OpenAPI 生成类型并接入 TypeScript 客户端，验证正常、异常和重试场景。
- [x] 接入本机 PostgreSQL 和 Redis，验证迁移、事务提交与回滚、Redis 读写与过期。
- [x] 将代码检查、接口类型校验、测试和构建接入 GitHub Actions。

## 持续集成

推送分支或新建、更新拉取请求时，[CI 工作流](.github/workflows/ci.yml)会自动运行。打开 [GitHub Actions](https://github.com/TwoTu-Studio/Two-To/actions)，按分支和提交号找到本次运行。两项任务并行执行，点开失败的步骤可以查看日志。

| 任务 | 检查内容 |
| --- | --- |
| 后端检查与数据服务测试 | Ruff 代码与格式检查、Alembic 迁移与模型一致性、pytest 单元测试和数据库集成测试 |
| 前端构建与端到端测试 | ESLint、Prettier、OpenAPI 类型同步、Vitest、TypeScript、Vite 构建和 Playwright 桌面及手机端联调 |

云端使用临时 PostgreSQL 17 和 Redis 8。测试配置只在运行期间生成，无需上传本机 `.env` 或 `.env.test`。本机开发仍不依赖 Docker。工作流只做检查，不会自动合并或部署。

如果接口类型检查失败，在 `frontend/` 运行 `npm run api:generate`，核对并提交 `src/api/schema.d.ts` 的变更。其他步骤的本机复现命令见[前端指引](frontend/README.md)和[后端指引](backend/README.md)。

## 基础功能

- [x] 支持养宠前的猫狗匹配测评、意向选择和已养宠直接建档，验证从游客测评到登录后保存实际品种的流程。
- [x] 接入邮箱注册和登录、会话恢复、退出及 Redis 共享限流。
- [x] 支持单宠物档案、文字日记、时光轴与往年同日查询，在桌面端和手机端验证。

## 后续功能分支

- [ ] 用模拟模型验证 SSE 消息流，确保没有真实模型密钥也能运行测试。
