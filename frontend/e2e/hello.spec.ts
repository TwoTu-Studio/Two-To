import { expect, test } from "@playwright/test";

test("connects to Gin, refreshes the greeting, and fits the viewport", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const responsePromise = page.waitForResponse("**/api/v1/hello");
  await page.goto("/");
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({
    message: "Hello, World!",
    service: "two-to-api",
  });
  await expect(
    page.getByRole("heading", { name: "Hello, World." }),
  ).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("前后端已连通");
  await expect(page.getByTestId("api-message")).toHaveText("Hello, World!");
  const refreshed = page.waitForResponse("**/api/v1/hello");
  await page.getByRole("button", { name: "再打个招呼" }).click();
  expect((await refreshed).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "再打个招呼" })).toBeEnabled();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({
    path: `test-results/hello-${test.info().project.name}.png`,
    fullPage: true,
  });
});

test("shows a pending state and recovers from an unavailable API", async ({
  page,
}) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/hello", async (route) => {
    await gate;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ code: "UNAVAILABLE", message: "Unavailable" }),
    });
  });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "连接中…" })).toBeDisabled();
  release();
  await expect(page.getByRole("alert")).toContainText("暂时没有收到回应");
  await page.unroute("**/api/v1/hello");
  await page.getByRole("button", { name: "重新连接" }).click();
  await expect(page.getByRole("status")).toHaveText("前后端已连通");
  await expect(page.getByTestId("api-message")).toHaveText("Hello, World!");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
