# Luna Cloudflare 后端

Luna 的真实后端运行在 Cloudflare 上：

- **Supabase Auth**：Google OAuth 登录/注册与会话管理（App 直连 Supabase Auth，Worker 校验 access token）。
- **Workers**：API、Gmail 绑定 OAuth、邮件收发入口与定时任务。
- **D1**：账号、会话、邮箱绑定、验证码记录与登录验证码。
- **Durable Objects**：每个用户一个 `UserHub`，通过 WebSocket 把新验证码实时推送到所有在线设备。
- **Cloudflare Email Service**：发送登录验证码邮件（`send_email` 绑定，发件人 `login@luna.mysonar.app`）。
- **Cloudflare Email Routing + Email Workers**：接收转发邮件，为 QQ 邮箱 / 163 邮箱 / Outlook 等任意邮箱提供通用关联能力。

域名规划：API 与邮件都使用 `luna.mysonar.app`（根域名为 `mysonar.app`）。

## 1. 安装与登录

```bash
cd cloudflare
npm install
npx wrangler login
npx wrangler whoami
```

## 2. 创建 D1 并初始化表结构

```bash
npx wrangler d1 create luna-db
```

把命令返回的 `database_id` 填入 `wrangler.jsonc` 的 `d1_databases[0].database_id`（替换 `REPLACE_WITH_YOUR_D1_DATABASE_ID`）。

```bash
npm run db:migrate:remote
```

## 3. 设置 Worker secrets

```bash
# 32 字节 AES-GCM 密钥，用于加密 Gmail token
npx wrangler secret put TOKEN_ENCRYPTION_KEY     # 值：openssl rand -base64 32
# 登录验证码 HMAC 密钥
npx wrangler secret put OTP_SECRET               # 值：openssl rand -hex 32
# Google OAuth Web 客户端
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
# Gmail Pub/Sub 推送回调的共享密钥（见第 6 步）
npx wrangler secret put GMAIL_PUBSUB_SECRET      # 值：openssl rand -hex 24
```

## 4. 部署

```bash
npm run deploy
```

`wrangler.jsonc` 中的 `routes` 会把 `luna.mysonar.app` 作为 Custom Domain 绑定到 Worker，部署时会自动在 `mysonar.app` 区域创建 DNS 记录（需要该域名已接入同一 Cloudflare 账号）。

自检：

```bash
curl https://luna.mysonar.app/api/health
# {"ok":true,"name":"luna-api",...}
```

## 5. 配置 Cloudflare 邮件能力（登录发信 + 转发地址收信）

### 5.1 Email Service（发登录验证码）

在 Cloudflare 控制台进入 **Email → Email Service**（若尚未开通按引导开通），添加并验证发信域名。本项目当前同时为 `luna.mysonar.app` 与根域 `mysonar.app` 开启了 Email Sending（实测只开三级域名时发送仍报 `recipient_plan_restricted`，同时开启根域后 `login@luna.mysonar.app` 可正常发送到已验证目标地址；如果删除根域配置请先回归测试）。

```bash
npx wrangler email sending enable mysonar.app
npx wrangler email sending enable luna.mysonar.app
```

Worker 的 `send_email` 绑定名为 `EMAIL`，默认发件地址是 `login@luna.mysonar.app`（`wrangler.jsonc` 中的 `MAIL_FROM`，显示名为 Luna）。如果控制台只允许根域名发信，把 `MAIL_FROM` 改成 `login@mysonar.app` 并重新部署即可。

> **Workers Free 套餐限制**：带 sending domain 时只能发送到账号内「已验证的目标地址」（Email Routing → Destination Addresses）。普通用户注册登录需要向任意邮箱发验证码，必须升级到 Workers Paid（$5/月），或改用其他发信服务（Resend / SES 等）替换 `src/auth.ts` 里的 `env.EMAIL.send`。

### 5.2 Email Routing（接收转发邮件）

在 Cloudflare 控制台进入 **Email → Email Routing**，为域名启用 Email Routing 并添加 MX / TXT 记录，然后：

1. **Routing rules → Catch-all address** 选择 **Send to a Worker**，目标为 `luna-api`（CLI 校验只允许 forward/drop，若用 CLI 需直接调 API 设置 worker action；本仓库已配置好）。
2. 在 Luna App 的「邮箱」页面点击「生成转发地址」，得到形如 `u_<20位十六进制>@mysonar.app` 的地址。
3. 在 QQ 邮箱 / 163 邮箱 / Outlook 等原邮箱里开启「自动转发」到该地址即可。

