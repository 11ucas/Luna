import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { activeNav, setNav, unreadCount, type NavKey } from "../store";
import { Icon, type IconName } from "../ui/Icon";

function TabButton(props: { nav: NavKey; icon: IconName; label: string; count?: () => number }) {
  const active = () => activeNav() === props.nav;
  return (
    <BaseButton
      onPress={() => setNav(props.nav)}
      selected={active()}
      accessibilityLabel={props.label}
      testID={`tab-${props.nav}`}
      class="flex-1 py-2 items-center justify-center gap-1"
    >
      <View>
        <Icon name={props.icon} size={21} class={active() ? "tint-brand" : "tint-muted-foreground"} />
        <If when={props.count ? props.count() > 0 : false}>
          <View class="absolute -top-1 -right-2.5 min-w-[15px] h-[15px] rounded-full bg-brand items-center justify-center px-1">
            <Text class="text-[9px] font-semibold text-brand-foreground leading-none">{props.count ? props.count() : 0}</Text>
          </View>
        </If>
      </View>
      <Text class={active() ? "text-[11px] font-semibold text-brand" : "text-[11px] font-medium text-muted-foreground"}>
        {props.label}
      </Text>
    </BaseButton>
  );
}

/** Bottom tab bar for phones and mobile web. */
export function MobileTabBar() {
  return (
    <View class="flex-row border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
      <TabButton nav="inbox" icon="inbox" label="收件箱" count={unreadCount} />
      <TabButton nav="accounts" icon="mail" label="邮箱" />
      <TabButton nav="settings" icon="settings" label="设置" />
    </View>
  );
}
