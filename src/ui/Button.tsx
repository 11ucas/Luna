import { split, Text } from "nsh";
import { Button as BaseButton, type ButtonProps } from "nsh/base";
import { Icon, type IconName } from "./Icon";

export type ButtonVariant =
  | "primary"
  | "brand"
  | "secondary"
  | "outline"
  | "ghost"
  | "destructive"
  | "link"
  | "island"
  | "islandGhost";
export type ButtonSize = "xs" | "sm" | "md" | "lg" | "pill" | "icon" | "iconSm" | "iconXs";

const BASE =
  "flex-row items-center justify-center rounded-md font-medium whitespace-nowrap select-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
  brand: "bg-brand text-brand-foreground hover:bg-brand/90 active:bg-brand/80",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/70 active:bg-secondary/60",
  outline: "border border-border bg-background text-foreground hover:bg-accent hover:text-accent-foreground active:bg-accent/70",
  ghost: "text-foreground hover:bg-accent hover:text-accent-foreground active:bg-accent/70",
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80",
  link: "text-brand underline-offset-4 hover:underline",
  island: "rounded-full bg-island-foreground text-island hover:bg-island-foreground/90 active:bg-island-foreground/80",
  islandGhost: "rounded-full text-island-muted hover:bg-island-accent hover:text-island-foreground active:bg-island-accent/70",
};

const SIZES: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 text-xs gap-1",
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-9 px-4 text-sm gap-2",
  lg: "h-10 px-5 text-sm gap-2",
  pill: "h-8 px-3.5 text-[13px] gap-1.5",
  icon: "size-9",
  iconSm: "size-8",
  iconXs: "size-7 rounded-sm",
};

function buttonClass(variant: ButtonVariant, size: ButtonSize, extra?: string | null): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}${extra ? " " + extra : ""}`;
}

/** The app's styled button: a shadcn-style wrapper around `nsh/base`'s Button. */
export function Button(props: ButtonProps & { variant?: ButtonVariant; size?: ButtonSize }) {
  const [own, rest] = split(props, ["variant", "size", "class"]);
  const cls = () => buttonClass(own.variant ?? "primary", own.size ?? "md", own.class);
  return (
    <BaseButton {...rest} class={cls()}>
      {props.children}
    </BaseButton>
  );
}

/** A square, icon-only button; `label` is what screen readers and the tooltip show. */
export function IconButton(
  props: Omit<ButtonProps, "children"> & {
    icon: IconName;
    label: string;
    variant?: ButtonVariant;
    size?: ButtonSize;
    iconSize?: number;
    tooltip?: string;
  },
) {
  const [own, rest] = split(props, ["icon", "label", "variant", "size", "iconSize", "tooltip", "class"]);
  const cls = () => buttonClass(own.variant ?? "ghost", own.size ?? "icon", own.class);
  const tip = () => {
    const text = own.tooltip ?? own.label;
    return text ? <Text class="text-xs">{text}</Text> : undefined;
  };
  return (
    <BaseButton {...rest} accessibilityLabel={own.label} tooltip={tip()} class={cls()}>
      <Icon name={own.icon} size={own.iconSize ?? 16} />
    </BaseButton>
  );
}
