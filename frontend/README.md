# Two-To Web

React + TypeScript + React Router Framework Mode（Vite）前端。当前提供 Hello World 页面，通过真实 Gin 接口展示连接状态，支持加载、失败提示和手动重试。

## 启动与验证

需要 Node.js 22.22.0+（建议受维护的 LTS）和 npm。在根目录执行 `make install`，再分别在两个终端执行 `make dev-backend`、`make dev-frontend`，访问 <http://127.0.0.1:1202>。

```bash
npm run dev           # 开发服务，端口 1202
npm run typecheck     # 生成路由类型并检查 TypeScript
npm run format:check  # 格式检查
npm run build         # 静态构建，产物 build/client
npm run preview       # 本地预览，端口 1203，仍需运行后端
npm run test:e2e      # 构建后自动启动隔离的前后端并验证
```

首次浏览器测试需执行 `npx playwright install chromium`。测试覆盖桌面和移动视口的真实接口、刷新、加载、失败恢复及横向溢出；视口模拟不等同于移动真机验证。

## 目录与约定

- `src/app`：根页面、Query provider、路由注册。
- `src/routes`：路由页面。
- `src/shared/api`：接口调用；`generated` 类型由 proto 生成。
- `src/shared/ui`：按 shadcn/ui 约定组织的可定制基础组件，目前只有 Button。
- `src/shared/lib`：通用工具。
- `src/styles`：Tailwind CSS 与设计变量。
- `e2e`：用户操作验证。

`components.json` 已配置组件目录与别名，后续可按需引入 shadcn/ui 组件。Hello World 不需要复杂表单、动画或模拟接口，相关依赖在实际使用时再安装。

默认无需环境文件。开发与预览服务把 `/api` 代理到 `http://127.0.0.1:8060`；更换地址时复制 `.env.example` 为 `.env` 并修改 `TWO_TO_API_TARGET`。浏览器始终请求同源相对路径。

当前关闭运行时 SSR，只预渲染首页。构建不访问后端；页面在浏览器中请求问候语。生产环境需要静态文件服务和 `/api` 反向代理，Vite preview 仅用于本地验证。后续增加应用路径时，需配置生成的 `__spa-fallback.html` 回退规则与未知页面的 404 策略。
