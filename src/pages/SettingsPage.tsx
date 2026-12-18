import type { JSX } from "nsh";
import { Scroll, Text, View } from "nsh";
import { displays } from "nsh/desktop";
import { APP_BUILD, APP_VERSION } from "../config";
import {
  currentUser,
  isDemo,
  isDesktop,
  notificationPermission,
  requestNotificationPermission,
  sendTestAlert,
  setSetting,
  settings,
  signOut,
  signOutEverywhere,
} from "../store";
import { PageHeader } from "../components/PageHeader";
import { Avatar } from "../ui/Avatar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { Separator } from "../ui/Surface";
import { Switch as SwitchControl } from "../ui/Switch";

function SettingRow(props: { icon: IconName; title: string; description: string; children?: JSX.Element; isLast?: boolean }) {
  return (
    <View class="flex-row items-center gap-3.5 px-4 py-4" classList={{ "border-b border-border": props.isLast === false }}>
      <View class="size-9 rounded-lg bg-muted items-center justify-center shrink-0">
        <Icon name={props.icon} size={17} class="tint-muted-foreground" />
      </View>
      <View class="flex-1 gap-0.5 min-w-0">
        <Text class="text-sm font-medium text-foreground">{props.title}</Text>
        <Text class="text-[13px] text-muted-foreground leading-relaxed">{props.description}</Text>
      </View>
      <View class="flex-row items-center gap-2 shrink-0">{props.children}</View>
    </View>
  );
}

function SectionLabel(props: { text: string }) {
  return <Text class="px-1 text-xs font-medium tracking-wide text-muted-foreground">{props.text}</Text>;
}

