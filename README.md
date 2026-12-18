# Luna

基于 [Native Shell](https://nsh.dev/zh-CN/) 的多平台验证码助手。统一收集 Gmail 验证码、验证链接和短信验证码，在桌面顶部胶囊或手机系统通知中即时提醒。

> 登录/注册使用 **Supabase Auth**（Google OAuth PKCE），业务后端使用 **Cloudflare**：Workers + D1 + Durable Objects + Cloudflare Email Routing / Email Service。当前默认 API 地址为 `https://luna.mysonar.app`；设置 `host.params.demo = true`（测试使用）时运行本地演示模式。部署步骤见 [`cloudflare/README.md`](cloudflare/README.md)。

## 功能

- Supabase Auth 登录 / 注册：使用 Google 账号一键登录（PKCE 流程），首次登录自动创建账号；浏览器回调到 Worker 的成功页，App 轮询取回 Supabase 会话（不依赖自定义 URL scheme）；由 Supabase 管理会话与刷新，支持退出当前设备 / 退出所有设备；Cloudflare Worker 每个请求都会向 Supabase Auth 校验 access token。
- 多邮箱渠道：Gmail（Google OAuth 只读绑定，Worker 回调成功后 App 轮询账户列表完成绑定）、通用 Cloudflare 转发地址（QQ 邮箱 / 163 邮箱 / Outlook 等任意邮箱开启自动转发即可）；适配层已为后续 Outlook / IMAP 原生渠道预留。
- 同一账号多端同步：邮箱绑定与验证码存储在服务端账号下，换设备登录无需重新关联邮箱；新验证码通过 Durable Objects WebSocket 实时推送到所有在线设备（断线时 30 秒轮询兜底）。
- 验证码 / 验证链接解析：识别发件人、数字码、分组码、字母数字码、验证链接，过滤退订 / 跟踪链接。
- 桌面（macOS / Windows / Linux / web）：顶部居中胶囊提醒；刘海屏 Mac 自动贴合刘海。
- 移动端（iOS / Android）：系统通知；点击通知回到首页并定位到对应验证码。
- 首页列表：全部 / 验证码 / 链接筛选，相对时间（刚刚、5 分钟前、半小时前、N 小时前、很久），一键复制验证码 / 链接，Toast 反馈。
- shadcn 风格主题 token，浅色 / 深色自适应。
- Gmail 新邮件：Gmail watch + Pub/Sub 推送到 Worker（可选），Cron 兜底同步与续期。
- 验证码 30 天自动清理；移除旧 Supabase 后端。

## 快速开始

环境：macOS arm64，Node/Bun 可用（安装 NSH 用），`nsh 0.10.0`。

```bash
cd /Users/lucas/Projects/Luna
nsh run .                       # 桌面开发主机
nsh run . --target ios          # iOS 模拟器（需安装相应组件）
nsh run . --target android      # Android 设备 / 模拟器
nsh run . --target web          # 浏览器
```

演示模式流程：`host.params.demo = true` 时，点击「使用 Google 继续」（本地模拟登录）→ 进入收件箱 → 到「邮箱」绑定 Google 邮箱（模拟授权）或生成演示转发地址 → 回到首页点击「模拟新邮件」触发胶囊 / 系统通知。

## 校验

```bash
nsh check .                     # TypeScript / 资源检查
nsh test .                      # 无头功能测试（逻辑、通知、胶囊、解析器）
```

无头测试只验证行为，不使用截图。视觉检查请在真实目标上单独运行（此时不要使用 `modules` stub）：

```bash
nsh test App.test.tsx --target macos
```

Cloudflare Worker 单独校验：

```bash
cd cloudflare
npm run check                   # tsc --noEmit + wrangler deploy --dry-run
npm run db:migrate:local        # 本地 D1 迁移验证
```

## 打包

```bash
nsh package . --target macos
nsh package . --target web
nsh package . --target windows
nsh package . --target linux
nsh package . --target ios-simulator
nsh package . --target android
```

iOS 真机 / Android 发布签名需额外提供 `--sign` / `--profile` / keystore。

## 目录结构

```text
App.tsx                  主窗口 + 桌面胶囊 popup 窗口
nsh.json                 平台能力、URL scheme、网络白名单（luna.mysonar.app）、窗口与主题配置
theme.json               shadcn 风格语义 token（含刘海胶囊配色）
src/
  config.ts              API 地址与 Supabase Auth 配置；API 默认 https://luna.mysonar.app
  types.ts               领域模型
  store.ts               状态与业务编排（登录注册、绑定、通知、胶囊、实时同步）
  lib/parser.ts          验证码 / 链接解析
  lib/capsule.ts         顶部居中与刘海屏窗口定位
  lib/time.ts            相对时间文案
  services/api.ts        Cloudflare Worker REST 客户端
  services/supabase-auth.ts  Supabase Auth（Google OAuth PKCE 登录、刷新、退出）
  services/realtime.ts   Durable Object WebSocket + 轮询兜底
  services/demo.ts       演示数据
  ui/                    Button / Badge / Avatar / Switch / Surface / Icon
  components/            侧栏、TabBar、列表项、Dialog、Toast、胶囊 UI
  pages/                 登录、收件箱、邮箱、设置
cloudflare/
  wrangler.jsonc         Worker / D1 / Durable Object / send_email / Cron 配置
  migrations/0001_init.sql
  src/index.ts           API 路由、Gmail OAuth 回调、Pub/Sub hook、Cron、邮件入口
  src/auth.ts            校验 Supabase access token 并关联 D1 用户
  src/realtime.ts        UserHub Durable Object + 推送
  src/providers/         google（Gmail OAuth/同步）、forwarding（Email Routing 收信）
  src/parser.ts          服务端验证码解析
  README.md              域名、域名邮箱、Google OAuth、Pub/Sub 部署指南
```

## 真实后端

1. 按 [`cloudflare/README.md`](cloudflare/README.md) 创建 D1、设置 secrets、部署 Worker 到 `luna.mysonar.app`，并在 Cloudflare 配置 Email Service（发信）与 Email Routing（转发地址收信）。
2. 在 Google Cloud 配置 OAuth 客户端（回调 `https://luna.mysonar.app/api/oauth/google/callback`）与可选的 Pub/Sub 推送。
3. 启动 App：点击「使用 Google 继续」完成 Google OAuth 登录/注册 → 「邮箱」页绑定 Gmail 或生成转发地址（QQ/163/Outlook 等在原邮箱开启自动转发到该地址）→ 新邮件写入 D1 → Durable Object 推送到所有在线设备 → 胶囊 / 系统通知。
4. 同一账号在任意新设备用 Google 登录，已绑定邮箱与验证码自动同步，无需重新关联。
