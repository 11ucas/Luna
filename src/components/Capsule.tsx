import { effect, Text, View } from "nsh";
import { currentWindow, displays, type Display } from "nsh/desktop";
import type { VerificationItem } from "../types";
import { CAPSULE_ROW_HEIGHT, capsulePlacement } from "../lib/capsule";
import { capsule, capsuleCopy, capsuleOpenLink, copied, dismissCapsule } from "../store";
import { Avatar } from "../ui/Avatar";
import { Button, IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";

/** The display the capsule lives on: the primary display (first in the list). */
export function capsuleDisplay(): Display | null {
  const list = displays();
  return list.find((d) => d.primary) ?? list[0] ?? null;
}

function hostOf(link: string | null): string {
  if (!link) return "";
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** The content of the capsule window: positions the window and draws the island. */
export function CapsuleContent() {
  const win = currentWindow();

  // Re-place the window whenever the item (and so its kind and width) changes.
  effect(() => {
    const item = capsule().current;
    if (!item) return;
    const display = capsuleDisplay();
    if (!display) return;
    const place = capsulePlacement(display, item.kind);
    win.setBounds({ origin: { x: place.x, y: place.y }, size: { width: place.width, height: place.height } });
  });

  return (
    <View class="flex-1">
      <If when={capsule().current}>{(item) => <CapsuleCard item={item} />}</If>
    </View>
  );
}

function CapsuleCard(props: { item: () => VerificationItem }) {
  const place = () => {
    const display = capsuleDisplay();
    return display
      ? capsulePlacement(display, props.item().kind)
      : { notch: false, notchHeight: 0, x: 0, y: 0, width: 520, height: CAPSULE_ROW_HEIGHT };
  };
  const isCode = () => props.item().kind === "code";
  const isCopied = () => {
    const state = copied();
    return !!state && state.id === props.item().id;
  };
  const shellStyle = () => {
    const p = place();
    return {
      paddingTop: p.notchHeight,
      borderTopLeftRadius: p.notch ? 0 : 26,
      borderTopRightRadius: p.notch ? 0 : 26,
      borderBottomLeftRadius: 24,
      borderBottomRightRadius: 24,
      borderTopWidth: p.notch ? 0 : 1,
    };
  };
  const subLabel = () =>
    isCode()
      ? `验证码 · ${props.item().channel === "sms" ? "短信" : "邮件"}`
      : `验证链接 · ${hostOf(props.item().link)}`;

  return (
    <View
      class="flex-1 bg-island overflow-hidden border border-island-border"
      style={shellStyle()}
      testID="capsule-card"
    >
      <View class="flex-row items-center gap-2.5 pl-3.5 pr-2" style={{ height: CAPSULE_ROW_HEIGHT }}>
        <Avatar name={props.item().senderName} size="sm" tone="island" />
        <View class="gap-0.5 shrink-0">
          <Text class="text-[13px] font-semibold text-island-foreground leading-tight">{props.item().senderName}</Text>
          <Text class="text-[11px] text-island-muted leading-tight">{subLabel()}</Text>
        </View>

        <If when={isCode()}>
          <View class="flex-1 items-center justify-center">
            <Text class="font-mono text-[21px] font-semibold tracking-[0.1em] text-island-foreground tabular-nums">
              {isCopied() ? "已复制" : props.item().code}
            </Text>
          </View>
        </If>
        <If when={!isCode()}>
          <View class="flex-1" />
        </If>

        <View class="flex-row items-center gap-1 shrink-0">
          <If
            when={isCode()}
            else={
              <>
                <Button
                  variant="island"
                  size="pill"
                  testID="capsule-open-link"
                  accessibilityLabel="打开链接"
                  onPress={() => capsuleOpenLink()}
                >
                  <Text class="text-[13px] font-semibold text-island">打开链接</Text>
                  <Icon name="arrow-up-right" size={14} class="tint-island" />
                </Button>
                <IconButton
                  icon={isCopied() ? "check" : "copy"}
                  label="复制链接"
                  tooltip="复制链接"
                  variant="islandGhost"
                  size="iconSm"
                  iconSize={15}
                  testID="capsule-copy"
                  onPress={() => capsuleCopy()}
                />
              </>
            }
          >
            <Button
              variant="island"
              size="pill"
              testID="capsule-copy"
              accessibilityLabel="复制验证码"
              onPress={() => capsuleCopy()}
            >
              <Icon name={isCopied() ? "check" : "copy"} size={14} class="tint-island" />
              <Text class="text-[13px] font-semibold text-island">{isCopied() ? "已复制" : "复制"}</Text>
            </Button>
          </If>
          <IconButton
            icon="x"
            label="关闭提醒"
            tooltip="关闭"
            variant="islandGhost"
            size="iconSm"
            iconSize={15}
            testID="capsule-close"
            onPress={() => dismissCapsule()}
          />
        </View>
      </View>
    </View>
  );
}
