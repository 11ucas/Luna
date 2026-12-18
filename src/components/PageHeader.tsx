import type { JSX } from "nsh";
import { Text, View } from "nsh";
import { isDesktop } from "../store";

/** The page header: title, one-line description and the page's actions. */
export function PageHeader(props: { title: string; description: string; children?: JSX.Element }) {
  return (
    <View
      class={isDesktop ? "shrink-0 border-b border-border bg-background" : "shrink-0 border-b border-border bg-background"}
    >
      <View
        class={isDesktop ? "h-16 flex-row items-center justify-between gap-4 px-8" : "h-14 flex-row items-center justify-between gap-3 px-4"}
      >
        <View class="gap-0.5 min-w-0" desktop={{ windowDrag: true }}>
          <Text
            class={
              isDesktop
                ? "text-[17px] font-semibold tracking-tight text-foreground"
                : "text-[18px] font-semibold tracking-tight text-foreground"
            }
          >
            {props.title}
          </Text>
          <If when={isDesktop}>
            <Text class="text-[13px] text-muted-foreground truncate">{props.description}</Text>
          </If>
        </View>
        <View class="flex-row items-center gap-2 shrink-0">{props.children}</View>
      </View>
    </View>
  );
}
