# Two-To 后端

后端使用 Python 3.13 和 FastAPI，采用模块化单体架构。已接入异步 PostgreSQL 和 Redis，提供健康检查、依赖检查、统一响应和请求日志。尚未创建业务表。

[项目进度](../README.md#工程初始化) · [后端协作规则](AGENTS.md)

## 启动与验证

安装 uv 后，在 `backend/` 中执行以下命令。

```sh
uv sync --locked
uv run --locked uvicorn app.main:app --reload
```

默认监听 `127.0.0.1:8000`。打开 [Swagger UI](http://127.0.0.1:8000/docs) 或 [OpenAPI JSON](http://127.0.0.1:8000/openapi.json) 查看接口。通过 [GET /api/v1/system/health](http://127.0.0.1:8000/api/v1/system/health) 检查连接，根路径和未注册路径返回 404。

连接池在 FastAPI 启动时创建，首次使用时连接，退出时释放。缺少数据服务时仍可启动应用并访问健康检查。若要自定义文档标题，在 `.env` 中设置 `TWO_TO_APP_NAME` 后重启。

健康检查返回 `data.status`、`data.serviceName` 和 UTC 时间 `data.serverTime`。每次请求生成独立的 `logId`，它同时出现在响应体、`X-Log-Id` 响应头及应用日志里。修改接口后，在 `frontend/` 运行 `npm run api:generate` 同步类型。

```sh
uv run --locked ruff check
uv run --locked ruff format --check
uv run --locked pytest -q
```

## 本机数据服务

已有配置时，直接打开[连接检查](http://127.0.0.1:8000/api/v1/system/check-dependencies)。两个字段均为 `ok` 即可使用。若 PostgreSQL 尚未启动，在 macOS 运行 `brew services run postgresql@17`。Redis 使用本机 8.x 实例，可用 `redis-cli ping` 检查。

### 首次配置

以下命令只用于新环境。已有数据库或配置文件时保留原配置。用 Homebrew 安装 PostgreSQL 17，在新实例的 `pg_hba.conf` 中将本机套接字认证设为 `peer`、回环 TCP 认证设为 `scram-sha-256`。管理员使用系统账户通过套接字管理本机实例。

```sh
brew install postgresql@17
export PATH="$(brew --prefix postgresql@17)/bin:$PATH"
# 检查 $(brew --prefix)/var/postgresql@17/pg_hba.conf 后启动
brew services run postgresql@17
createuser -P two_to_app
createdb -O two_to_app two_to
createuser -P two_to_test
createdb -O two_to_test two_to_test
psql -d postgres -c 'REVOKE ALL ON DATABASE two_to FROM PUBLIC'
psql -d postgres -c 'REVOKE ALL ON DATABASE two_to_test FROM PUBLIC'
```

按下表在 `backend/` 下创建本机配置。将 `CHANGE_ME` 换成各自的密码，密码里的特殊字符需要 URL 编码。两份配置均已加入 Git 忽略规则，建议用 `chmod 600 .env .env.test` 限制读取权限。

| 文件 | 模板 | PostgreSQL 库和账号 | Redis 库 |
| --- | --- | --- | --- |
| `.env` | [.env.example](.env.example) | `two_to` · `two_to_app` | 1 |
| `.env.test` | [.env.test.example](.env.test.example) | `two_to_test` · `two_to_test` | 15 |

应用和 Alembic 共用 `TWO_TO_DATABASE_URL`，Redis 使用 `TWO_TO_REDIS_URL`。环境变量优先于 `.env`。配置变更后重启后端。首次使用或拉取新迁移后，在 `backend/` 运行以下命令。

```sh
uv run --locked alembic upgrade head
uv run --locked alembic current
uv run --locked alembic check
```

基线 `0001` 只记录迁移版本。新增 ORM 模型时继承 `app.db.base.Base`，并在 `migrations/env.py` 导入对应模型模块。执行 `uv run --locked alembic revision --autogenerate -m "变更说明"`，检查升级和回退逻辑后再执行迁移。应用启动不会自动修改表结构。

### 开发与测试

路由通过 `Depends(get_session)` 获取请求独享的异步会话。服务层用 `async with session.begin():` 包裹一次完整的写入操作，正常退出时提交，异常时回滚。使用 `Depends(get_redis)` 获取应用共享的异步 Redis 客户端。项目键以 `two_to:` 开头。

默认测试不访问本地数据服务。配置好 `.env.test` 后运行完整测试。

```sh
TWO_TO_RUN_INTEGRATION=1 uv run --locked pytest -q -W error
```

集成测试只允许访问 `127.0.0.1` 上的 `two_to_test` 和 Redis 15 号库，忽略进程中的开发连接地址。数据库读写与回滚使用连接级临时表，Redis 测试使用带唯一后缀和过期时间的 `two_to:test:` 键，不清空已有数据。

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
├── migrations/           Alembic 迁移环境和版本脚本
├── tests/                接口、业务和数据访问测试
├── alembic.ini           Alembic 路径配置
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

Uvicorn 运行 FastAPI，Pydantic Settings 加载并校验配置。SQLAlchemy 配合 asyncpg 访问 PostgreSQL 17，redis-py 异步访问 Redis 8。助手业务放入 `modules/assistant/`，模型调用和工具放入 `agents/`，SSE 传输流式事件。

Ruff 检查代码，pytest 验证应用配置、OpenAPI、路由前缀、健康检查、日志关联与错误响应。新增业务测试时隔离数据库和 Redis，助手调用使用模拟模型。环境和接口示例见[工程约定](../docs/development/工程约定.md)。
