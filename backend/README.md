# Two-To 后端

后端计划采用 FastAPI 模块化单体架构，业务和 Agent 在同一服务内运行。当前仅有文档，服务和启动命令尚未初始化。准备本机 Python 3.13、uv、PostgreSQL 17 和 Redis 8，环境与接口示例见[工程约定](../docs/development/工程约定.md)。

[项目进度](../README.md#工程初始化) · [后端协作规则](AGENTS.md)

## 目标目录

```text
backend/
├── AGENTS.md             后端协作规则
├── README.md             后端开发说明
├── app/
│   ├── main.py           创建应用，管理启动和关闭
│   ├── api/              挂载版本路由，提供接口依赖
│   ├── core/             配置、日志、异常、安全
│   ├── db/               连接池、会话与事务管理
│   ├── infrastructure/   Redis、存储和外部服务客户端
│   ├── modules/          按业务划分的模块
│   ├── agents/           Pydantic AI、工具与模型适配
│   ├── common/           跨模块共用的响应模型、分页等
│   └── utils/            无业务依赖的通用工具
├── migrations/           Alembic 迁移
├── tests/                接口、业务和数据访问测试
├── alembic.ini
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

Uvicorn 运行 FastAPI，Pydantic Settings 加载并校验配置。PostgreSQL 持久化业务数据，Redis 提供共享限流。`modules/assistant/` 负责助手业务规则，`agents/` 负责模型调用和工具，SSE 传输流式事件。

Ruff 检查代码，pytest 覆盖接口、业务和数据访问。测试环境隔离数据库和 Redis，使用模拟模型即可验证助手调用。
