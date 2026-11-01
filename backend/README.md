# Two-To API

Go + Gin 单体服务，使用 zap 记录结构化日志。当前只实现 Hello World 初始化链路，无需 MySQL 或其他外部服务。

需要 Go 1.25.0+，在本目录执行：

```bash
go run ./cmd/api
go test ./...
go vet ./...
go build -o build/two-to-api ./cmd/api
```

默认监听 `127.0.0.1:8060`，可通过进程环境变量 `TWO_TO_HTTP_ADDR` 覆盖；`GIN_MODE` 默认为 `release`。不自动读取 `.env` 文件。监听地址冲突时返回非零退出码；收到 SIGINT/SIGTERM 时尝试优雅关闭。

## HTTP 接口

| 方法与路径 | 状态码 | 返回 |
| --- | --- | --- |
| `GET /health` | 200 | `{"status":"ok"}` |
| `GET /api/v1/hello` | 200 | `{"message":"Hello, World!","service":"two-to-api"}` |
| 未知路径 | 404 | `{"code":"NOT_FOUND","message":"Route not found"}` |
| 已有路径使用不支持的方法 | 405 | `{"code":"METHOD_NOT_ALLOWED","message":"Method not allowed"}` |

`/health` 只反映进程存活。浏览器通过前端同源代理调用 API，当前不开放跨域访问。

## 目录

- `cmd/api`：启动、超时、信号和关闭处理。
- `internal/server`：HTTP 路由、请求日志和契约测试。
- `internal/gen`：生成的 Go 类型，不手动修改。
- `proto`：接口消息定义与维护说明。

出现持久化需求时再引入 GORM + MySQL，并按业务模块增加 service/repository。初始化阶段不创建空业务分层。
