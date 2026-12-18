import { expect, test } from "nsh/test";
import { extractCode, extractLink, parseVerification, senderDisplayName } from "./parser";
import { relativeTime, shortRelativeTime } from "./time";
import { capsulePlacement, CAPSULE_ROW_HEIGHT, type CapsuleDisplay } from "./capsule";

test("extractCode: numeric, grouped and alphanumeric codes", () => {
  expect(extractCode("Your code is 482913. expires in 10 minutes")).toBe("482913");
  expect(extractCode("验证码是 482 913，10 分钟内有效")).toBe("482913");
  expect(extractCode("Your one-time code is 8K4P2Q")).toBe("8K4P2Q");
  expect(extractCode("Your one-time code is 7H3K9D")).toBe("7H3K9D");
});

test("extractCode: ignores prices, dates and other long numbers", () => {
  expect(extractCode("订单号 12345678，金额 99.00 元")).toBeNull();
  expect(extractCode("This receipt is dated 2026-12-18.")).toBeNull();
});

test("extractLink: prefers a verification link and skips unsubscribe links", () => {
  const verify = "https://id.example.com/verify?token=abcdefghijklmnopqrstuvwxyz";
  const link = extractLink(`请点击 ${verify} 完成验证。 https://example.com/unsubscribe`);
  expect(link).toBe(verify);
  expect(extractLink(" nothing to click here ")).toBeNull();
});

test("extractLink: falls back to hrefs in an HTML body", () => {
  const url = "https://accounts.example.com/activate?t=0123456789abcdef";
  expect(extractLink("", `<p>Activate</p><a href="${url}">继续</a>`)).toBe(url);
});

test("senderDisplayName: display name, brand fallback and quoted names", () => {
  expect(senderDisplayName("GitHub <noreply@github.com>")).toEqual({ name: "GitHub", address: "noreply@github.com" });
  expect(senderDisplayName("noreply@openai.com")).toEqual({ name: "OpenAI", address: "noreply@openai.com" });
  expect(senderDisplayName('"账户安全" <security@tm.alipay.com>')).toEqual({
    name: "账户安全",
    address: "security@tm.alipay.com",
  });
});

test("parseVerification: keeps code and link, choosing the code as kind", () => {
  const parsed = parseVerification({
    from: "GitHub <noreply@github.com>",
    subject: "Your verification code",
    text: "Your verification code is 482913. You can also verify at https://github.com/verify?token=abcdefghijklmnopqrstuvwxyz",
  });
  expect(parsed.senderName).toBe("GitHub");
  expect(parsed.kind).toBe("code");
  expect(parsed.code).toBe("482913");
  expect(parsed.link).toBe("https://github.com/verify?token=abcdefghijklmnopqrstuvwxyz");
});

test("relativeTime: the labels used on inbox rows", () => {
  const now = 1_800_000_000_000;
  expect(relativeTime(now - 10_000, now)).toBe("刚刚");
  expect(relativeTime(now - 5 * 60_000, now)).toBe("5 分钟前");
  expect(relativeTime(now - 45 * 60_000, now)).toBe("半小时前");
  expect(relativeTime(now - 3 * 3_600_000, now)).toBe("3 小时前");
  expect(relativeTime(now - 2 * 86_400_000, now)).toBe("很久");
  expect(shortRelativeTime(null, now)).toBe("尚未同步");
});

test("capsulePlacement: centered pill and notch-attached island", () => {
  const plain: CapsuleDisplay = {
    bounds: { origin: { x: 0, y: 0 }, size: { width: 1440, height: 900 } },
    cutouts: [],
  };
  const pill = capsulePlacement(plain, "code");
  expect(pill.notch).toBe(false);
  expect(pill.x).toBe(460);
  expect(pill.y).toBe(10);
  expect(pill.width).toBe(520);
  expect(pill.height).toBe(CAPSULE_ROW_HEIGHT);

  const notched: CapsuleDisplay = {
    bounds: { origin: { x: 0, y: 0 }, size: { width: 1440, height: 900 } },
    cutouts: [{ origin: { x: 600, y: 0 }, size: { width: 240, height: 36 } }],
  };
  const island = capsulePlacement(notched, "link");
  expect(island.notch).toBe(true);
  expect(island.notchHeight).toBe(36);
  expect(island.x).toBe(410);
  expect(island.y).toBe(0);
  expect(island.width).toBe(620);
  expect(island.height).toBe(36 + CAPSULE_ROW_HEIGHT);
});
