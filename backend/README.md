# Two-To 后端

后端使用 Python 3.13 和 FastAPI，采用模块化单体架构。PostgreSQL 保存账号、宠物档案和文字日记。Redis 保存有过期时间的登录会话、注册与登录验证状态和限流计数。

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

## 注册与登录投递配置

用户名注册不依赖消息投递。绑定邮箱或手机使用独立用途的验证码，原短信注册模板不会用于绑定。请配置并审核绑定模板后再启用真实短信。

在 `.env` 按需填写[配置模板](.env.example)并重启后端。两种方式独立启用，未配置的渠道直接返回 `11010`。密码登录独立于投递渠道。认证流程、请求示例和恢复规则见[注册与登录接口联调](../docs/development/注册接口与联调.md)及[找回密码](../docs/development/注册接口与联调.md#找回密码)。

| 渠道 | 必要设置 |
| --- | --- |
| 邮件 | `TWO_TO_SMTP_HOST`、`TWO_TO_SMTP_PORT`（默认 465，隐式 TLS）、`TWO_TO_SMTP_USER`、`TWO_TO_SMTP_PASSWORD` 和 `TWO_TO_SMTP_FROM`。密码使用服务商提供的 SMTP 凭据，绑定、登录、找回密码与密码重置安全通知共用此配置，邮件主题和正文区分用途 |
| 中国大陆短信 | `TWO_TO_SMS_SECRET_ID`、`TWO_TO_SMS_SECRET_KEY`、`TWO_TO_SMS_APP_ID`、`TWO_TO_SMS_SIGN_NAME`。绑定模板为 `TWO_TO_SMS_BIND_TEMPLATE_ID`，登录模板为 `TWO_TO_SMS_LOGIN_TEMPLATE_ID`，找回密码模板为 `TWO_TO_SMS_RESET_TEMPLATE_ID`，按用途独立启用。使用[腾讯云短信接口](https://cloud.tencent.com/document/product/382/55981)，签名和模板需已审核。模板只含一个六位验证码变量，有效期文案为 5 分钟 |
| 密码重置短信通知 | 复用短信渠道凭据、签名及配额，单独设置 `TWO_TO_SMS_RESET_NOTICE_TEMPLATE_ID`。使用已审核的安全通知模板，唯一参数为北京时间 `YYYY-MM-DD HH:mm`。文案需说明密码已重置、所有设备需重新登录，提醒非本人操作时立即找回密码并检查手机号安全 |

`TWO_TO_SMS_DAILY_LIMIT` 默认为 0，启用前设置可接受的正整数条数。邮件对应 `TWO_TO_EMAIL_DAILY_LIMIT`，默认 1000。绑定、登录和找回密码共享渠道、接收方和 IP 的发码额度。渠道按 24 小时窗口计数，拼图通过且额度预占成功时计入，包含未绑定联系方式的登录发码申请。密码重置成功后，通过本次找回渠道发送一条安全通知。登录后主动改密则通知每个已验证的联系方式。通知计入渠道总量。通知投递失败时只记录告警，已更新的密码继续生效。另在服务商设置支出告警。协议和隐私政策共用发布版本 `TWO_TO_AGREEMENT_VERSION`，默认 `v1`，更新文案时同步更新版本。

本机集成测试通过测试夹具接收验证码，模拟邮件与短信投递，在 Redis 测试库和数据库事务中执行完整请求。生产接口不会返回验证码、拼图答案或开发万能码。准备测试库后可单独运行注册、登录和找回密码测试。

```sh
TWO_TO_RUN_INTEGRATION=1 uv run --locked pytest -q -W error tests/test_registration.py tests/test_registration_integration.py tests/test_binding_integration.py tests/test_login_integration.py tests/test_password_reset.py tests/test_password_reset_integration.py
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

基线 `0001` 只记录迁移版本。`0002` 创建 `user_account`、`pet_profile` 和 `diary_entry` 三张表。迁移 `0003` 为 `pet_profile` 添加可空的 `breed` 字段，旧档案的品种保留为空。迁移 `0004` 支持仅有手机号的账号，记录验证时间及协议确认，旧邮箱账号的验证时间保持为空。存在手机号账号时禁止直接回退至 `0003`。迁移 `0005` 在 `user_account` 增加可空的 `credential_version`。首次重置前兼容旧登录会话，成功重置时原子更新密码哈希与凭据版本。上线前先升级表结构，所有 API 实例都应支持版本校验后再开放重置入口。已有重置记录时迁移脚本会拒绝直接回退，以免旧会话恢复有效。

迁移 `0006` 添加唯一用户名，允许邮箱和手机号同时为空，但账号至少保留一种登录标识。历史账号的用户名留空，原有 ID 和联系方式不变。用户名按小写保存，3 至 32 位，以英文字母开头，后续可用英文字母、数字或下划线。已设置用户名后会拒绝直接回退。

新增 ORM 模型时继承 `app.db.base.Base`，并在 `migrations/env.py` 导入对应模型模块。执行 `uv run --locked alembic revision --autogenerate -m "变更说明"`，检查升级和回退逻辑后再执行迁移。应用启动不会自动修改表结构。

### 账号注销清理

迁移 `0009` 新增可空的 `user_account.deletion_at` 和待注销索引，已有账号保持正常。有待注销记录时禁止回退。先应用迁移，待所有后端实例都支持注销状态后再开放前端入口。

按上面的启动命令运行 `app.main:app` 时，进程启动后立即检查到期记录，之后每分钟检查一次。每批锁定最多 100 个到期账号，跳过其他进程已锁定的行。日记、档案和账号在同一事务中删除，个人资料随账号级联删除。失败时整批回滚，记录错误并在下一轮重试。服务停机期间到期的记录在重启后补清。

登录、找回和撤销按数据库时间判断是否到期。注册、补设用户名或验证后绑定联系方式时，会在同一事务中清理占用该标识的到期账号，无需等待定时检查。隔离测试通过 `create_app()` 创建实例，默认关闭独立清理任务，清理测试在可回滚的测试事务内运行。

### 开发与测试

路由通过 `Depends(get_session)` 获取请求独享的异步会话。服务层用 `async with session.begin():` 包裹一次完整的写入操作，正常退出时提交，异常时回滚。使用 `Depends(get_redis)` 获取应用共享的异步 Redis 客户端。项目键以 `two_to:` 开头。

默认测试不访问本地数据服务。集成测试使用单独的 `.env.test`。先确认其中的数据库地址指向本机 `two_to_test`，再执行迁移和完整测试。

```sh
env -u TWO_TO_DATABASE_URL uv run --locked --env-file .env.test alembic upgrade head
env -u TWO_TO_DATABASE_URL uv run --locked --env-file .env.test alembic check
TWO_TO_RUN_INTEGRATION=1 uv run --locked pytest -q -W error
```

集成测试只允许访问 `127.0.0.1` 上的 `two_to_test` 和 Redis 15 号库，忽略进程中的开发连接地址。基础读写测试使用连接级临时表。账号、档案和日记测试使用独立外层事务，结束时回滚。Redis 测试使用随机标识和过期时间，不清空已有数据。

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

`app/modules/auth/` 管理邮箱和中国大陆手机号账号、绑定、登录、找回密码及会话，`profile/` 管理本人的可选个人资料，`region/` 提供[本地地区选项及层级校验](../docs/development/个人资料与地区.md)，`pet/` 管理归属当前账号的档案，`growth/` 负责日记和往年同日查询。

| 文件 | 职责 |
| --- | --- |
| `router.py` | 定义操作路径与 HTTP 接口，调用业务服务。由 `app/api/` 统一挂载。 |
| `schemas.py` | 定义 Pydantic 请求和响应模型，用别名完成 JSON 小驼峰与 Python 下划线字段转换。 |
| `service.py` | 处理权限、业务规则和事务边界，协调数据访问。 |
| `repository.py` | 通过 SQLAlchemy 会话查询和写入数据。 |
| `models.py` | 定义数据库实体与约束。 |
| `constants.py` | 存放模块常量和已分配的业务错误码。 |

例如，`POST /api/v1/pet/detail` 从会话取得当前账号，按账号查询唯一的宠物档案。日记读写会验证 `petId` 是否属于当前账号。对外字段以 OpenAPI 为准。

## 运行与测试设计

Uvicorn 运行 FastAPI，Pydantic Settings 加载并校验配置。SQLAlchemy 配合 asyncpg 访问 PostgreSQL 17，redis-py 异步访问 Redis 8。助手业务放入 `modules/assistant/`，模型调用和工具放入 `agents/`，SSE 传输流式事件。

Ruff 检查代码，pytest 验证应用配置、OpenAPI、路由前缀、健康检查、日志关联与错误响应。新增业务测试时隔离数据库和 Redis，助手调用使用模拟模型。环境和接口示例见[工程约定](../docs/development/工程约定.md)。
