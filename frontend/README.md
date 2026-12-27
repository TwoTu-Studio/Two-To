# Two-To 前端

前端使用 React、TypeScript 和 Vite，已接入 React Router、TanStack Query 和 Tailwind CSS。根路径展示养宠阶段选择。已登录时首页提供「我的空间」和「退出登录」。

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
| `npm test` | Vitest 路由、账号表单、匹配规则和日记测试 |
| `npm run build` | 类型检查和生产构建，输出至 `dist/` |
| `npm run api:generate` | 用 uv 加载本地 FastAPI 应用，从 OpenAPI 生成类型，无需启动服务 |
| `npm run test:e2e` | Playwright 自动启动独立的 Vite（5174）和 FastAPI（8001），验证桌面和手机视口 |
| `npm run test:registration` | 在独立测试库上联调注册、登录、个人资料和账号安全 |

生成接口类型及端到端测试需要 uv。首次执行浏览器测试时运行 `npx playwright install chromium --only-shell` 安装无头浏览器。连接检查通过 Vite 代理访问 FastAPI。Playwright 在浏览器中模拟账号、档案和日记写入以及异常响应，后端集成测试负责验证数据读写和账号隔离。

## 注册与登录浏览器联调

先按[后端开发与测试](../backend/README.md#开发与测试)准备 `backend/.env.test`，使用本机 PostgreSQL 的 `two_to_test` 和 Redis 15 号库。在 `backend/` 执行 `env -u TWO_TO_DATABASE_URL uv run --locked --env-file .env.test alembic upgrade head`，然后在 `frontend/` 执行以下命令。

```sh
npm run test:registration
```

Playwright 启动 Vite（5175）和专用 FastAPI 测试进程（8002）。桌面用鼠标、手机视口用触摸事件核对用户名注册、拼图校验、协议确认、自动登录、跳过和补绑、邮箱及短信绑定、退出与五种登录组合，以及找回密码、换绑、解绑和修改密码后重新登录。另使用两个标签页验证五项个人资料保存、刷新、昵称同步和清空。浏览器通过 Vite 同源代理请求 FastAPI，使用本机隔离测试库，数据库事务在结束时回滚。测试进程使用私有管道提供拼图位置和模拟投递结果，不需要渠道密钥。使用 `-- --output=独立目录` 指定截图位置。

绑定、登录与找回验证码的实际投递需完成[投递配置](../backend/README.md#注册与登录投递配置)。正式发布前需确认用户协议及隐私政策内容，并同步后端版本。

## 页面入口

| 路径 | 用途 |
| --- | --- |
| `/` | 游客选择「我还没养宠」或「我已经养宠」，也可以登录、注册或体验示例 |
| `/match` | 免登录测评、查看猫狗品种与准备事项、修改回答和选定意向 |
| `/login`、`/register` | 用户名、邮箱、中国大陆手机号均可用密码登录，已验证联系方式另支持六位验证码登录。注册使用用户名、密码、协议确认及滑块 |
| `/forgot-password` | 从密码登录页点击「忘记密码？」进入，使用已绑定并验证的邮箱或中国大陆手机号找回密码 |
| `/account/profile` | 个人中心可编辑或清空昵称、性别、出生日期、所在地区和个人简介。地区可只选到国家或省，切换上级会清除下级。未保存离开时提示，失败保留草稿 |
| `/account/bind`、`/account/security` | 注册后可跳过绑定或验证邮箱、手机号，之后从账号安全页补绑、换绑、解绑和修改密码 |
| `/app` | 未建档时选择测评或直接建档，已有档案时显示日记、时光轴和那年今日 |
| `/app/new` | 登录后为宠物建档，品种选填。已有档案时返回个人空间 |
| `/demo` | 免登录体验奶糖的日记和照片对比，试写只保留在本页 |
| `/system/health` | 检查前端到 API 的连接，支持重试 |

测评使用前端规则对三种猫和三种狗排序。只想养猫时，第四题询问对叫声的接受度。选择狗狗或还没想好时，第四题询问日常户外活动。报告单独列出需要先解决的照护条件。题目、排序规则与品种资料放在 `features/matching/`，配图放在 `assets/matching/`。

登录默认使用密码，统一输入框识别用户名、手机号或邮箱。老账号登录后可补设用户名或跳过，点击「验证码登录」切换。首次发码和重发都需要完成拼图。切换登录方式时保留联系方式，清空密码和验证码。用户名不会带入验证码表单。登录成功后返回首页。验证码发送或登录响应丢失时，页面先查询验证码状态或当前会话。

找回密码时会带入登录页已填写的联系方式，切换找回方式时清空原输入。仅已绑定并验证的联系方式可以找回密码。若新密码与原密码相同，可在验证有效期内直接重填。重置成功后点击「返回登录」，使用已填好的账号重新登录。请求结果不确定时先查询服务端进度，避免重复发码或改密。

个人空间入口依次显示昵称、用户名或「我的账号」。资料按账号缓存，保存时只广播变更信号，其他标签页通过本人会话重新读取。退出、登录失效或切换账号会清理缓存。未保存的资料不会写入浏览器持久存储。

账号安全页支持核对当前密码后改密或解绑。换绑还需验证新邮箱或手机号。换绑、解绑会让其他设备退出，改密或重置密码会让所有设备退出。历史账号在解绑唯一登录标识前需先设置用户名或绑定另一种联系方式。

绑定、验证码登录和找回密码期间仅在当前标签页的 `sessionStorage` 中暂存渠道、联系方式和恢复期限。刷新时使用 HttpOnly Cookie 向服务端查询当前步骤和倒计时。验证码和密码不写入浏览器存储。其他标签页登录、退出或重置密码时，正在注册、登录、找回密码或操作个人空间的页面会暂停，提示核对账号。

答题进度和意向通过 `sessionStorage` 在同一标签页内恢复，游客和各账号分开保存。用户选择「我已接它回家，去建档」后，登录或注册页会保留 `next=profile` 和可识别的 `breed` 标识。登录后从首页选择「我已经养宠」可继续带入意向品种。只有提交建档表单时才将实际品种写入档案。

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

账号、个人资料、宠物档案和日记分别放在 `features/auth/`、`features/profile/`、`features/pet/` 和 `features/growth/`。表单专用的 Hook、接口调用和类型跟随模块。`assets/diary/` 存放登录页和示例空间的示意图。

## 从页面到接口

React Router 匹配页面，页面组合业务模块。`src/features/system/` 通过 TanStack Query 调用 `src/api/client.ts` 的 openapi-fetch 客户端。接口变化后执行 `npm run api:generate` 更新 `src/api/schema.d.ts`，生成文件随代码提交。

连接检查会等待最多 5 秒，成功时将后端 UTC 时间按浏览器本地时区显示。请求失败时隐藏旧结果，提供重试入口。前端生产构建使用相对路径 `/api`，部署时需要为该路径配置同源转发。

当前使用 Tailwind CSS 和 Lucide React，首批交互组件落地时再按需引入 shadcn/ui。环境版本及接口示例见[工程约定](../docs/development/工程约定.md)。
