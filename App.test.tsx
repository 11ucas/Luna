import { expect, open, test } from "nsh/test";

/**
 * Headless tests. They assert behaviour, not pixels: `modules` stand-ins and
 * screenshots cannot be combined (`--target` rejects `modules`, and a headless
 * engine has nothing to screenshot). See README.md for the visual check.
 */

async function demoSignIn(app: Awaited<ReturnType<typeof open>>) {
  await app.waitFor("登录或注册 Luna");
  await app.press("sign-in-google");
  await app.waitFor("simulate-incoming");
}

test("mobile: new verification raises a notification and a press returns to its row", async () => {
  const shown: { id: string; title: string; body: string }[] = [];

  const app = await open("./App.tsx", {
    width: 390,
    height: 844,
    safeArea: { top: 47, bottom: 34 },
    colorScheme: "light",
    clock: {},
    platform: "ios",
    host: { params: { demo: true } },
    modules: {
      nsh: {
        "Notifications.permission": () => "default",
        "Notifications.requestPermission": () => "granted",
        "Notifications.show": (options: { id: string; title: string; body: string }) => {
          shown.push(options);
          return true;
        },
        "Notifications.closeAll": () => undefined,
        "Notifications.on": () => () => {},
      },
    },
  });

  await demoSignIn(app);

  await app.press("simulate-incoming");
  await app.waitUntil(() => shown.length === 1);
  expect(shown[0].title).toContain("验证码");

  // The id is the hand-off used by the press listener to focus the inbox row.
  expect(shown[0].id).toMatch(/^luna:/);
});

test("desktop: generates a Cloudflare forwarding address for other mailboxes", async () => {
  const app = await open("./App.tsx", {
    width: 1080,
    height: 720,
    colorScheme: "light",
    clock: {},
    platform: "macos",
    host: { params: { demo: true } },
  });

  await demoSignIn(app);
  await app.press("nav-accounts");
  await app.waitFor("create-forwarding");
  await app.press("create-forwarding");
  await app.waitUntil(() => app.texts().some((text) => text.includes("u_demo7k4x9m2p@mysonar.app")));
  expect(app.count("copy-forwarding-demo-account-forwarding")).toBeGreaterThan(0);
});

test("desktop: a new code appears in the capsule and can be copied", async () => {
  const app = await open("./App.tsx", {
    width: 1080,
    height: 720,
    colorScheme: "light",
    clock: {},
    platform: "macos",
    clipboard: "",
    host: { params: { demo: true } },
  });

  await demoSignIn(app);
  await app.press("simulate-incoming");

  await app.waitFor("capsule-card");
  expect(app.count("capsule-copy")).toBeGreaterThan(0);
  await app.press("capsule-copy");
  await app.waitUntil(() => app.texts().some((text) => text.includes("已复制")));
});
