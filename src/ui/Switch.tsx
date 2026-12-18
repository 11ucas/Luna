import { split } from "nsh";
import { Switch as BaseSwitch, type SwitchProps } from "nsh/base";

/** A shadcn-style switch built on `nsh/base`'s Switch. */
export function Switch(props: SwitchProps) {
  const [own, rest] = split(props, ["class"]);
  const cls = () => `flex-row items-center gap-2${own.class ? " " + own.class : ""}`;
  return (
    <BaseSwitch
      {...rest}
      class={cls()}
      trackClass="h-5 w-9 rounded-full bg-input checked:bg-primary transition-colors"
      thumbClass="size-4 rounded-full bg-background shadow-sm translate-x-0.5 checked:translate-x-4 transition-transform"
    >
      {props.children}
    </BaseSwitch>
  );
}
