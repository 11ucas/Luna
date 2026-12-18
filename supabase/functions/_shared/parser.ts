/**
 * Server-side twin of `src/lib/parser.ts`: finds one verification code or link
 * in a Gmail message. Kept small and dependency-free so it runs in Edge Functions.
 */

export interface ParsedVerification {
  senderName: string;
  senderAddress: string;
  code: string | null;
  link: string | null;
  kind: "code" | "link" | null;
  subject: string;
  snippet: string;
}

const BRANDS: Record<string, string> = {
  "github.com": "GitHub", "githubmail.com": "GitHub", "google.com": "Google",
  "openai.com": "OpenAI", "anthropic.com": "Anthropic", "claude.ai": "Claude",
  "apple.com": "Apple", "microsoft.com": "Microsoft", "steampowered.com": "Steam",
  "discord.com": "Discord", "notion.so": "Notion", "figma.com": "Figma",
  "stripe.com": "Stripe", "x.com": "X", "twitter.com": "X", "telegram.org": "Telegram",
  "slack.com": "Slack", "dropbox.com": "Dropbox", "amazon.com": "Amazon",
  "paypal.com": "PayPal", "linkedin.com": "LinkedIn", "cloudflare.com": "Cloudflare",
  "vercel.com": "Vercel", "supabase.co": "Supabase", "linear.app": "Linear",
  "twilio.com": "Twilio", "sendgrid.net": "SendGrid", "mailgun.org": "Mailgun",
  "alipay.com": "支付宝", "qq.com": "腾讯", "weixin.qq.com": "微信",
  "feishu.cn": "飞书", "bytedance.com": "字节跳动", "taobao.com": "淘宝",
  "jd.com": "京东", "xiaomi.com": "小米", "mi.com": "小米", "huawei.com": "华为",
  "okx.com": "OKX", "binance.com": "Binance", "coinbase.com": "Coinbase",
  "epicgames.com": "Epic Games", "riotgames.com": "Riot Games", "adobe.com": "Adobe",
  "canva.com": "Canva", "atlassian.com": "Atlassian", "gitlab.com": "GitLab",
  "jetbrains.com": "JetBrains", "cursor.com": "Cursor", "deepseek.com": "DeepSeek",
  "moonshot.cn": "Kimi", "zhipuai.cn": "智谱",
};

