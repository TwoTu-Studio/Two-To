# Two-To 前端

前端计划采用 React、TypeScript 和 Vite。当前仅有文档，应用和启动命令尚未初始化。准备本机 Node.js 24 和 npm，环境版本及接口示例见[工程约定](../docs/development/工程约定.md)。

[项目进度](../README.md#工程初始化) · [前端协作规则](AGENTS.md)

## 目标目录

```text
frontend/
├── AGENTS.md             前端协作规则
├── README.md             前端开发说明
├── public/               静态公开资源
├── src/
│   ├── api/              请求封装、基于 OpenAPI 生成的客户端
│   ├── assets/           参与构建的图片、字体等资源
│   ├── components/       跨业务共用组件，ui/ 放基础组件
│   ├── features/         按业务组织的组件、请求和逻辑
│   ├── hooks/            共享 Hooks
│   ├── layouts/          页面布局
│   ├── pages/            页面入口，组合业务模块
│   ├── routes/           React Router 路由和懒加载
│   ├── styles/           全局样式及设计变量
│   ├── types/            跨模块共用类型
│   ├── utils/            通用工具函数
│   └── main.tsx          应用入口
├── tests/                前端测试
├── package.json
├── package-lock.json
├── tsconfig.json
└── vite.config.ts
```

例如，宠物档案表单放在 `features/pet/`，页面入口放在 `pages/`。表单专用的 Hook、接口调用和类型跟随模块。出现跨模块复用时再提取共享代码。账号、用户、成长记录和助手可分别使用 `auth`、`user`、`growth`、`assistant`。

## 从页面到接口

React Router 匹配页面，页面组合业务模块。模块通过 TanStack Query 管理请求和缓存，调用 `src/api/` 内基于 OpenAPI 生成的客户端。接口变更时，业务调用与生成代码分开维护。

页面使用 Tailwind CSS、shadcn/ui 和 Lucide React。全局设计变量管理颜色、字号、间距和圆角。Vitest 覆盖前端逻辑，Playwright 验证关键浏览器流程。
