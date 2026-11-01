# HTTP/JSON 接口契约

`system.proto` 是 Hello World、健康检查和路由错误消息的类型来源。两个 GET 接口没有请求体和查询参数，因此不定义空请求消息。路径与状态码见[后端说明](../README.md)。浏览器使用 HTTP/JSON，不使用 gRPC。

生成代码已提交，日常启动不需要 protoc。修改契约时，在根目录执行 `make generate`，再运行 `make check`、`make test-e2e`。

生成需要系统提供 `protoc`（本次使用 33.0），Go 插件固定为 `protoc-gen-go v1.36.12`，TypeScript 插件由前端锁文件固定。先运行 `make install` 安装依赖。生成器可执行文件保存在 `.bin/`，不会提交。

- Go 产物：`backend/internal/gen/systemv1/system.pb.go`
- TypeScript 产物：`frontend/src/shared/api/generated/system.ts`

服务端用 `protojson` 输出 JSON，前端类型使用 JSON 字段名。当前消息字段都是字符串。后续增加可选字段、枚举、64 位整数或时间类型时，需明确 JSON 表示并补充边界测试，不能假定 protobuf 内部类型就是浏览器收到的 JSON 类型。

源契约和生成代码一起提交，不手工修改产物，也不维护第二份手写响应类型。
