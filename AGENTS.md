# Two-To 协作规则

## 分支命名

- 所有新建分支都采用 `<类型>/<简短描述>` 格式，前缀按开发任务的类型选择。
- 禁止使用 `codex/` 等工具名、助手名或个人名称作为分支前缀。即使工具默认添加此类前缀，也要在创建分支时显式指定符合本规则的名称。

| 任务类型 | 常用前缀 | 示例 |
| --- | --- | --- |
| 新功能 | `feature/` | `feature/pet-profile` |
| 缺陷修复 | `fix/` | `fix/login-redirect` |
| 线上紧急修复 | `hotfix/` | `hotfix/session-expiry` |
| 代码重构 | `refactor/` | `refactor/auth-service` |
| 工程初始化与日常维护 | `chore/` | `chore/fullstack-bootstrap` |
| 文档 | `docs/` | `docs/local-setup` |
| 测试 | `test/` | `test/api-health` |
| 版本发布 | `release/` | `release/1.0.0` |
