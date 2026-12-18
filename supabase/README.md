# Luna Supabase 后端

未配置 Supabase 时，App 运行在演示模式（本地模拟登录、绑定和验证码流）。要接入真实数据，按下面步骤配置。

## 1. 数据库

在 Supabase SQL Editor 执行 `migrations/0001_init.sql`，或使用 CLI：

```bash
supabase link --project-ref <你的项目引用>
supabase db push
```

它创建：

- `profiles`：GitHub OAuth 用户资料。
- `email_accounts`：已绑定的 Gmail；Google token 用 AES-GCM 加密保存，列级权限禁止客户端直接读取。
- `verification_items`：验证码 / 验证链接；(user_id, message_id) 唯一，避免 Gmail 重扫产生重复。
- `oauth_states` / `gmail_subscriptions`：仅 Edge Function 的 service role 可访问。
- 全部表开启 RLS：用户只能读写自己的行。
- `verification_items` 加入 `supabase_realtime` publication，新邮件 INSERT 会实时推给 App。

## 2. Supabase Auth

1. Authentication → Providers → GitHub，启用并填入 GitHub OAuth App 的 Client ID / Secret。
2. GitHub OAuth App 的 callback 填 `<SUPABASE_URL>/auth/v1/callback`。
3. Authentication → URL Configuration：
   - Site URL：本机开发可用 `http://localhost:8790`。
   - Redirect URLs 加入 `luna://auth/callback`、`luna://auth/callback/*`（桌面/移动端）以及 web 调试地址。
4. 把项目 URL 和 publishable/anon key 写入 `src/config.ts`：

```ts
export const SUPABASE_URL = "https://<ref>.supabase.co";
export const SUPABASE_ANON_KEY = "<anon or publishable key>";
```

## 3. Google OAuth

1. 在 Google Cloud Console 创建 OAuth 客户端（Web 应用）。
2. 授权重定向 URI 填：

   ```text
   https://<ref>.supabase.co/functions/v1/gmail-oauth/callback
   ```

3.  scopes 只需 `gmail.readonly` 与 `userinfo.email`（Edge Function 已内置）。
4. 设置 Supabase secrets：

```bash
supabase secrets set \
  GOOGLE_CLIENT_ID=xxx.apps.googleusercontent.com \
  GOOGLE_CLIENT_SECRET=xxx \
  GMAIL_TOKEN_ENCRYPTION_KEY="$(openssl rand -base64 32)"
```

`GMAIL_TOKEN_ENCRYPTION_KEY` 必须解码为 32 字节。妥善保存：更换后已保存的 Gmail 授权无法解密，需要重新绑定。

## 4. Gmail 实时推送（可选但推荐）

没有 Pub/Sub 时，App 仍会在登录、打开收件箱和手动「同步」时调用 `sync-gmail`；新邮件不会主动到达。

配置后，Gmail 新信会通过 Pub/Sub 调用 `gmail-pubsub`，它再执行同步并写入数据库，Realtime 把新行推给 App：

```text
新邮件 → Gmail watch → Pub/Sub → gmail-pubsub → syncAccount → verification_items INSERT → Supabase Realtime → 胶囊 / 系统通知
```

1. 创建 Pub/Sub topic，并记下完整名称 `projects/<number>/topics/<topic>`。
2. 创建 Push subscription，Endpoint 为：

   ```text
   https://<ref>.supabase.co/functions/v1/gmail-pubsub?token=<自定义随机密钥>
   ```

3. 给 Gmail push 服务账号 `service-<project-number>@gcp-sa-gmail-push.iam.gserviceaccount.com` 授予该 topic 的 `Pub/Sub Publisher` 角色。
4. 再设置两个 secret：

```bash
supabase secrets set \
  GMAIL_PUBSUB_TOPIC=projects/<number>/topics/<topic> \
  GMAIL_PUBSUB_SECRET=<与 URL 中 token 相同的值>
```

`gmail-oauth/callback` 在绑定成功后自动注册 watch；watch 约 7 天过期，`sync-gmail` 在每次同步时会按需续期。

## 5. 部署 Edge Functions

```bash
supabase functions deploy gmail-oauth
supabase functions deploy sync-gmail
supabase functions deploy gmail-watch
supabase functions deploy gmail-pubsub
```

`config.toml` 中 `gmail-pubsub` 的 `verify_jwt = false`；其余函数仍要求 App 携带 Supabase JWT，函数内部还会再校验一次用户身份。

## 函数说明

| 函数 | 作用 |
| --- | --- |
| `gmail-oauth/start` | 校验调用者 JWT，保存 state，返回 Google 授权 URL（PKCE 风格的一次性 state）。 |
| `gmail-oauth/callback` | 用 code 换取 token，读取 Gmail profile，加密保存 token 与 historyId，跳回 `luna://email/callback`。 |
| `sync-gmail` | 用 historyId 或最近 7 天搜索找新信，解析验证码 / 链接，去重写入 `verification_items`。 |
| `gmail-watch` | 手动注册 / 续期 Gmail watch，返回过期时间。 |
| `gmail-pubsub` | 校验共享密钥，解码 Gmail 通知，找到对应邮箱并触发同步。 |
