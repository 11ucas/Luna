import { platform, Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { activeNav, currentUser, setNav, signOut, unreadCount, type NavKey } from "../store";
import { Avatar } from "../ui/Avatar";
import { Badge } from "../ui/Badge";
import { IconButton } from "../ui/Button";
import { Icon, type IconName } from "../ui/Icon";
import { Logo } from "./Logo";

function NavButton(props: { nav: NavKey; icon: IconName; label: string; count?: () => number }) {
  const active = () => activeNav() === props.nav;
  const cls = () =>
    active()
      ? "w-full h-9 flex-row items-center gap-2.5 rounded-md px-2.5 bg-sidebar-accent text-sidebar-accent-foreground"
      : "w-full h-9 flex-row items-center gap-2.5 rounded-md px-2.5 text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground";
  return (
    <BaseButton
      onPress={() => setNav(props.nav)}
      selected={active()}
      accessibilityLabel={props.label}
      testID={`nav-${props.nav}`}
      class={cls()}
    >
      <Icon name={props.icon} size={16} />
      <Text class="flex-1 text-sm font-medium text-inherit">{props.label}</Text>
      <If when={props.count ? props.count() > 0 : false}>
        <Badge variant="brand">{props.count ? props.count() : 0}</Badge>
      </If>
    </BaseButton>
  );
}

function UserFooter() {
  const user = () => currentUser();
  return (
    <View class="border-t border-sidebar-border p-2.5 flex-row items-center gap-2.5">
      <Avatar name={user()?.name ?? "?"} size="sm" tone="brand" />
      <View class="flex-1 min-w-0">
        <Text class="text-[13px] font-medium text-sidebar-foreground truncate">{user()?.name ?? ""}</Text>
        <Text class="text-[11px] text-muted-foreground truncate">@{user()?.login ?? ""}</Text>
      </View>
      <IconButton icon="log-out" label="退出登录" tooltip="退出登录" size="iconSm" iconSize={15} onPress={() => signOut()} />
    </View>
  );
}

/** Desktop sidebar: brand, navigation and the signed-in account. */
export function Sidebar() {
  const macos = platform.os === "macos";
  return (
    <View class="w-[236px] shrink-0 bg-sidebar border-r border-sidebar-border">
      <View
        class={macos ? "h-14 flex-row items-center gap-2.5 pr-4 pl-[84px]" : "h-14 flex-row items-center gap-2.5 px-4"}
        desktop={{ windowDrag: true }}
      >
        <Logo size="sm" />
      </View>
      <View class="flex-1 px-2.5 pt-2 gap-6">
        <View class="gap-0.5">
          <Text class="px-2.5 pb-1.5 text-[11px] font-medium tracking-wider text-muted-foreground">工作台</Text>
          <NavButton nav="inbox" icon="inbox" label="收件箱" count={unreadCount} />
          <NavButton nav="accounts" icon="mail" label="邮箱" />
          <NavButton nav="settings" icon="settings" label="设置" />
        </View>
      </View>
      <UserFooter />
    </View>
  );
}
