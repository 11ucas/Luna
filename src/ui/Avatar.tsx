import { Text, View } from "nsh";

export type AvatarSize = "xs" | "sm" | "md" | "lg";
export type AvatarTone = "muted" | "brand" | "invert" | "island";

const SIZES: Record<AvatarSize, { box: number; text: string }> = {
  xs: { box: 24, text: "text-[10px]" },
  sm: { box: 30, text: "text-xs" },
  md: { box: 38, text: "text-sm" },
  lg: { box: 48, text: "text-base" },
};

const TONES: Record<AvatarTone, string> = {
  muted: "bg-muted text-foreground border border-border",
  brand: "bg-brand-muted text-brand-muted-foreground",
  invert: "bg-primary text-primary-foreground",
  island: "bg-island-accent text-island-foreground",
};

/** Initials: "GitHub" → "G", "Alex Chen" → "AC", "支付宝" → "支". */
export function initialsOf(name: string): string {
  const clean = name.trim();
  if (!clean) return "?";
  if (/[\u3400-\u9fff]/.test(clean)) return clean.slice(0, 1);
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 1).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/** A circular initials avatar (shadcn Avatar look). */
export function Avatar(props: { name: string; size?: AvatarSize; tone?: AvatarTone; class?: string }) {
  const spec = SIZES[props.size ?? "md"];
  return (
    <View
      class={`rounded-full items-center justify-center shrink-0 ${TONES[props.tone ?? "muted"]}${props.class ? " " + props.class : ""}`}
      style={{ width: spec.box, height: spec.box }}
    >
      <Text class={`${spec.text} font-semibold leading-none`}>{initialsOf(props.name)}</Text>
    </View>
  );
}