/** Settings: notifications, capsule/notch status, general info and account. */
export function SettingsPage() {
  const s = () => settings();
  const user = () => currentUser();
  const permission = () => notificationPermission();
  const hasNotch = () => displays().some((display) => display.cutouts.length > 0);

  return (
    <View class="flex-1 min-w-0 bg-background">
      <PageHeader title="设置" description="通知、外观与账户。" />
      <Scroll style={{ flex: 1 }}>
        <View class={isDesktop ? "w-full max-w-3xl self-center px-8 py-6 gap-6" : "w-full px-4 py-4 gap-5"}>
          {/* Notifications */}
          <View class="gap-2">
            <SectionLabel text="通知" />
            <View class="rounded-xl border border-border bg-card overflow-hidden">
              <If
                when={isDesktop}
                else={
                  <SettingRow icon="smartphone" title="系统通知" description="收到新的验证码时发送系统通知，点击通知直接回到首页并定位到该验证码。" isLast={false}>
                    <SwitchControl
                      checked={s().mobileNotifications}
                      onChange={({ checked }) => setSetting("mobileNotifications", checked)}
                      accessibilityLabel="系统通知"
                      testID="switch-mobile-notifications"
                    />
                  </SettingRow>
                }
              >
                <SettingRow
                  icon="monitor"
                  title="桌面胶囊提醒"
                  description="收到新的验证码时，在屏幕顶部居中显示胶囊提示，可一键复制或打开链接。"
                  isLast={false}
                >
                  <SwitchControl
                    checked={s().desktopCapsule}
                    onChange={({ checked }) => setSetting("desktopCapsule", checked)}
                    accessibilityLabel="桌面胶囊提醒"
                    testID="switch-desktop-capsule"
                  />
                </SettingRow>
                <SettingRow
                  icon="bell"
                  title="刘海屏适配"
                  description={
                    hasNotch()
                      ? "检测到刘海屏：胶囊会自动贴合刘海显示，看起来像从刘海里长出来。"
                      : "当前屏幕没有刘海：胶囊会以胶囊形态显示在屏幕顶部居中。"
                  }
                  isLast={false}
                >
                  <Badge variant={hasNotch() ? "success" : "outline"}>{hasNotch() ? "已适配刘海" : "顶部居中"}</Badge>
                </SettingRow>
              </If>

              <If
                when={isDesktop}
                else={
                  <SettingRow icon="shield-check" title="通知权限" description="系统通知需要你的授权，未授权时不会打扰你。">
                    <Badge
                      variant={
                        permission() === "granted" ? "success" : permission() === "denied" ? "destructive" : "outline"
                      }
                    >
                      {permission() === "granted"
                        ? "已允许"
                        : permission() === "denied"
                          ? "已拒绝"
                          : permission() === "unavailable"
                            ? "不可用"
                            : "未授权"}
                    </Badge>
                    <If when={permission() !== "granted"}>
                      <Button variant="outline" size="sm" onPress={() => requestNotificationPermission()} testID="request-permission">
                        <Text class="text-[13px] font-medium text-inherit">开启通知</Text>
                      </Button>
                    </If>
                  </SettingRow>
                }
              >
                <SettingRow icon="sparkles" title="发送测试提醒" description="立即显示一条示例胶囊，检查提醒效果。">
                  <Button variant="outline" size="sm" onPress={() => sendTestAlert()} testID="send-test-alert">
                    <Text class="text-[13px] font-medium text-inherit">发送测试</Text>
                  </Button>
                </SettingRow>
              </If>
              <If when={!isDesktop}>
                <SettingRow icon="sparkles" title="发送测试提醒" description="立即发送一条示例系统通知，检查提醒效果。">
                  <Button variant="outline" size="sm" onPress={() => sendTestAlert()} testID="send-test-alert">
                    <Text class="text-[13px] font-medium text-inherit">发送测试</Text>
                  </Button>
                </SettingRow>
              </If>
            </View>
          </View>

          {/* General */}
          <View class="gap-2">
            <SectionLabel text="通用" />
            <View class="rounded-xl border border-border bg-card overflow-hidden">
              <SettingRow icon="monitor" title="外观" description="跟随系统的浅色或深色外观自动切换。" isLast={false}>
                <Badge variant="outline">跟随系统</Badge>
              </SettingRow>
              <SettingRow
                icon={isDemo ? "sparkles" : "shield-check"}
                title="运行模式"
                description={isDemo ? "未连接 Luna Cloudflare 服务，数据与授权均在本地模拟。" : "已连接 Cloudflare Workers，登录、邮箱绑定与多端同步走真实后端。"}
                isLast={false}
              >
                <Badge variant={isDemo ? "brand" : "success"}>{isDemo ? "演示模式" : "Cloudflare"}</Badge>
              </SettingRow>
              <SettingRow icon="info" title="版本" description={`Luna ${APP_VERSION}（构建 ${APP_BUILD}）`}>
                <Badge variant="muted">v{APP_VERSION}</Badge>
              </SettingRow>
            </View>
          </View>

          {/* Account */}
          <View class="gap-2">
            <SectionLabel text="账户" />
            <View class="rounded-xl border border-border bg-card p-4 gap-4">
              <View class="flex-row items-center gap-3">
                <Avatar name={user()?.name ?? "?"} size="lg" tone="brand" />
                <View class="flex-1 min-w-0 gap-0.5">
                  <Text class="text-sm font-semibold text-foreground truncate">{user()?.name ?? ""}</Text>
                  <Text class="text-[13px] text-muted-foreground truncate">{user()?.email ?? "未提供邮箱"}</Text>
                </View>
                <Badge variant="outline">邮箱登录</Badge>
              </View>
              <Separator />
              <View class="gap-2.5">
                <Text class="text-[13px] text-muted-foreground leading-relaxed">
                  退出当前设备会清除本机的验证码记录与通知；其他设备登录同一账号仍可看到已绑定的邮箱，无需重新关联。
                </Text>
                <View class="flex-row items-center justify-between gap-2">
                  <Button variant="ghost" size="sm" onPress={() => signOutEverywhere()} testID="sign-out-all">
                    <Icon name="shield-check" size={14} class="tint-current" />
                    <Text class="text-[13px] font-medium text-inherit">退出所有设备</Text>
                  </Button>
                  <Button variant="outline" size="sm" onPress={() => signOut()} testID="sign-out">
                    <Icon name="log-out" size={14} class="tint-current" />
                    <Text class="text-[13px] font-medium text-inherit">退出登录</Text>
                  </Button>
                </View>
              </View>
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
