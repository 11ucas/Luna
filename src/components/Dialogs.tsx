import { Text, View } from "nsh";
import { Dialog } from "nsh/base";
import {
  cancelDemoConsent,
  closeUnbindDialog,
  confirmDemoBind,
  confirmUnbind,
  demoConsent,
  unbindTarget,
} from "../store";
import { Avatar } from "../ui/Avatar";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Separator } from "../ui/Surface";

const LAYER_CLASS = "flex-1 items-center justify-center p-4";
const CARD_CLASS = "w-[420px] max-w-full rounded-2xl border border-border bg-card overflow-hidden";
const BACKDROP_CLASS = "bg-black/50";

/** Demo mode: a simulated Google consent screen for binding a Gmail account. */
export function DemoConsentDialog() {
  return (
    <Dialog
      open={demoConsent().open}
      onOpenChange={({ open }) => {
        if (!open) cancelDemoConsent();
      }}
      animation="fade"
      class={LAYER_CLASS}
      backdropClass={BACKDROP_CLASS}
      accessibilityLabel="绑定 Google 邮箱"
      testID="demo-consent"
    >
      <View class={CARD_CLASS} testID="demo-consent-card">
        <View class="p-6 gap-4">
          <View class="flex-row items-center gap-3">
            <View class="size-10 rounded-full border border-border bg-background items-center justify-center shrink-0">
              <Icon name="google" size={20} tint={false} />
            </View>
            <View class="gap-0.5 flex-1">
              <Text class="text-base font-semibold text-foreground">使用 Google 账号继续</Text>
              <Text class="text-[13px] text-muted-foreground">演示模式 · 模拟 Google 授权页面</Text>
            </View>
          </View>
          <View class="rounded-xl border border-border bg-muted/40 p-3.5 gap-3">
            <View class="flex-row items-center gap-2.5">
              <Avatar name="Alex Chen" size="sm" tone="brand" />
              <View class="gap-0.5">
                <Text class="text-sm font-medium text-foreground">Alex Chen</Text>
                <Text class="text-xs text-muted-foreground">{demoConsent().account}</Text>
              </View>
            </View>
            <Separator />
            <View class="flex-row items-start gap-2">
              <Icon name="shield-check" size={15} class="tint-muted-foreground" />
              <Text class="flex-1 text-[13px] text-muted-foreground leading-relaxed">
                Luna 将获得读取您 Gmail 邮件的权限（只读），用于识别邮件中的验证码和验证链接。
              </Text>
            </View>
          </View>
          <View class="flex-row justify-end gap-2">
            <Button variant="outline" size="md" onPress={cancelDemoConsent}>
              <Text class="text-sm font-medium text-inherit">取消</Text>
            </Button>
            <Button variant="primary" size="md" onPress={confirmDemoBind} testID="consent-allow">
              <Text class="text-sm font-medium text-primary-foreground">允许并绑定</Text>
            </Button>
          </View>
        </View>
      </View>
    </Dialog>
  );
}

/** Confirms unbinding a mailbox before removing it and its items. */
export function UnbindDialog() {
  return (
    <Dialog
      open={unbindTarget() !== null}
      onOpenChange={({ open }) => {
        if (!open) closeUnbindDialog();
      }}
      animation="fade"
      class={LAYER_CLASS}
      backdropClass={BACKDROP_CLASS}
      accessibilityLabel="解除绑定邮箱"
      testID="unbind-confirm"
    >
      <View class={CARD_CLASS} testID="unbind-confirm-card">
        <View class="p-6 gap-4">
          <View class="flex-row items-center gap-3">
            <View class="size-10 rounded-full bg-destructive/10 items-center justify-center shrink-0">
              <Icon name="unplug" size={18} class="tint-destructive" />
            </View>
            <View class="gap-0.5 flex-1">
              <Text class="text-base font-semibold text-foreground">解除绑定邮箱</Text>
              <Text class="text-[13px] text-muted-foreground truncate">{unbindTarget()?.email ?? ""}</Text>
            </View>
          </View>
          <Text class="text-sm text-muted-foreground leading-relaxed">
            解除后将不再接收该邮箱的新验证码，已识别出的记录也会一并移除。你可以随时重新绑定。
          </Text>
          <View class="flex-row justify-end gap-2">
            <Button variant="outline" size="md" onPress={closeUnbindDialog}>
              <Text class="text-sm font-medium text-inherit">取消</Text>
            </Button>
            <Button variant="destructive" size="md" onPress={confirmUnbind} testID="unbind-confirm-action">
              <Text class="text-sm font-medium text-destructive-foreground">解除绑定</Text>
            </Button>
          </View>
        </View>
      </View>
    </Dialog>
  );
}
