import type { EmailAccount, User, VerificationChannel, VerificationItem } from "../types";
import { parseVerification, type RawMessage } from "../lib/parser";

/** The GitHub profile demo mode signs in as. */
export const DEMO_USER: User = {
  id: "demo-user-0001",
  name: "Alex Chen",
  login: "alexchen",
  email: "alex.chen@gmail.com",
  avatarUrl: null,
};

/** The Gmail account demo mode binds. */
export const DEMO_ACCOUNT_EMAIL = "alex.chen@gmail.com";

export function demoAccount(now: number): EmailAccount {
  return {
    id: "demo-account-gmail",
    provider: "google",
    email: DEMO_ACCOUNT_EMAIL,
    status: "active",
    lastSyncedAt: now - 12_000,
    connectedAt: now - 26 * 60 * 60 * 1000,
  };
}

/** A simulated Cloudflare forwarding address for demo mode. */
export function demoForwardingAccount(now: number): EmailAccount {
  return {
    id: "demo-account-forwarding",
    provider: "forwarding",
    email: "u_demo7k4x9m2p@mysonar.app",
    status: "active",
    lastSyncedAt: now,
    connectedAt: now,
  };
}

interface DemoMessage extends RawMessage {
  id: string;
  channel: VerificationChannel;
  /** How long before "now" the message arrived. */
  ageMs: number;
}

function randomDigits(length: number): string {
  let out = "";
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  for (let i = 0; i < length; i++) out += String(buf[i] % 10);
  return out;
}

function randomToken(length: number): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[buf[i] % alphabet.length];
  return out;
}

/** Messages the inbox is seeded with once Gmail is bound, covering every time label. */
export function demoSeedMessages(now: number): VerificationItem[] {
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const messages: DemoMessage[] = [
    {
      id: "seed-github",
      channel: "email",
      ageMs: 24_000,
      from: "GitHub <noreply@github.com>",
      subject: "Your GitHub launch code",
      text: "Here is your GitHub launch code: 482913. This code expires in 10 minutes. If you did not attempt to sign in, please ignore this email.",
    },
    {
      id: "seed-google",
      channel: "email",
      ageMs: 5 * MIN,
      from: "Google <no-reply@accounts.google.com>",
      subject: "Google 账号：请验证您的电子邮件地址",
      text: `请点击下面的链接验证您的电子邮件地址，以完成 Google 账号的安全设置：https://accounts.google.com/email-verification/confirm?token=${randomToken(28)} 如果这不是您本人的操作，请忽略此邮件。`,
    },
    {
      id: "seed-openai",
      channel: "email",
      ageMs: 21 * MIN,
      from: "OpenAI <noreply@tm.openai.com>",
      subject: "Your OpenAI verification code",
      text: "Your OpenAI verification code is 736251. Enter this code to continue. It expires in 10 minutes.",
    },
    {
      id: "seed-figma",
      channel: "email",
      ageMs: 44 * MIN,
      from: "Figma <no-reply@figma.com>",
      subject: "Verify your email address",
      text: `Welcome to Figma! Please verify your email address by clicking the link below: https://www.figma.com/email/verify?token=${randomToken(24)} Thanks for joining.`,
    },
    {
      id: "seed-steam",
      channel: "email",
      ageMs: 1 * HOUR + 6 * MIN,
      from: "Steam <noreply@steampowered.com>",
      subject: "Steam 帐户登录验证码",
      text: "您正在登录 Steam 帐户。您的登录验证码是 J4K9P2，请在 10 分钟内输入。请勿将此验证码泄露给任何人。",
    },
    {
      id: "seed-notion",
      channel: "email",
      ageMs: 3 * HOUR + 18 * MIN,
      from: "Notion <team@mail.notion.so>",
      subject: "Confirm your email for Notion",
      text: `Click the button below to confirm your email and finish creating your Notion account: https://www.notion.so/verify-email?token=${randomToken(30)} This link will expire in 30 minutes.`,
    },
    {
      id: "seed-alipay",
      channel: "sms",
      ageMs: 26 * HOUR,
      from: "支付宝",
      subject: "支付宝登录验证码",
      text: "【支付宝】验证码 839201，您正在登录支付宝，验证码 5 分钟内有效。请勿泄露给他人。",
    },
    {
      id: "seed-discord",
      channel: "email",
      ageMs: 50 * HOUR,
      from: "Discord <noreply@discord.com>",
      subject: "Verify Email Address",
      text: `Hey alexchen! Please verify your email address to continue using Discord: https://discord.com/verify-email?token=${randomToken(26)}`,
    },
  ];

  return messages
    .map((msg) => toItem(msg, now, now - msg.ageMs))
    .filter((item): item is VerificationItem => item !== null);
}

