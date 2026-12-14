# 前端协作规则

适用于 `frontend/`。遵循[根协作规则](../AGENTS.md)，目录职责见[前端 README](README.md)，接口约定见[工程约定](../docs/development/工程约定.md)。

- 使用 npm 和 TypeScript 严格模式。组件、类型用 `PascalCase`，变量和函数用 `camelCase`，Hook 以 `use` 开头。
- 业务代码放在对应的 `src/features/` 模块，页面负责组合，跨模块复用时再提取共享代码。
- 通过 TanStack Query 调用生成的客户端。契约变化时从 OpenAPI 重新生成，避免手改生成文件。常规业务用 POST 发送 JSON，处理成功时同时检查 HTTP 状态和 `code === "00000"`，出错保留 `logId`。SSE 单独处理。
- 复用设计变量，检查手机和桌面布局以及加载、空数据、失败与恢复状态。按改动验证类型、Vitest、Playwright 和构建，说明未执行的检查及原因。
