import type { VerificationKind } from "../types";

/** A raw message to scan: what Gmail's API (or the demo simulator) hands over. */
export interface RawMessage {
  /** The From header, e.g. `GitHub <noreply@github.com>`. */
  from: string;
  subject: string;
  /** Plain-text body (or the text extracted from the HTML part). */
  text: string;
  /** Optional HTML body, scanned when the text part holds no link. */
  html?: string | null;
}

/** What Luna found in a message. */
export interface ParsedVerification {
  senderName: string;
  senderAddress: string;
  code: string | null;
  link: string | null;
  kind: VerificationKind | null;
  subject: string;
  snippet: string;
}

const BRANDS: Record<string, string> = {
  "github.com": "GitHub",
  "githubmail.com": "GitHub",
  "google.com": "Google",
  "openai.com": "OpenAI",
  "anthropic.com": "Anthropic",
  "claude.ai": "Claude",
  "claude.com": "Claude",
  "apple.com": "Apple",
  "microsoft.com": "Microsoft",
  "steampowered.com": "Steam",
  "steamcommunity.com": "Steam",
  "discord.com": "Discord",
  "notion.so": "Notion",
  "notion.com": "Notion",
  "figma.com": "Figma",
  "stripe.com": "Stripe",
  "x.com": "X",
  "twitter.com": "X",
  "meta.com": "Meta",
  "facebook.com": "Meta",
  "instagram.com": "Instagram",
  "telegram.org": "Telegram",
  "slack.com": "Slack",
  "dropbox.com": "Dropbox",
  "amazon.com": "Amazon",
  "netflix.com": "Netflix",
  "paypal.com": "PayPal",
  "linkedin.com": "LinkedIn",
  "cloudflare.com": "Cloudflare",
  "vercel.com": "Vercel",
  "supabase.co": "Supabase",
  "supabase.com": "Supabase",
  "linear.app": "Linear",
  "shopify.com": "Shopify",
  "twilio.com": "Twilio",
  "sendgrid.net": "SendGrid",
  "mailgun.org": "Mailgun",
  "aliyun.com": "阿里云",
  "alipay.com": "支付宝",
  "tencent.com": "腾讯",
  "qq.com": "腾讯",
  "weixin.qq.com": "微信",
  "wechat.com": "微信",
  "feishu.cn": "飞书",
  "bytedance.com": "字节跳动",
  "baidu.com": "百度",
  "163.com": "网易",
  "126.com": "网易",
  "bilibili.com": "哔哩哔哩",
  "taobao.com": "淘宝",
  "jd.com": "京东",
  "meituan.com": "美团",
  "didiglobal.com": "滴滴",
  "xiaomi.com": "小米",
  "mi.com": "小米",
  "huawei.com": "华为",
  "okx.com": "OKX",
  "binance.com": "Binance",
  "coinbase.com": "Coinbase",
  "epicgames.com": "Epic Games",
  "riotgames.com": "Riot Games",
  "ubisoft.com": "Ubisoft",
  "blizzard.com": "暴雪",
  "battle.net": "暴雪",
  "ea.com": "EA",
  "playstation.com": "PlayStation",
  "nintendo.com": "Nintendo",
  "adobe.com": "Adobe",
  "canva.com": "Canva",
  "atlassian.com": "Atlassian",
  "gitlab.com": "GitLab",
  "bitbucket.org": "Bitbucket",
  "digitalocean.com": "DigitalOcean",
  "heroku.com": "Heroku",
  "mongodb.com": "MongoDB",
  "npmjs.com": "npm",
  "docker.com": "Docker",
  "jetbrains.com": "JetBrains",
  "cursor.com": "Cursor",
  "cursor.sh": "Cursor",
  "perplexity.ai": "Perplexity",
  "x.ai": "xAI",
  "groq.com": "Groq",
  "mistral.ai": "Mistral",
  "deepseek.com": "DeepSeek",
  "moonshot.cn": "Kimi",
  "kimi.com": "Kimi",
  "doubao.com": "豆包",
  "bigmodel.cn": "智谱",
  "zhipuai.cn": "智谱",
  "minimax.io": "MiniMax",
};