let incomingCursor = 0;

/** Builds the next simulated incoming message ("模拟新邮件" in demo mode). */
export function nextDemoItem(now: number): VerificationItem {
  const code = () => `${randomDigits(3)}${randomDigits(3)}`;
  const templates: (() => Omit<DemoMessage, "id" | "ageMs">)[] = [
    () => ({
      channel: "email",
      from: "GitHub <noreply@github.com>",
      subject: "Your GitHub launch code",
      text: `Here is your GitHub launch code: ${code()}. This code expires in 10 minutes.`,
    }),
    () => ({
      channel: "email",
      from: "Linear <no-reply@linear.app>",
      subject: "Your Linear sign-in code",
      text: `Your Linear verification code is ${code()}. Enter it to finish signing in.`,
    }),
    () => ({
      channel: "email",
      from: "Vercel <notifications@vercel.com>",
      subject: "Verify your email address",
      text: `Please verify your email address to continue deploying with Vercel: https://vercel.com/verify-email?token=${randomToken(26)}`,
    }),
    () => ({
      channel: "sms",
      from: "微信",
      subject: "微信登录验证码",
      text: `【微信】验证码 ${code()}，您正在登录微信，请在 5 分钟内输入。请勿转发给他人。`,
    }),
    () => ({
      channel: "email",
      from: "Anthropic <no-reply@anthropic.com>",
      subject: "Your Claude verification code",
      text: `Your Claude verification code is ${code()}. It expires in 10 minutes.`,
    }),
    () => ({
      channel: "email",
      from: "Stripe <noreply@stripe.com>",
      subject: "Verify your email to activate Stripe",
      text: `Confirm your email to activate your Stripe account: https://dashboard.stripe.com/verify-email?token=${randomToken(24)}`,
    }),
  ];
  const template = templates[incomingCursor % templates.length]();
  incomingCursor += 1;
  const msg: DemoMessage = { ...template, id: `demo-${now}-${incomingCursor}`, ageMs: 0 };
  return toItem(msg, now, now)!;
}

/** A sample item used by "发送测试提醒": it is shown but never stored in the inbox. */
export function demoTestItem(now: number): VerificationItem {
  return {
    id: `test-${now}`,
    kind: "code",
    senderName: "GitHub",
    senderAddress: "noreply@github.com",
    code: randomDigits(6),
    link: null,
    subject: "Your GitHub launch code",
    snippet: "Your GitHub launch code",
    channel: "email",
    accountEmail: DEMO_ACCOUNT_EMAIL,
    receivedAt: now,
    read: false,
  };
}

function toItem(msg: DemoMessage, now: number, receivedAt: number): VerificationItem | null {
  const parsed = parseVerification({ from: msg.from, subject: msg.subject, text: msg.text });
  if (!parsed.kind) return null;
  return {
    id: msg.id,
    kind: parsed.kind,
    senderName: parsed.senderName,
    senderAddress: parsed.senderAddress,
    code: parsed.kind === "code" ? parsed.code : null,
    link: parsed.kind === "link" ? parsed.link : null,
    subject: msg.subject,
    snippet: msg.subject,
    channel: msg.channel,
    accountEmail: msg.channel === "email" ? DEMO_ACCOUNT_EMAIL : null,
    receivedAt,
    read: receivedAt < now - 15 * 60_000,
  };
}