> Cloudflare Email Routing 的 Catch-all 只支持根域名，因此转发地址使用 `@mysonar.app`；API 与登录发信用的是 `luna.mysonar.app`（`MAIL_DOMAIN` 在 `wrangler.jsonc` 中配置为 `mysonar.app`）。若以后想用 `@luna.mysonar.app` 收信，需要为每个转发地址单独创建 literal 规则的 Email Worker 路由（当前未启用）。

## 6. 配置 Google OAuth 与 Gmail 推送

1. 在 Google Cloud Console 创建项目并启用 **Gmail API**。
2. **Google Auth Platform**：当前项目为个人模式（仅创建者可用、无需验证）。公开给其他用户前需要发布应用并完成 Google 验证（`gmail.readonly` 为受限权限）。
3. **Clients → Create client → Web application**，Authorized redirect URIs 填两个：
   - `https://luna.mysonar.app/api/oauth/google/callback`（Worker 的 Gmail 只读绑定）
   - `https://ucczflzlfrmozqfgehej.supabase.co/auth/v1/callback`（Supabase Auth 的 Google 登录，在 Supabase Dashboard → Authentication → Providers → Google 中填入同一 Client ID/Secret）
4. 把 Client ID / Client Secret 写入 secrets：

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
5. （推荐，实时推送）创建 Pub/Sub：
   - 创建 topic，例如 `projects/<project-id>/topics/luna-gmail`。
   - 给 `service-<project-number>@gcp-sa-gmail-push.iam.gserviceaccount.com` 授予该 topic 的 **Pub/Sub Publisher** 角色。
   - 创建 Push subscription，Endpoint 填：
     ```text
     https://luna.mysonar.app/api/hooks/gmail-pubsub?token=<GMAIL_PUBSUB_SECRET 的值>
     ```
   - 设置 topic：

     ```bash
     npx wrangler secret put GMAIL_PUBSUB_TOPIC
     # 值：projects/<project-id>/topics/luna-gmail
     ```
   - 未配置 Pub/Sub 时也可以工作：Cron 每 5 分钟拉取一次新邮件。

> 注意：`gmail.readonly` 属于 Google 受限权限。Testing 状态下测试账号的 refresh token 约 7 天过期，过期后邮箱会显示「需重新授权」，重新绑定即可；正式开放给普通用户前需要通过 Google OAuth 验证（含 CASA 评估）。

## 7. 本地开发

```bash
cp .dev.vars.example .dev.vars   # 填入测试密钥；DEV_OTP_MODE=1 时验证码直接返回 devCode 且不发信
npm run db:migrate:local
npm run dev -- --port 8787
```

本地测试登录：

```bash
curl -X POST http://127.0.0.1:8787/api/auth/request-code -H 'Content-Type: application/json' -d '{"email":"you@example.com"}'
# 返回 { "ok": true, "expiresInSeconds": 600, "devCode": "123456" }
curl -X POST http://127.0.0.1:8787/api/auth/verify-code -H 'Content-Type: application/json' -d '{"email":"you@example.com","code":"123456"}'
```

App 端在 `src/config.ts` 的 `API_BASE_URL` 指向 `https://luna.mysonar.app`。若要在真机/桌面端连本地 Worker，把 `API_BASE_URL` 临时改成 `http://127.0.0.1:8787`（`API_CONFIGURED` 只接受 https 时需同步调整）并在 `nsh.json` 的 `capabilities.network.hosts` 加入相应 host。

## 8. 设计与实现说明

