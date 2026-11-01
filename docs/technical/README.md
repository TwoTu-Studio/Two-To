# Two-To 技术文档索引

本目录用于沉淀 Two-To 的技术方案、工程架构、接口规范、部署说明和重要技术决策。

## 当前文档

- [技术选型与实施路线](技术选型与实施路线.md)：已确认技术方向，记录实施阶段与后续能力。
- [本地开发环境说明](本地开发环境说明.md)：Hello World 的安装、启动、构建和校验方式。
- [前端工程说明](../../frontend/README.md)
- [后端工程说明](../../backend/README.md)
- [接口 Proto 契约](../../backend/proto/README.md)

当前已实现前后端 Hello World 连通链路。业务功能、数据库和账号体系尚未实现。

## 技术原则

- Web 端优先，先保证核心体验闭环，再扩展小程序或 App。
- 前后端在一个 monorepo 中统一管理，方便早期联动开发。
- 请求参数和返回值使用 proto 统一定义，再分别生成前端、后端类型。
- 文档和代码同步提交，重要目录、分层、接口约定都需要在文档中留下记录。
- 后端按业务需要扩展 handler、service、repository，初始化阶段保持简单清晰。
- 前端采用 React + TypeScript + React Router Framework Mode（Vite）+ Tailwind CSS + TanStack Query，基础组件按 shadcn/ui 约定组织。
- 后端采用 Go + Gin + zap；GORM + MySQL 待持久化业务接入。

## 后续建议补充

- API 接口规范。
- 数据库表设计。
- 登录与账号体系设计。
- 部署与发布流程。
- 前后端联调规范。
