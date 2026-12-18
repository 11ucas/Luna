import { Text, View } from "nsh";
import type { VerificationItem } from "../types";
import { copied, copyCode, copyLink, highlightedId, now } from "../store";
import { relativeTime } from "../lib/time";
import { Avatar } from "../ui/Avatar";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";

/**
 * One inbox row: the sender on the left; the code (tap to copy) or the
 * "复制验证链接" button and the relative time on the right.
 */
export function VerificationRow(props: { item: () => VerificationItem; isLast: () => boolean }) {
  const highlighted = () => highlightedId() === props.item().id;
  const copiedField = () => {
    const state = copied();
    return state && state.id === props.item().id ? state.field : null;
  };
  const isCode = () => props.item().kind === "code";

  const codeButtonClass = () =>
    copiedField() === "code"
      ? "h-8 px-2.5 rounded-lg font-mono bg-success-muted text-success-muted-foreground hover:bg-success-muted"
      : "h-8 px-2.5 rounded-lg font-mono bg-secondary text-secondary-foreground hover:bg-secondary/70";
  const linkButtonClass = () =>
    copiedField() === "link"
      ? "h-8 px-3 rounded-lg bg-success-muted text-success-muted-foreground border border-transparent hover:bg-success-muted"
      : "h-8 px-3 rounded-lg";

  return (
    <View
      class="flex-row items-center gap-3 px-4 py-3.5"
      classList={{ "bg-brand-muted/40": highlighted(), "border-b border-border": !props.isLast() }}
      testID={`item-${props.item().id}`}
    >
      <Avatar name={props.item().senderName} size="md" tone="muted" />
      <View class="flex-1 min-w-0 gap-1">
        <View class="flex-row items-center gap-1.5">
          <Text class="text-sm font-medium text-foreground truncate">{props.item().senderName}</Text>
          <If when={!props.item().read}>
            <Badge variant="brand">新</Badge>
          </If>
          <If when={props.item().channel === "sms"}>
            <Badge variant="outline">短信</Badge>
          </If>
        </View>
        <Text class="text-[13px] text-muted-foreground truncate">{props.item().snippet}</Text>
      </View>
      <View class="items-end gap-1.5 shrink-0">
        <If
          when={isCode()}
          else={
            <Button
              variant="outline"
              size="sm"
              testID={`copy-link-${props.item().id}`}
              accessibilityLabel="复制验证链接"
              onPress={() => copyLink(props.item())}
              class={linkButtonClass()}
            >
              <Icon name={copiedField() === "link" ? "check" : "link"} size={14} class="tint-current" />
              <Text class="text-[13px] font-medium text-inherit">
                {copiedField() === "link" ? "已复制" : "复制验证链接"}
              </Text>
            </Button>
          }
        >
          <Button
            variant="secondary"
            size="sm"
            testID={`copy-code-${props.item().id}`}
            accessibilityLabel={`复制验证码 ${props.item().code}`}
            onPress={() => copyCode(props.item())}
            class={codeButtonClass()}
          >
            <Text class="font-mono text-[15px] font-semibold tracking-wider tabular-nums text-inherit">
              {copiedField() === "code" ? "已复制" : props.item().code}
            </Text>
            <Icon name={copiedField() === "code" ? "check" : "copy"} size={13} class="tint-current opacity-60" />
          </Button>
        </If>
        <Text class="text-xs text-muted-foreground tabular-nums">{relativeTime(props.item().receivedAt, now())}</Text>
      </View>
    </View>
  );
}
