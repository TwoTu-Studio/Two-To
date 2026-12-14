# Two-To 后端

后端使用 Python 3.13 和 FastAPI，采用模块化单体架构。当前提供环境设置、健康检查、统一响应和请求日志。数据库和 Agent 仅预留包结构。

[项目进度](../README.md#工程初始化) · [后端协作规则](AGENTS.md)

## 启动与验证

安装 uv 后，在 `backend/` 中执行以下命令。

```sh
uv sync --locked
uv run --locked uvicorn app.main:app --reload
```

默认监听 `127.0.0.1:8000`。打开 [Swagger UI](http://127.0.0.1:8000/docs) 或 [OpenAPI JSON](http://127.0.0.1:8000/openapi.json) 查看接口。通过 [GET /api/v1/system/health](http://127.0.0.1:8000/api/v1/system/health) 检查连接，根路径和未注册路径返回 404。

默认配置无需外部服务。若要自定义文档标题，参考 [.env.example](.env.example) 在 `.env` 中设置 `TWO_TO_APP_NAME` 后重启。

健康检查返回 `data.status`、`data.serviceName` 和 UTC 时间 `data.serverTime`。每次请求生成独立的 `logId`，它同时出现在响应体、`X-Log-Id` 响应头及应用日志里。修改接口后，在 `frontend/` 运行 `npm run api:generate` 同步类型。

```sh
uv run --locked ruff check
uv run --locked ruff format --check
uv run --locked pytest -q
```

## 目录结构

```text
backend/
├── AGENTS.md             后端协作规则
├── README.md             后端开发说明
├── app/
│   ├── main.py           创建应用，管理启动和关闭
│   ├── api/v1/           挂载版本路由
│   ├── core/             配置、日志、异常、安全
│   ├── db/               连接池、会话与事务管理
│   ├── infrastructure/   Redis、存储和外部服务客户端
│   ├── modules/          按业务划分的模块
│   ├── agents/           Pydantic AI、工具与模型适配
│   ├── common/           跨模块共用的响应模型、分页等
│   └── utils/            无业务依赖的通用工具
├── migrations/           接入 Alembic 时创建
├── tests/                接口、业务和数据访问测试
├── alembic.ini           接入 Alembic 时生成
├── pyproject.toml
└── uv.lock
```

## 模块内分工

以 `app/modules/pet/` 为例。可按需增设 `auth`、`user`、`growth`、`assistant` 等同级模块。

| 文件 | 职责 |
| --- | --- |
| `router.py` | 定义操作路径与 HTTP 接口，调用业务服务。由 `app/api/` 统一挂载。 |
| `schemas.py` | 定义 Pydantic 请求和响应模型，用别名完成 JSON 小驼峰与 Python 下划线字段转换。 |
| `service.py` | 处理权限、业务规则和事务边界，协调数据访问。 |
| `repository.py` | 通过 SQLAlchemy 会话查询和写入数据。 |
| `models.py` | 定义数据库实体与约束。 |
| `constants.py` | 存放模块常量和已分配的业务错误码。 |

例如，`POST /api/v1/pet/detail` 由路由接收 JSON 中的 `id`，服务层校验访问权限，数据访问层按条件查询。对外字段以 OpenAPI 为准。

## 运行与测试设计

Uvicorn 运行 FastAPI，Pydantic Settings 加载并校验配置。未来接入数据层时使用本机 PostgreSQL 17 和 Redis 8。助手业务放入 `modules/assistant/`，模型调用和工具放入 `agents/`，SSE 传输流式事件。

Ruff 检查代码，pytest 验证应用配置、OpenAPI、路由前缀、健康检查、日志关联与错误响应。新增业务测试时隔离数据库和 Redis，助手调用使用模拟模型。环境和接口示例见[工程约定](../docs/development/工程约定.md)。
