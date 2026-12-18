# Luna

基于 [Native Shell](https://nsh.dev/zh-CN/) 的多平台验证码助手。统一收集 Gmail 验证码、验证链接和短信验证码，在桌面顶部胶囊或手机系统通知中即时提醒。

> 当前默认运行在**演示模式**：无需后端即可体验登录、绑定 Google 邮箱、验证码识别、列表、复制、桌面胶囊与移动通知。接入真实 Supabase 见 [`supabase/README.md`](supabase/README.md)。

## 功能

- GitHub OAuth 登录（Supabase Auth，PKCE 流程）；演示模式一键模拟登录。
- 绑定 Google / Gmail 邮箱；演示模式模拟授权。
- 验证码 / 验证链接解析：识别发件人、数字码、分组码、字母数字码、验证链接，过滤退订 / 跟踪链接。
- 桌面（macOS / Windows / Linux / web）：顶部居中胶囊提醒；刘海屏 Mac 自动贴合刘海。
- 移动端（iOS / Android）：系统通知；点击通知回到首页并定位到对应验证码。
- 首页列表：全部 / 验证码 / 链接筛选，相对时间（刚刚、5 分钟前、半小时前、N 小时前、很久），一键复制验证码 / 链接，Toast 反馈。
- shadcn 风格主题 token，浅色 / 深色自适应。
- Supabase Realtime 订阅新行，Gmail Pub/Sub 推送触发同步。

## 快速开始

环境：macOS arm64，Node/Bun 可用（安装 NSH 用），`nsh 0.10.0`。

```bash
cd /Users/lucas/Projects/Luna
nsh run .                       # 桌面开发主机
nsh run . --target ios          # iOS 模拟器（需安装相应组件）
nsh run . --target android      # Android 设备 / 模拟器
nsh run . --target web          # 浏览器
```

演示模式流程：点击「使用 GitHub 登录」→ 进入收件箱 → 到「邮箱」点击「绑定 Google 邮箱」并允许 → 回到首页查看示例数据 → 点击「模拟新邮件」触发胶囊 / 系统通知。

## 校验

```bash
nsh check .                     # TypeScript / 资源检查
nsh test .                      # 无头功能测试（逻辑、通知、胶囊、解析器）
```

无头测试只验证行为，不使用截图。视觉检查请在真实目标上单独运行（此时不要使用 `modules` stub）：

```bash
nsh test App.test.tsx --target macos
```

截图检查脚本示例（临时测试文件）：

```tsx
import { open, test } from "nsh/test";

test("visual", async () => {
  const app = await open("./App.tsx", { width: 1080, height: 720, platform: "macos", colorScheme: "light" });
  await app.waitFor("登录 Luna");
  await app.press("sign-in-github");
  await app.waitFor("simulate-incoming");
  await app.window("main").screenshot("/tmp/luna-inbox.png");
});
```

执行：`nsh test /tmp/visual.test.tsx --target macos`（入口路径按实际位置调整）。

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
nsh.json                 平台能力、URL scheme、窗口与主题配置
theme.json               shadcn 风格语义 token（含刘海胶囊配色）
src/
  config.ts              Supabase 配置；留空即演示模式
  types.ts               领域模型与 Supabase row 类型
  store.ts               状态与业务编排（登录、绑定、通知、胶囊、Realtime）
  lib/parser.ts          验证码 / 链接解析
  lib/capsule.ts         顶部居中与刘海屏窗口定位
  lib/time.ts            相对时间文案
  services/              Supabase REST/Auth、Realtime、演示数据
  ui/                    Button / Badge / Avatar / Switch / Surface / Icon
  components/            侧栏、TabBar、列表项、Dialog、Toast、胶囊 UI
  pages/                 登录、收件箱、邮箱、设置
supabase/
  migrations/0001_init.sql   数据库、RLS、Realtime
  functions/                 Gmail OAuth、同步、watch、Pub/Sub
  README.md                  后端配置指南
```

## 真实后端

1. 按 [`supabase/README.md`](supabase/README.md) 创建项目、执行 migration、部署 Edge Functions。
2. 把 `SUPABASE_URL` 和 `SUPABASE_ANON_KEY` 填入 `src/config.ts`。
3. 启动 App，GitHub 登录 → 绑定 Google 邮箱 → Gmail 新信经 Pub/Sub / 手动同步写入数据库 → Realtime 触发胶囊或系统通知。

演示模式与真实模式由 `SUPABASE_CONFIGURED` 自动判断，无需改业务代码。
