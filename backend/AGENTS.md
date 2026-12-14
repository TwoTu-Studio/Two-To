# 后端协作规则

适用于 `backend/`。遵循[根协作规则](../AGENTS.md)，分层职责见[后端 README](README.md)，接口和日志规范见[工程约定](../docs/development/工程约定.md)。

- 用 uv 管理依赖。模块、函数和字段用 `snake_case`，类名用 `PascalCase`。按业务划分模块，分别处理路由、业务规则和数据访问。
- 业务接口使用 `POST /api/v1/{模块}/{操作}`，参数放 JSON 请求体。GET 仅限无业务参数的基础接口。用 Pydantic 别名转换小驼峰字段。常规响应包含 `code`、`message`、`data`、`logId`，成功码为字符串 `"00000"`。
- 每条日志以实际打日志的函数名开头。入口生成 `logId`，同一请求的各层日志及正常、异常响应共用该值。
- 异步访问 PostgreSQL、Redis。表结构变更附 Alembic 迁移。测试使用隔离数据和模拟模型。
- 按改动运行 Ruff 和 pytest，验证异常响应、日志和接口契约。变更 OpenAPI 时同步前端客户端，说明未执行的检查及原因。
