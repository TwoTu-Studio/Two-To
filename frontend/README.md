# Two-To 前端

前端使用 React、TypeScript 和 Vite，已接入 React Router、TanStack Query 和 Tailwind CSS。根路由展示后端连接状态，点击「重新检查」可以查看本次响应。

[项目进度](../README.md#工程初始化) · [前端协作规则](AGENTS.md)

## 启动与验证

使用 Node.js 24 和 npm。以下命令在 `frontend/` 中执行，使用 nvm 时可通过 `nvm use` 读取 `.nvmrc`。

```sh
npm ci
npm run dev
```

默认地址为 [http://127.0.0.1:5173](http://127.0.0.1:5173/)。开发服务器将 `/api` 请求转发到 `http://127.0.0.1:8000`，保留原始路径。需要调整后端地址时，参考 [.env.example](.env.example) 在 `.env.local` 设置 `API_PROXY_TARGET`，重启 Vite 后生效。

| 命令 | 用途 |
| --- | --- |
| `npm run lint` | ESLint 检查 |
| `npm run format:check` | 检查格式，`npm run format` 可自动修正 |
| `npm run typecheck` | TypeScript 严格类型检查 |
| `npm test` | Vitest 路由渲染测试 |
| `npm run build` | 类型检查和生产构建，输出至 `dist/` |
| `npm run api:generate` | 用 uv 加载本地 FastAPI 应用，从 OpenAPI 生成类型，无需启动服务 |
| `npm run test:e2e` | Playwright 自动启动独立的 Vite（5174）和 FastAPI（8001），验证桌面和手机视口 |

生成接口类型及端到端测试需要 uv。首次执行浏览器测试时运行 `npx playwright install chromium --only-shell` 安装无头浏览器。正常场景从真实后端读取数据，异常场景在浏览器中模拟断连、业务失败和响应缺失。

## 目录结构

```text
frontend/
├── AGENTS.md             前端协作规则
├── README.md             前端开发说明
├── public/               需要静态公开资源时创建
├── src/
│   ├── api/              OpenAPI 生成类型和请求客户端
│   ├── assets/           参与构建的图片、字体等资源
│   ├── components/       跨业务共用组件，ui/ 放基础组件
│   ├── features/         按业务组织的组件、请求和逻辑
│   ├── hooks/            共享 Hooks
│   ├── layouts/          页面布局
│   ├── pages/            页面入口，组合业务模块
│   ├── routes/           React Router 路由定义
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

React Router 匹配页面，页面组合业务模块。`src/features/system/` 通过 TanStack Query 调用 `src/api/client.ts` 的 openapi-fetch 客户端。接口变化后执行 `npm run api:generate` 更新 `src/api/schema.d.ts`，生成文件随代码提交。

连接检查会等待最多 5 秒，成功时将后端 UTC 时间按浏览器本地时区显示。请求失败时隐藏旧结果，提供重试入口。前端生产构建使用相对路径 `/api`，部署时需要为该路径配置同源转发。

当前使用 Tailwind CSS 和 Lucide React，首批交互组件落地时再按需引入 shadcn/ui。环境版本及接口示例见[工程约定](../docs/development/工程约定.md)。
