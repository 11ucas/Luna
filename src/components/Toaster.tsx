import { Overlay, Text, View } from "nsh";
import { dismissToast, isDesktop, toast } from "../store";
import { Icon } from "../ui/Icon";

/** A small toast at the bottom of the main window ("已复制验证码 482913"). */
export function Toaster() {
  return (
    <If when={toast()}>
      {(t) => (
        <Overlay
          class={
            isDesktop
              ? "left-0 right-0 bottom-0 items-center pb-8"
              : "left-0 right-0 bottom-0 items-center pb-[calc(env(safe-area-inset-bottom)+76px)]"
          }
          style={{ pointerEvents: "box-none" }}
        >
          <View
            class="flex-row items-center gap-2 rounded-full bg-primary px-4 py-2.5 shadow-lg"
            role="alert"
            testID="toast"
            onPress={() => dismissToast()}
          >
            <Icon
              name={t().variant === "success" ? "circle-check" : t().variant === "error" ? "circle-alert" : "info"}
              size={15}
              class="tint-primary-foreground"
            />
            <Text class="text-[13px] font-medium text-primary-foreground">{t().message}</Text>
          </View>
        </Overlay>
      )}
    </If>
  );
}
