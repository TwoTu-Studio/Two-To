import { useQuery } from "@tanstack/react-query";
import type { MetaFunction } from "react-router";
import { fetchHello } from "~/shared/api/system";
import { Button } from "~/shared/ui/button";

export const meta: MetaFunction = () => [
  { title: "Hello, Two-To" },
  {
    name: "description",
    content: "Two-To，从一次问好开始。人与宠物，双向适配，彼此相伴。",
  },
];

export default function Home() {
  const hello = useQuery({
    queryKey: ["system", "hello"],
    queryFn: ({ signal }) => fetchHello(signal),
  });

  const status = hello.isFetching
    ? "正在连接"
    : hello.isError
      ? "连接未完成"
      : "前后端已连通";

  return (
    <div className="mx-auto flex min-h-svh w-full max-w-5xl flex-col px-6 sm:px-12">
      <header className="flex items-center justify-between gap-4 py-8 sm:py-10">
        <a
          href="/"
          aria-label="Two-To 首页"
          className="font-display text-2xl font-bold tracking-tight"
        >
          Two-To<span className="text-primary">.</span>
        </a>
        <span className="text-xs tracking-widest text-muted-foreground">
          人与宠物 · 彼此相伴
        </span>
      </header>
      <main className="flex flex-1 flex-col justify-center py-12 sm:py-20">
        <p className="mb-5 text-sm font-medium text-primary">
          一段陪伴，从这里开始
        </p>
        <h1 className="font-display text-[clamp(3.25rem,10vw,6.5rem)] font-semibold leading-[1.06] tracking-[-0.055em]">
          Hello, World<span className="text-primary">.</span>
        </h1>
        <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted-foreground">
          你好，这里是 Two-To。
          <br />
          让每一次相遇，多一点了解。
        </p>
        <section
          aria-labelledby="connection-heading"
          className="mt-12 rounded-2xl border border-border bg-card p-6 sm:mt-16 sm:p-8"
        >
          <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2
                id="connection-heading"
                className="text-sm font-medium text-muted-foreground"
              >
                第一次连接
              </h2>
              <p
                role="status"
                aria-live="polite"
                className="mt-2 text-lg font-semibold"
              >
                {status}
              </p>
            </div>
            <Button
              className="self-start sm:self-auto"
              disabled={hello.isFetching}
              onClick={() => void hello.refetch()}
            >
              {hello.isFetching
                ? "连接中…"
                : hello.isError
                  ? "重新连接"
                  : "再打个招呼"}
            </Button>
          </div>
          {hello.isError ? (
            <p
              role="alert"
              className="mt-5 text-sm leading-relaxed text-destructive"
            >
              暂时没有收到回应，请确认后端服务已启动后重新连接。
            </p>
          ) : hello.data ? (
            <div className="mt-6 border-t border-border pt-5">
              <p
                className="break-words font-mono text-base"
                data-testid="api-message"
              >
                {hello.data.message}
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                来自 {hello.data.service}
              </p>
            </div>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">
              正在等待第一声问候…
            </p>
          )}
        </section>
      </main>
      <footer className="border-t border-border py-6 text-xs leading-relaxed text-muted-foreground">
        Two-To · Hello World 初始化版本
      </footer>
    </div>
  );
}
