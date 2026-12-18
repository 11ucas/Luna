import { Scroll, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import {
  activeFilter,
  filteredItems,
  inboxError,
  inboxLoading,
  isDemo,
  isDesktop,
  isRefreshing,
  itemCounts,
  linkedAccounts,
  realtimeStatus,
  refreshInbox,
  setFilter,
  simulateIncoming,
  startBindGoogle,
  type FilterKey,
} from "../store";
import { PageHeader } from "../components/PageHeader";
import { VerificationRow } from "../components/VerificationRow";
import { Button, IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Skeleton } from "../ui/Surface";

function FilterTab(props: { value: FilterKey; label: string; count: () => number }) {
  const active = () => activeFilter() === props.value;
  const cls = () =>
    active()
      ? "h-7 px-3 flex-row items-center gap-1.5 rounded-md bg-background text-foreground shadow-sm"
      : "h-7 px-3 flex-row items-center gap-1.5 rounded-md text-muted-foreground hover:text-foreground";
  return (
    <BaseButton
      onPress={() => setFilter(props.value)}
      selected={active()}
      accessibilityLabel={props.label}
      testID={`filter-${props.value}`}
      class={cls()}
    >
      <Text class="text-[13px] font-medium text-inherit">{props.label}</Text>
      <Text class="text-xs tabular-nums text-muted-foreground">{props.count()}</Text>
    </BaseButton>
  );
}

function SkeletonRow() {
  return (
    <View class="flex-row items-center gap-3 px-4 py-3.5">
      <Skeleton width={38} height={38} class="rounded-full" />
      <View class="flex-1 gap-2">
        <Skeleton width={96} height={12} />
        <Skeleton width={180} height={11} />
      </View>
      <View class="items-end gap-2">
        <Skeleton width={92} height={30} class="rounded-lg" />
        <Skeleton width={44} height={10} />
      </View>
    </View>
  );
}

function EmptyInbox() {
  const bound = () => linkedAccounts().length > 0;
  return (
    <View class="items-center rounded-xl border border-dashed border-border bg-card px-6 py-12 gap-3">
      <View class="size-12 rounded-full bg-muted items-center justify-center">
        <Icon name="inbox" size={22} class="tint-muted-foreground" />
      </View>
      <View class="items-center gap-1.5 max-w-[360px]">
        <Text class="text-base font-semibold text-foreground">{bound() ? "一切就绪" : "还没有验证码"}</Text>
        <Text class="text-sm text-muted-foreground text-center leading-relaxed">
          {bound()
            ? "新的验证码和验证链接会自动出现在这里。"
            : "绑定 Google 邮箱后，Luna 会自动识别新邮件里的验证码和验证链接，并在这里展示。"}
        </Text>
      </View>
      <If when={!bound()}>
        <Button variant="brand" size="md" onPress={() => startBindGoogle()} testID="empty-bind-google">
          <Icon name="mail-plus" size={16} class="tint-brand-foreground" />
          <Text class="text-sm font-medium text-brand-foreground">绑定 Google 邮箱</Text>
        </Button>
      </If>
      <If when={bound() && isDemo}>
        <Text class="text-xs text-muted-foreground text-center">
          演示模式下，点击右上角的「模拟新邮件」即可体验胶囊提醒。
        </Text>
      </If>
    </View>
  );
}

function EmptyFilter() {
  return (
    <View class="items-center rounded-xl border border-dashed border-border bg-card px-6 py-12 gap-3">
      <View class="size-12 rounded-full bg-muted items-center justify-center">
        <Icon name="key-round" size={22} class="tint-muted-foreground" />
      </View>
      <View class="items-center gap-1.5">
        <Text class="text-base font-semibold text-foreground">没有符合条件的记录</Text>
        <Text class="text-sm text-muted-foreground text-center">切换到「全部」查看所有验证码与验证链接。</Text>
      </View>
      <Button variant="outline" size="sm" onPress={() => setFilter("all")}>
        <Text class="text-[13px] font-medium text-inherit">查看全部</Text>
      </Button>
    </View>
  );
}

function SyncLabel() {
  const status = () => realtimeStatus();
  return (
    <If when={!isDemo}>
      <View class="flex-row items-center gap-1.5">
        <View
          class="size-1.5 rounded-full"
          classList={{ "bg-success": status() === "connected", "bg-warning": status() !== "connected" }}
        />
        <Text class="text-xs text-muted-foreground">{status() === "connected" ? "实时同步中" : "正在连接…"}</Text>
      </View>
    </If>
  );
}

/** The home screen: the verification inbox. */
export function InboxPage() {
  const list = () => filteredItems();
  const counts = () => itemCounts();
  const loading = () => inboxLoading();
  const error = () => inboxError();
  const empty = () => list().length === 0;

  return (
    <View class="flex-1 min-w-0 bg-background">
      <PageHeader title="收件箱" description="来自 Gmail 的验证码与验证链接，点一下即可复制。">
        <If when={isDemo}>
          <If
            when={isDesktop}
            else={
              <IconButton
                icon="sparkles"
                label="模拟新邮件"
                tooltip="模拟新邮件"
                variant="outline"
                size="iconSm"
                iconSize={15}
                onPress={() => simulateIncoming()}
                testID="simulate-incoming"
              />
            }
          >
            <Button variant="outline" size="sm" onPress={() => simulateIncoming()} testID="simulate-incoming">
              <Icon name="sparkles" size={14} class="tint-current" />
              <Text class="text-[13px] font-medium text-inherit">模拟新邮件</Text>
            </Button>
          </If>
        </If>
        <IconButton
          icon="refresh-cw"
          label="刷新"
          tooltip="刷新"
          variant="ghost"
          size="iconSm"
          iconSize={15}
          disabled={isRefreshing()}
          onPress={() => refreshInbox()}
          testID="refresh-inbox"
        />
      </PageHeader>

      <Scroll style={{ flex: 1 }}>
        <View class={isDesktop ? "w-full max-w-3xl self-center px-8 py-6 gap-4" : "w-full px-4 py-4 gap-3"}>
          <View class="flex-row items-center justify-between gap-3">
            <View class="flex-row items-center gap-1 rounded-lg bg-muted p-1">
              <FilterTab value="all" label="全部" count={() => counts().all} />
              <FilterTab value="code" label="验证码" count={() => counts().code} />
              <FilterTab value="link" label="链接" count={() => counts().link} />
            </View>
            <SyncLabel />
          </View>

          <If when={error()}>
            {(message) => (
              <View class="flex-row items-center gap-2.5 rounded-lg bg-destructive/10 px-3.5 py-3" role="alert">
                <Icon name="circle-alert" size={16} class="tint-destructive" />
                <Text class="flex-1 text-[13px] text-destructive">{message()}</Text>
                <Button variant="outline" size="xs" onPress={() => refreshInbox()}>
                  <Text class="text-xs font-medium text-inherit">重试</Text>
                </Button>
              </View>
            )}
          </If>

          <If when={loading() && empty()}>
            <View class="rounded-xl border border-border bg-card overflow-hidden">
              <SkeletonRow />
              <View class="h-px bg-border" />
              <SkeletonRow />
              <View class="h-px bg-border" />
              <SkeletonRow />
            </View>
          </If>

          <If when={!loading() && empty()}>
            <If when={counts().all === 0} else={<EmptyFilter />}>
              <EmptyInbox />
            </If>
          </If>

          <If when={!empty()}>
            <View class="rounded-xl border border-border bg-card overflow-hidden">
              <Each of={list()} key={(item) => item.id}>
                {(item, index) => (
                  <VerificationRow item={() => item()} isLast={() => index() === list().length - 1} />
                )}
              </Each>
            </View>
            <Text class="text-xs text-muted-foreground text-center pt-1">
              验证码仅保存在你的账户中，复制或打开后会自动标记为已读。
            </Text>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
