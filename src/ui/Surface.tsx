import { View } from "nsh";
import { Icon } from "./Icon";

/** A muted hairline between sections. */
export function Separator(props: { class?: string }) {
  return <View class={`h-px w-full bg-border${props.class ? " " + props.class : ""}`} />;
}

/** A spinning loader icon. */
export function Spinner(props: { size?: number; class?: string }) {
  return <Icon name="loader-circle" size={props.size ?? 16} class={`tint-current animate-spin${props.class ? " " + props.class : ""}`} />;
}

/** A pulsing placeholder block shown while content loads. */
export function Skeleton(props: { width?: number; height?: number; class?: string }) {
  return (
    <View
      class={`rounded-md bg-muted animate-pulse${props.class ? " " + props.class : ""}`}
      style={{ width: props.width, height: props.height ?? 14 }}
    />
  );
}