export function senderDisplayName(from: string): { name: string; address: string } {
  const raw = (from ?? "").trim();
  const angle = raw.match(/^(.*)<([^<>]+)>\s*$/);
  let name = angle ? angle[1].trim() : raw.includes("@") ? "" : raw;
  const address = angle ? angle[2].trim() : raw.includes("@") ? raw.replace(/^mailto:/i, "").trim() : "";
  name = name.replace(/^["'“”]+|["'“”]+$/g, "").replace(/\s+via\s+.+$/i, "").trim();
  if (!address) return { name: name || "未知发件人", address: "" };
  const host = address.split("@").pop()!.toLowerCase();
  const parts = host.split(".");
  const root = parts.slice(-2).join(".");
  const brand = BRANDS[host] || BRANDS[root] || root.split(".")[0].replace(/^./, (c) => c.toUpperCase());
  return { name: name || brand, address };
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

const KEYWORDS: RegExp[] = [
  /验证码/, /校验码/, /安全码/, /确认码/, /动态码/, /登录码/, /激活码/, /一次性(?:密码|验证码|代码|口令)/,
  /verification\s+code/i, /verify\s+code/i, /security\s+code/i, /login\s+code/i,
  /sign[-\s]?in\s+code/i, /one[-\s]?time\s+(?:code|password|passcode|pin)/i,
  /confirmation\s+code/i, /access\s+code/i, /\bOTP\b/i, /\bpasscode\b/i, /\bcode\b/i,
];
const BAD_PREFIX = /(?:¥|\$|€|£|￥|rmb|cny|usd|order|invoice|tracking|tel|phone|fax|版本|version|v|no\.?|编号|单号|订单|电话|手机|邮编|QQ|群)\s*[:：#]?\s*$/i;
const BAD_SUFFIX = /^\s*(?:元|块|%|万|亿|人|个|次|天|年|月|日|px|kb|mb|gb|ms|s\b)/i;

function keywordDistance(text: string, index: number, length: number): number {
  const start = Math.max(0, index - 90);
  const around = text.slice(start, Math.min(text.length, index + length + 90));
  let best = -1;
  for (const pattern of KEYWORDS) {
    const re = new RegExp(pattern.source, "gi");
    let m: RegExpExecArray | null;
    while ((m = re.exec(around)) !== null) {
      const kwStart = start + m.index;
      const kwEnd = kwStart + m[0].length;
      const dist = index >= kwEnd ? index - kwEnd : kwStart >= index + length ? kwStart - index - length : 0;
      if (best === -1 || dist < best) best = dist;
    }
  }
  return best;
}

export function extractCode(text: string): string | null {
  const candidates: { value: string; index: number; score: number }[] = [];
  const seen = new Set<string>();
  const add = (raw: string, index: number, base: number) => {
    const value = raw.replace(/[\s-]/g, "").toUpperCase();
    if (seen.has(value)) return;
    seen.add(value);
    let score = base;
    const before = text.slice(Math.max(0, index - 16), index);
    const after = text.slice(index + raw.length, index + raw.length + 8);
    if (BAD_PREFIX.test(before)) score -= 9;
    if (BAD_SUFFIX.test(after)) score -= 8;
    const dist = keywordDistance(text, index, raw.length);
    if (dist >= 0) score += 9 + Math.max(0, 5 - dist / 12);
    else if (!/^\d{6}$/.test(value)) score -= 6;
    if (/^(19|20)\d{2}$/.test(value)) score -= 6;
    candidates.push({ value, index, score });
  };

  const isDigit = (ch: string | undefined) => !!ch && ch >= "0" && ch <= "9";
  const badLeft = (i: number) => isDigit(text[i - 1]) || (text[i - 1] === "." && isDigit(text[i - 2]));
  const badRight = (end: number) => isDigit(text[end]) || (text[end] === "." && isDigit(text[end + 1]));
  let m: RegExpExecArray | null;

  const grouped = /(\d{3})[ -](\d{3})/g;
  while ((m = grouped.exec(text)) !== null) {
    if (badLeft(m.index) || badRight(m.index + m[0].length)) continue;
    add(m[1] + m[2], m.index, 7);
  }
  const digits = /\d{4,8}/g;
  while ((m = digits.exec(text)) !== null) {
    if (badLeft(m.index) || badRight(m.index + m[0].length)) continue;
    add(m[0], m.index, /^\d{6}$/.test(m[0]) ? 6 : /^\d{4}$/.test(m[0]) ? 4 : /^\d{8}$/.test(m[0]) ? 3 : 2);
  }
  const alnum = /\b[A-Z0-9]{6,8}\b/g;
  while ((m = alnum.exec(text)) !== null) {
    if (/[0-9]/.test(m[0]) && /[A-Z]/.test(m[0])) add(m[0], m.index, 4);
  }

  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  const best = candidates[0];
  if (!best) return null;
  const near = keywordDistance(text, best.index, best.value.length);
  return (near >= 0 ? best.score >= 8 : best.score >= 9) ? best.value : null;
}

const SKIP_LINK = /unsubscribe|opt[-\s]?out|preferences|privacy|terms|legal|help|support|faq|twitter\.com|facebook\.com|instagram\.com|youtube\.com|apps\.apple\.com|play\.google\.com|(?:^|[/._-])(?:open|track|pixel|beacon)(?:[/._?-]|$)|\.(?:png|jpe?g|gif|webp|svg|css|js|woff2?|ico)(?:\?|$)/i;
const LINK_POSITIVE = /verify|verification|confirm|activate|activation|validate|validation|auth|login|signin|sign-in|magic|token|reset|password|security|email|account|action|callback/i;

export function extractLink(text: string, html?: string | null): string | null {
  const candidates: { url: string; score: number }[] = [];
  const seen = new Set<string>();
  const scan = (source: string) => {
    const re = /https?:\/\/[^\s<>"'`）)】\]}，。；、！？]+/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      const url = m[0].replace(/[.,;:!?)\]}'"]+$/g, "").replace(/&amp;/g, "&");
      if (seen.has(url)) continue;
      seen.add(url);
      let parsed: URL;
      try { parsed = new URL(url); } catch { continue; }
      const target = (parsed.hostname + parsed.pathname + parsed.search).toLowerCase();
      if (SKIP_LINK.test(target)) continue;
      let score = 0;
      if (parsed.protocol === "https:") score += 1;
      if (/verify|verification|confirm|activate|validate/i.test(target)) score += 6;
      else if (LINK_POSITIVE.test(target)) score += 3;
      if (/[a-z0-9_-]{20,}/i.test(parsed.pathname + parsed.search)) score += 2;
      if (["token", "code", "o", "t"].some((key) => parsed.searchParams.has(key))) score += 1;
      if (url.length < 120) score += 1;
      candidates.push({ url, score });
    }
  };
  scan(text);
  if (candidates.length === 0 && html) {
    const hrefs: string[] = [];
    const re = /href\s*=\s*["']([^"']+)["']/gi;
    let h: RegExpExecArray | null;
    while ((h = re.exec(html)) !== null) hrefs.push(h[1].replace(/&amp;/g, "&"));
    scan(hrefs.join(" "));
  }
  candidates.sort((a, b) => b.score - a.score || a.url.length - b.url.length);
  return candidates[0] && candidates[0].score >= 6 ? candidates[0].url : null;
}

export function parseMessage(from: string, subject: string, text: string, html: string | null): ParsedVerification {
  const sender = senderDisplayName(from);
  const body = text.trim() || (html ? stripHtml(html) : "");
  const code = extractCode(body) || (subject ? extractCode(subject) : null);
  const link = extractLink(body, html) || (subject ? extractLink(subject, null) : null);
  const clean = body.replace(/\s+/g, " ").trim();
  const snippet = subject || (clean.length > 72 ? clean.slice(0, 72) + "…" : clean);
  return {
    senderName: sender.name,
    senderAddress: sender.address,
    code,
    link,
    kind: code ? "code" : link ? "link" : null,
    subject: subject ?? "",
    snippet,
  };
}
