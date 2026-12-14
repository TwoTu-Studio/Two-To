# 前端开发指引

先读[仓库协作规则](../AGENTS.md)和[工程约定](../docs/development/工程约定.md)。以下是 React + TypeScript 工程的目标结构，按功能落地时创建文件。

## 代码放在哪里

```text
frontend/
├── AGENTS.md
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

## 实现与验证

- 使用 npm 和 Vite，开启 TypeScript 严格检查。组件和类型用 `PascalCase`，变量及函数用 `camelCase`，Hook 以 `use` 开头。
- 使用 Tailwind CSS、shadcn/ui 和 Lucide React。颜色、字号、间距和圆角统一使用设计变量，检查手机和桌面的布局。
- 用 TanStack Query 组织请求与缓存。接口类型由后端 OpenAPI 生成，改动契约后重新生成。生成文件和业务调用分开放置。
- 常规业务使用 POST 和 JSON 请求体。判断成功时同时检查 HTTP 状态和字符串 `code === "00000"`。出错时提示可读的 `message`，保留 `logId` 供排查。SSE 按事件流处理。
- 覆盖加载、空数据、失败和恢复场景。工程就绪后，用 Vitest 验证逻辑，用 Playwright 验证关键流程，同时执行类型检查和生产构建。
