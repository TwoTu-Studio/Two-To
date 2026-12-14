# 后端开发指引

先读[仓库协作规则](../AGENTS.md)和[工程约定](../docs/development/工程约定.md)。FastAPI 采用模块化单体架构，业务和 Agent 在同一服务内运行。以下目录按实际功能创建。

## 代码放在哪里

```text
backend/
├── AGENTS.md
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

## 实现与验证

- 用 uv 管理环境与依赖，Python 模块、函数和字段用 `snake_case`，类名用 `PascalCase`。通过 Pydantic Settings 加载并校验配置。
- 异步访问 PostgreSQL 和 Redis。表结构改动随附 Alembic 迁移，测试使用隔离的数据。限流计数使用 Redis。
- 入口生成 `logId`，异常响应也沿用同一标识。日志第一项自动记录实际打日志的函数名，封装日志工具时检查调用层级。
- `modules/assistant/` 处理助手业务规则，`agents/` 处理模型调用与工具。流式输出使用 SSE，测试使用模拟模型。
- 工程就绪后用 Ruff 和 pytest 检查改动。涉及接口时验证状态码、JSON 字段、错误分支、日志前缀和 OpenAPI 生成结果。
