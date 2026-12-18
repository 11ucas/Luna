import { Scroll, Text, View } from "nsh";
import {
  askUnbind,
  binding,
  cancelBinding,
  isDemo,
  isDesktop,
  linkedAccounts,
  now,
  startBindGoogle,
} from "../store";
import type { EmailAccount } from "../types";
import { relativeTime } from "../lib/time";
import { PageHeader } from "../components/PageHeader";
import { Badge } from "../ui/Badge";
import { Button, IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Separator, Spinner } from "../ui/Surface";

function AccountRow(props: { account: () => EmailAccount; isLast: () => boolean }) {
  const status = () => props.account().status;
  return (
    <View
      class="flex-row items-center gap-3 px-4 py-3.5"
      classList={{ "border-b border-border": !props.isLast() }}
      testID={`account-${props.account().id}`}
    >
      <View class="size-10 rounded-full border border-border bg-background items-center justify-center shrink-0">
        <Icon name="google" size={19} tint={false} />
      </View>
      <View class="flex-1 min-w-0 gap-1">
        <View class="flex-row items-center gap-2">
          <Text class="text-sm font-medium text-foreground truncate">{props.account().email}</Text>
          <If when={status() === "active"}>
            <Badge variant="success">已连接</Badge>
          </If>
          <If when={status() === "error"}>
            <Badge variant="destructive">需重新授权</Badge>
          </If>
          <If when={status() === "paused"}>
            <Badge variant="outline">已暂停</Badge>
          </If>
        </View>
        <Text class="text-[13px] text-muted-foreground truncate">
          Gmail · 只读权限 · 上次同步 {relativeTime(props.account().lastSyncedAt ?? 0, now())}
        </Text>
      </View>
      <IconButton
        icon="trash-2"
        label={`解除绑定 ${props.account().email}`}
        tooltip="解除绑定"
        variant="ghost"
        size="iconSm"
        iconSize={15}
        onPress={() => askUnbind(props.account())}
        testID={`unbind-${props.account().id}`}
      />
    </View>
  );
}

/** The accounts screen: bind and manage Gmail mailboxes. */
export function AccountsPage() {
  const accounts = () => linkedAccounts();
  const pending = () => binding().status === "pending";
  const error = () => binding().error;

  return (
    <View class="flex-1 min-w-0 bg-background">
      <PageHeader title="邮箱" description="管理已绑定的收件邮箱，Luna 只会读取其中的验证邮件。" />
      <Scroll style={{ flex: 1 }}>
        <View class={isDesktop ? "w-full max-w-3xl self-center px-8 py-6 gap-5" : "w-full px-4 py-4 gap-4"}>
          {/* Bound mailboxes */}
          <View class="rounded-xl border border-border bg-card overflow-hidden">
            <View class="flex-row items-center justify-between px-4 h-12 border-b border-border">
              <Text class="text-sm font-semibold text-foreground">已绑定的邮箱</Text>
              <Badge variant="muted">{accounts().length} 个</Badge>
            </View>
            <If
              when={accounts().length > 0}
              else={
                <View class="px-4 py-6 items-center gap-1.5">
                  <Text class="text-sm text-muted-foreground">还没有绑定邮箱</Text>
                  <Text class="text-xs text-muted-foreground">绑定 Gmail 后即可自动识别验证码邮件。</Text>
                </View>
              }
            >
              <Each of={accounts()} key={(account) => account.id}>
                {(account, index) => (
                  <AccountRow account={() => account()} isLast={() => index() === accounts().length - 1} />
                )}
              </Each>
            </If>
          </View>

          {/* Bind a new mailbox */}
          <View class="rounded-xl border border-border bg-card p-5 gap-4">
            <View class="flex-row items-start gap-3.5">
              <View class="size-11 rounded-xl bg-brand-muted items-center justify-center shrink-0">
                <Icon name="mail-plus" size={20} class="tint-brand-muted-foreground" />
              </View>
              <View class="flex-1 gap-1">
                <Text class="text-sm font-semibold text-foreground">绑定 Google 邮箱</Text>
                <Text class="text-[13px] text-muted-foreground leading-relaxed">
                  授权 Luna 以只读方式访问 Gmail，自动识别新邮件中的验证码与验证链接。支持绑定多个邮箱。
                </Text>
              </View>
            </View>

            <If when={error()}>
              {(message) => (
                <View class="flex-row items-start gap-2 rounded-lg bg-destructive/10 px-3 py-2.5" role="alert">
                  <Icon name="circle-alert" size={15} class="tint-destructive" />
                  <Text class="flex-1 text-[13px] text-destructive leading-relaxed">{message()}</Text>
                </View>
              )}
            </If>

            <View class="flex-row items-center gap-2">
              <If
                when={pending()}
                else={
                  <Button variant="brand" size="md" onPress={() => startBindGoogle()} testID="bind-google">
                    <Icon name="google" size={16} class="tint-brand-foreground" />
                    <Text class="text-sm font-medium text-brand-foreground">绑定 Google 邮箱</Text>
                  </Button>
                }
              >
                <Button variant="brand" size="md" disabled busy testID="bind-google-pending">
                  <Spinner size={15} class="tint-brand-foreground" />
                  <Text class="text-sm font-medium text-brand-foreground">正在等待 Google 授权…</Text>
                </Button>
                <Button variant="ghost" size="md" onPress={() => cancelBinding()}>
                  <Text class="text-sm font-medium text-muted-foreground">取消</Text>
                </Button>
              </If>
              <If when={isDemo && !pending()}>
                <Text class="text-xs text-muted-foreground">演示模式 · 弹出模拟授权窗口</Text>
              </If>
            </View>
          </View>

          {/* Privacy */}
          <View class="rounded-xl border border-border bg-card p-5 gap-3.5">
            <View class="flex-row items-center gap-2.5">
              <Icon name="shield-check" size={17} class="tint-success" />
              <Text class="text-sm font-semibold text-foreground">Luna 如何保护你的邮件</Text>
            </View>
            <Separator />
            <View class="gap-2.5">
              <PrivacyLine text="仅申请 Gmail 只读权限（gmail.readonly），不会发送、删除或修改任何邮件。" />
              <PrivacyLine text="只在服务端解析验证码与验证链接，不保存完整邮件正文。" />
              <PrivacyLine text="授权令牌仅保存在服务端，解除绑定后立即删除。" />
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}

function PrivacyLine(props: { text: string }) {
  return (
    <View class="flex-row items-start gap-2.5">
      <Icon name="circle-check" size={15} class="tint-success" />
      <Text class="flex-1 text-[13px] text-muted-foreground leading-relaxed">{props.text}</Text>
    </View>
  );
}
