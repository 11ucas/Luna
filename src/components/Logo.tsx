import { Text, View } from "nsh";
import { Icon } from "../ui/Icon";

/** The Luna mark: a moon on a brand tile, optionally with the wordmark. */
export function Logo(props: { size?: "sm" | "md" | "lg"; withText?: boolean }) {
  const box = props.size === "lg" ? 56 : props.size === "sm" ? 28 : 32;
  const icon = props.size === "lg" ? 30 : props.size === "sm" ? 16 : 18;
  return (
    <View class="flex-row items-center gap-2.5">
      <View
        class="bg-brand items-center justify-center shrink-0"
        style={{ width: box, height: box, borderRadius: props.size === "lg" ? 16 : 9 }}
      >
        <Icon name="moon" size={icon} class="tint-brand-foreground" />
      </View>
      <If when={props.withText !== false}>
        <Text class="text-[17px] font-semibold tracking-tight text-foreground">Luna</Text>
      </If>
    </View>
  );
}
