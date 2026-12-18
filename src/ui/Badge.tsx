import type { JSX } from "nsh";
import { Text, View } from "nsh";

export type BadgeVariant = "default" | "secondary" | "outline" | "brand" | "success" | "destructive" | "muted";

const VARIANTS: Record<BadgeVariant, string> = {
  default: "bg-primary text-primary-foreground",
  secondary: "bg-secondary text-secondary-foreground",
  outline: "border border-border text-muted-foreground",
  brand: "bg-brand-muted text-brand-muted-foreground",
  success: "bg-success-muted text-success-muted-foreground",
  destructive: "bg-destructive/10 text-destructive",
  muted: "bg-muted text-muted-foreground",
};

/** A small status label. */
export function Badge(props: { variant?: BadgeVariant; class?: string; children?: JSX.Element }) {
  return (
    <View
      class={`flex-row items-center rounded-full px-2 py-0.5 ${VARIANTS[props.variant ?? "secondary"]}${props.class ? " " + props.class : ""}`}
    >
      <Text class="text-[11px] font-medium leading-none">{props.children}</Text>
    </View>
  );
}