/** A small set of second-level public suffixes so `foo.co.uk` keeps three labels. */
const MULTI_PART_SUFFIXES = ["co.uk", "com.cn", "com.hk", "com.tw", "com.au", "com.jp", "co.jp", "com.br", "com.sg", "net.cn", "org.cn", "gov.cn", "edu.cn"];

function rootDomain(host: string): string {
  const parts = host.toLowerCase().replace(/\.$/, "").split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const lastTwo = parts.slice(-2).join(".");
  if (MULTI_PART_SUFFIXES.includes(lastTwo) && parts.length >= 3) return parts.slice(-3).join(".");
  return lastTwo;
}

function brandFromAddress(address: string): string {
  const domain = address.includes("@") ? address.split("@").pop()!.toLowerCase() : address.toLowerCase();
  const root = rootDomain(domain);
  if (BRANDS[root]) return BRANDS[root];
  // Subdomain brands such as `noreply@tm.openai.com` or `accounts.google.com`.
  for (const key of Object.keys(BRANDS)) {
    if (domain === key || domain.endsWith("." + key)) return BRANDS[key];
  }
  const label = root.split(".")[0] ?? root;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** Extracts the sender's display name: `"GitHub" <noreply@github.com>` → "GitHub". */
export function senderDisplayName(from: string): { name: string; address: string } {
  const raw = (from ?? "").trim();
  const angle = raw.match(/^(.*)<([^<>]+)>\s*$/);
  let name = "";
  let address = "";
  if (angle) {
    name = angle[1].trim();
    address = angle[2].trim();
  } else if (raw.includes("@")) {
    address = raw.replace(/^mailto:/i, "").trim();
  } else {
    name = raw;
  }
  name = name
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/\s+via\s+.+$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!address) address = "";
  const addressName = address.split("@")[0]?.toLowerCase() ?? "";
  if (!name || name.toLowerCase() === address.toLowerCase() || (addressName && name.toLowerCase() === addressName)) {
    return { name: brandFromAddress(address || raw), address };
  }
  return { name, address };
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

const KEYWORD_PATTERNS: RegExp[] = [
  /验证码/,
  /校验码/,
  /安全码/,
  /确认码/,
  /动态码/,
  /登录码/,
  /激活码/,
  /一次性(?:密码|验证码|代码|口令)/,
  /verification\s+code/i,
  /verify\s+code/i,
  /security\s+code/i,
  /login\s+code/i,
  /sign[-\s]?in\s+code/i,
  /one[-\s]?time\s+(?:code|password|passcode|pin)/i,
  /confirmation\s+code/i,
  /access\s+code/i,
  /\bOTP\b/i,
  /\bpasscode\b/i,
  /\bcode\b/i,
];

function hasKeywordNear(text: string, index: number, length: number, radius: number): number {
  // Returns the smallest distance from the candidate to any keyword, or -1 when none is in range.
  const start = Math.max(0, index - radius);
  const end = Math.min(text.length, index + length + radius);
  const around = text.slice(start, end);
  let best = -1;
  for (const pattern of KEYWORD_PATTERNS) {
    const global = new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g");
    let m: RegExpExecArray | null;
    while ((m = global.exec(around)) !== null) {
      const kwStart = start + m.index;
      const kwEnd = kwStart + m[0].length;
      const dist = index >= kwEnd ? index - kwEnd : kwStart >= index + length ? kwStart - (index + length) : 0;
      if (best === -1 || dist < best) best = dist;
      if (m[0].length === 0) global.lastIndex++;
    }
  }
  return best;
}

const BAD_PREFIX = /(?:¥|\$|€|£|￥|rmb|cny|usd|order|invoice|tracking|tel|phone|fax|版本|version|v|no\.?|编号|单号|订单|电话|手机|邮编|邮编|QQ|群)\s*[:：#]?\s*$/i;
const BAD_SUFFIX = /^\s*(?:元|块|%|万|亿|人|个|次|天|年|月|日|px|kb|mb|gb|ms|s\b)/i;

interface CodeCandidate {
  value: string;
  index: number;
  score: number;
}

/** Finds the most likely verification code in `text`, or null. */
export function extractCode(text: string): string | null {
  const candidates: CodeCandidate[] = [];
  const seen = new Set<string>();

  const add = (raw: string, index: number, kind: "digits" | "grouped" | "alnum" | "prefixed") => {
    const value = raw.replace(/[\s-]/g, "").toUpperCase();
    if (seen.has(value)) return;
    seen.add(value);

    let score = 0;
    if (kind === "digits") {
      if (/^\d{6}$/.test(value)) score += 6;
      else if (/^\d{4}$/.test(value)) score += 4;
      else if (/^\d{8}$/.test(value)) score += 3;
      else if (/^\d{5}$/.test(value)) score += 2;
      else score += 1;
    } else if (kind === "grouped") {
      score += 7; // 482 913 / 482-913
    } else if (kind === "prefixed") {
      score += 5; // G-482913
    } else {
      score += 4; // alphanumeric token
    }

    const before = text.slice(Math.max(0, index - 16), index);
    const after = text.slice(index + raw.length, index + raw.length + 8);
    if (BAD_PREFIX.test(before)) score -= 9;
    if (BAD_SUFFIX.test(after)) score -= 8;

    const dist = hasKeywordNear(text, index, raw.length, 90);
    if (dist >= 0) {
      score += 9;
      score += Math.max(0, 5 - dist / 12);
    } else {
      // No keyword nearby: only a 6-digit number can still qualify on its own.
      if (!/^\d{6}$/.test(value)) score -= 6;
    }
    if (kind === "digits" && /^(19|20)\d{2}$/.test(value)) score -= 6;
    candidates.push({ value, index, score });
  };

  let m: RegExpExecArray | null;
  const isDigit = (ch: string | undefined) => ch !== undefined && ch >= "0" && ch <= "9";
  // A number that is part of a longer number or a decimal ("3.14", "1234567") is not a code.
  const badLeft = (index: number) => isDigit(text[index - 1]) || (text[index - 1] === "." && isDigit(text[index - 2]));
  const badRight = (end: number) => isDigit(text[end]) || (text[end] === "." && isDigit(text[end + 1]));

  const grouped = /(\d{3})[ -](\d{3})/g;
  while ((m = grouped.exec(text)) !== null) {
    if (badLeft(m.index) || badRight(m.index + m[0].length)) continue;
    add(m[1] + m[2], m.index, "grouped");
  }

  const digits = /\d{4,8}/g;
  while ((m = digits.exec(text)) !== null) {
    if (badLeft(m.index) || badRight(m.index + m[0].length)) continue;
    add(m[0], m.index, "digits");
  }

  const prefixed = /\b([A-Z]{1,3}-\d{3,6})\b/g;
  while ((m = prefixed.exec(text)) !== null) add(m[1], m.index, "prefixed");

  const alnum = /\b[A-Z0-9]{6,8}\b/g;
  while ((m = alnum.exec(text)) !== null) {
    const token = m[0];
    if (!/[0-9]/.test(token) || !/[A-Z]/.test(token)) continue;
    add(token, m.index, "alnum");
  }

  candidates.sort((a, b) => b.score - a.score || a.index - b.index);
  const best = candidates[0];
  if (!best) return null;
  // Thresholds: with a keyword nearby, 4-char numeric codes and alphanumerics qualify;
  // without one only a strong 6-digit candidate does.
  const near = hasKeywordNear(text, best.index, best.value.length, 90);
  if (near >= 0 ? best.score >= 8 : best.score >= 9) return best.value;
  return null;
}

const URL_RE = /https?:\/\/[^\s<>"'`）)】\]}，。；、！？]+/gi;
const SKIP_LINK = /unsubscribe|opt[-\s]?out|preferences|privacy|terms|legal|help|support|faq|twitter\.com|facebook\.com|instagram\.com|linkedin\.com\/(?:share|sharearticle)|youtube\.com|apps\.apple\.com|play\.google\.com|(?:^|[/._-])(?:open|track|pixel|beacon)(?:[/._?-]|$)|\.(?:png|jpe?g|gif|webp|svg|css|js|woff2?|ico)(?:\?|$)/i;
const LINK_POSITIVE = /verify|verification|confirm|activate|activation|validate|validation|auth|login|signin|sign-in|magic|token|reset|password|security|email|account|action|callback/i;
const ANCHOR_POSITIVE = /验证|确认|激活|登录|点击|继续|重置|设置密码|verify|confirm|activate|sign\s?in|log\s?in|click|continue|reset|accept|validate/i;

interface LinkCandidate {
  url: string;
  index: number;
  score: number;
}

function cleanUrl(url: string): string {
  return url.replace(/[.,;:!?)\]}'"]+$/g, "").replace(/&amp;/g, "&");
}

/** Finds the most likely verification link in `text` (or `html`), or null. */
export function extractLink(text: string, html?: string | null): string | null {
  const candidates: LinkCandidate[] = [];
  const seen = new Set<string>();

  const scan = (source: string) => {
    const re = new RegExp(URL_RE.source, URL_RE.flags);
    let m: RegExpExecArray | null;
    while ((m = re.exec(source)) !== null) {
      const url = cleanUrl(m[0]);
      if (seen.has(url)) continue;
      seen.add(url);
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        continue;
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      const target = (parsed.hostname + parsed.pathname + parsed.search).toLowerCase();
      if (SKIP_LINK.test(target)) continue;

      let score = 0;
      if (parsed.protocol === "https:") score += 1;
      if (/verify|verification|confirm|activate|validate/i.test(target)) score += 6;
      else if (LINK_POSITIVE.test(target)) score += 3;
      // Long opaque token segments in the path or query are typical of verification links.
      if (/[a-z0-9_-]{20,}/i.test(parsed.pathname + parsed.search)) score += 2;
      if (parsed.searchParams.has("token") || parsed.searchParams.has("code") || parsed.searchParams.has("o") || parsed.searchParams.has("t")) score += 1;

      const before = text.slice(Math.max(0, m.index - 140), m.index);
      const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
      if (ANCHOR_POSITIVE.test(before) || ANCHOR_POSITIVE.test(after)) score += 4;

      if (url.length < 120) score += 1;
      candidates.push({ url, index: m.index, score });
    }
  };

  scan(text);
  if (candidates.length === 0 && html) {
    const hrefs: string[] = [];
    const hrefRe = /href\s*=\s*["']([^"']+)["']/gi;
    let h: RegExpExecArray | null;
    while ((h = hrefRe.exec(html)) !== null) hrefs.push(h[1].replace(/&amp;/g, "&"));
    scan(hrefs.join(" \n "));
  }

  candidates.sort((a, b) => b.score - a.score || a.url.length - b.url.length);
  const best = candidates[0];
  if (!best || best.score < 6) return null;
  return best.url;
}

function makeSnippet(text: string, code: string | null): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (code) {
    const idx = clean.indexOf(code);
    if (idx >= 0) {
      const from = Math.max(0, idx - 24);
      const piece = clean.slice(from, idx + code.length + 24).trim();
      return piece.length > 72 ? piece.slice(0, 72) + "…" : piece;
    }
  }
  return clean.length > 72 ? clean.slice(0, 72) + "…" : clean;
}

/**
 * Scans a raw message and returns the sender, the best code and the best
 * verification link. Codes win over links when a message holds both.
 */
export function parseVerification(message: RawMessage): ParsedVerification {
  const sender = senderDisplayName(message.from);
  const text = (message.text ?? "").trim() || (message.html ? stripHtml(message.html) : "");
  const subject = (message.subject ?? "").trim();

  // Scan the body first; the subject is a fallback for codes and links.
  let code = extractCode(text);
  if (!code && subject) code = extractCode(subject);
  let link = extractLink(text, message.html);
  if (!link && subject) link = extractLink(subject, null);

  const kind: VerificationKind | null = code ? "code" : link ? "link" : null;
  const snippet = subject || makeSnippet(text, code);

  return {
    senderName: sender.name,
    senderAddress: sender.address,
    code,
    link: kind === "link" ? link : link, // keep both; callers choose by kind
    kind,
    subject,
    snippet,
  };
}