- **登录注册**：由 **Supabase Auth** 负责。App 先调用 `POST /api/auth/session/start` 把 PKCE verifier 加密登记到 D1（`auth_pending_sessions`），再打开 Supabase authorize URL（`redirect_to=https://luna.mysonar.app/api/auth/supabase/callback?h=<handle>`）。用户在浏览器完成 Google 登录后，Worker 回调 `/api/auth/supabase/callback` 用 code + verifier 向 Supabase 换取 session 并加密暂存，浏览器显示「登录成功，请回到 Luna」；App 同时轮询 `GET /api/auth/session/poll?handle=...` 一次性取回 Supabase session（access_token / refresh_token）。这样不依赖 `luna://` 自定义 scheme，开发宿主/浏览器/打包端都能完成登录。Supabase 项目 `ucczflzlfrmozqfgehej` 的 Google Provider 已配置，Redirect URLs 已加入 `https://luna.mysonar.app/**`（`luna://auth/callback` 保留但不再使用）。
- **Worker 鉴权**：每个 API 请求的 `Authorization: Bearer <supabase access_token>` 都会由 `src/auth.ts` 调用 `\${SUPABASE_URL}/auth/v1/user` 校验，再按 `supabase_user_id`（旧账号按邮箱关联）找到/创建 D1 `users` 行。App 在 access token 即将过期时用 refresh_token 刷新。
- **Gmail 绑定**：`POST /api/accounts/google/start` 返回 Google 授权 URL，回调 `/api/oauth/google/callback` 在 Worker 内换 token 并渲染「Gmail 绑定成功」HTML 页面；App 在绑定等待期间每 1.5 秒轮询账户列表，发现新邮箱后结束等待并刷新收件箱。
- **旧登录接口**：先前自定义的 Worker Google 登录与邮箱验证码登录接口已移除，表中 `sessions / login_codes` 仅保留兼容不再使用。
- **多端一致**：会话由 Supabase Auth 按设备签发；邮箱绑定、验证码都在服务端按 `user_id` 存储。任意设备登录同一账号即可看到已绑定邮箱，无需重新授权。Settings 的「退出登录 / 退出所有设备」调用 Supabase logout（local / global）。
- **Gmail**：`POST /api/accounts/google/start` 生成一次性 state；回调在 Worker 内换 token、加密存 D1、注册 `users.watch`。Sync 优先用 historyId，失败时回退最近 7 天搜索，解析后走统一入库管道。
- **转发地址**：`POST /api/accounts/forwarding` 生成随机 `u_...@luna.mysonar.app`；Worker 的 `email()` 处理器用 `postal-mime` 解析 MIME、去重（`fwd:<message-id>`）并入库。不保存任何第三方邮箱密码。
- **Provider 扩展**：`src/providers/index.ts` 是适配层入口，`email_accounts.provider` 已允许 `google / forwarding / outlook / imap`。后续接 Outlook（Microsoft Graph OAuth）或 QQ/163（IMAP + 授权码）只需新增 provider 模块并复用 `src/inbound.ts` 的解析、去重、入库与推送管道，不需要改 App 数据模型。
- **实时推送**：`GET /api/realtime?token=...` 校验会话后转发到对应用户的 `UserHub` Durable Object（WebSocket Hibernation API）；新 item 入库后 Worker 向 DO 推送广播。App 断线时指数退避重连，并以 30 秒轮询兜底。
- **定时任务**（`*/5 * * * *`）：清理 30 天前验证码、过期登录验证码/会话/state；续期即将过期的 Gmail watch；未配置 Pub/Sub 或推送失效时兜底拉取 Gmail。
- **数据表**：`users / sessions / login_codes / email_accounts / oauth_states / verification_items`，见 `migrations/0001_init.sql`。所有查询都带 `user_id` 条件隔离账号数据，token 与第三方授权字段只存在 Worker 侧、API 从不返回。

## 9. API 一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| — | Supabase Auth `/auth/v1/*` | 登录/注册/会话由 Supabase 管理（App 直连 token / refresh / logout） |
| POST | `/api/auth/session/start` | 登记 PKCE verifier（加密存 D1） |
| GET | `/api/auth/supabase/callback?h=...` | 浏览器回调：换取并暂存 Supabase session，返回成功页 |
| GET | `/api/auth/session/poll?handle=...` | App 轮询一次性取回 Supabase session |
| GET | `/api/me` | 当前用户（校验 Supabase access token） |
| GET | `/api/accounts` | 已绑定邮箱列表 |
| POST | `/api/accounts/google/start` | 获取 Google 授权 URL |
| GET | `/api/oauth/google/callback` | Gmail 绑定 OAuth 回调 |
| POST | `/api/accounts/forwarding` | 生成 Cloudflare 转发地址 |
| POST | `/api/accounts/sync` | 立即同步 Gmail |
| DELETE | `/api/accounts/:id` | 解绑邮箱并删除其验证码 |
| GET | `/api/items` | 最近 80 条验证码/链接 |
| PATCH | `/api/items/:id/read` | 标记已读 |
| GET | `/api/realtime?token=...` | WebSocket 实时推送 |
| POST | `/api/hooks/gmail-pubsub?token=...` | Gmail Pub/Sub 推送 |
