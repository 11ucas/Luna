import { Image } from "nsh";
import arrowRight from "../../assets/icons/arrow-right.svg";
import arrowUpRight from "../../assets/icons/arrow-up-right.svg";
import bell from "../../assets/icons/bell.svg";
import check from "../../assets/icons/check.svg";
import chevronLeft from "../../assets/icons/chevron-left.svg";
import chevronRight from "../../assets/icons/chevron-right.svg";
import circleAlert from "../../assets/icons/circle-alert.svg";
import circleCheck from "../../assets/icons/circle-check.svg";
import clock from "../../assets/icons/clock.svg";
import copy from "../../assets/icons/copy.svg";
import externalLink from "../../assets/icons/external-link.svg";
import github from "../../assets/icons/github.svg";
import google from "../../assets/icons/google.svg";
import inbox from "../../assets/icons/inbox.svg";
import info from "../../assets/icons/info.svg";
import keyRound from "../../assets/icons/key-round.svg";
import link from "../../assets/icons/link.svg";
import loaderCircle from "../../assets/icons/loader-circle.svg";
import lock from "../../assets/icons/lock.svg";
import logOut from "../../assets/icons/log-out.svg";
import mail from "../../assets/icons/mail.svg";
import mailPlus from "../../assets/icons/mail-plus.svg";
import messageSquare from "../../assets/icons/message-square.svg";
import monitor from "../../assets/icons/monitor.svg";
import moon from "../../assets/icons/moon.svg";
import refreshCw from "../../assets/icons/refresh-cw.svg";
import settings from "../../assets/icons/settings.svg";
import shieldCheck from "../../assets/icons/shield-check.svg";
import smartphone from "../../assets/icons/smartphone.svg";
import sparkles from "../../assets/icons/sparkles.svg";
import trash2 from "../../assets/icons/trash-2.svg";
import unplug from "../../assets/icons/unplug.svg";
import user from "../../assets/icons/user.svg";
import wifiOff from "../../assets/icons/wifi-off.svg";
import x from "../../assets/icons/x.svg";

const ICONS = {
  "arrow-right": arrowRight,
  "arrow-up-right": arrowUpRight,
  bell,
  check,
  "chevron-left": chevronLeft,
  "chevron-right": chevronRight,
  "circle-alert": circleAlert,
  "circle-check": circleCheck,
  clock,
  copy,
  "external-link": externalLink,
  github,
  google,
  inbox,
  info,
  "key-round": keyRound,
  link,
  "loader-circle": loaderCircle,
  lock,
  "log-out": logOut,
  mail,
  "mail-plus": mailPlus,
  "message-square": messageSquare,
  monitor,
  moon,
  "refresh-cw": refreshCw,
  settings,
  "shield-check": shieldCheck,
  smartphone,
  sparkles,
  "trash-2": trash2,
  unplug,
  user,
  "wifi-off": wifiOff,
  x,
} as const;

export type IconName = keyof typeof ICONS;

/**
 * A Lucide icon. Its color follows the text color of its surroundings through
 * `tint-current` unless a tint class (e.g. `tint-muted-foreground`) is given.
 * `tint={false}` keeps a multi-colour icon (the Google mark) as drawn.
 */
export function Icon(props: { name: IconName; size?: number; class?: string; tint?: boolean }) {
  return (
    <Image
      src={ICONS[props.name]}
      style={{ width: props.size ?? 16, height: props.size ?? 16 }}
      class={props.class ?? (props.tint === false ? undefined : "tint-current")}
    />
  );
}
