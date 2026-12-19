"use client";

import Link from "@/components/ui/link";
import {
  Bell,
  CirclePause,
  Coins,
  Copy,
  CreditCard,
  Crown,
  FlaskConical,
  Gift,
  Heart,
  Layers,
  Link2,
  MailWarning,
  MessageCircle,
  MessageSquare,
  Paintbrush,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserPlus,
} from "lucide-react";
import { describeNotification } from "@/lib/notifications/describe";
import type { NotificationItem } from "@/lib/notifications/queries";
import { RelativeTime, useViewerTimeZone } from "@/components/ui/local-date";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// NotificationRow — ONE presentation for a notification, shared by the header
// bell's popover and the /notifications page (they used to carry two copies
// of the same markup). Copy + deep link come from lib/notifications/describe.
// ---------------------------------------------------------------------------

const NOTIFICATION_ICON: Record<string, typeof Bell> = {
  like: Heart,
  comment: MessageCircle,
  remix: Sparkles,
  follow: UserPlus,
  feedback: MailWarning,
  moderation: ShieldAlert,
  message: MessageSquare,
  credit_grant: Coins,
  comp_plan: Crown,
  comp_ending: Crown,
  banked_days: Crown,
  exact_copy_unlisted: Link2,
  tool_access: FlaskConical,
  reart_run: Paintbrush,
  card_limit: Layers,
  render_update: Sparkles,
  render_sweep_paused: CirclePause,
  credit_refill_failed: Coins,
  payment_failed: CreditCard,
  billing_alert: ShieldAlert,
  deck_like: Heart,
  deck_card_added: Layers,
  deck_cloned: Copy,
  challenge_winner: Trophy,
  moderation_unhidden: ShieldCheck,
  referral_signup: UserPlus,
  referral_reward: Gift,
};

export function NotificationRow({
  item,
  isAdmin,
  density = "page",
  onNavigate,
}: {
  item: NotificationItem;
  isAdmin: boolean;
  /** "popover" is the bell's tighter spacing. */
  density?: "popover" | "page";
  onNavigate?: () => void;
}) {
  const Icon = NOTIFICATION_ICON[item.type] ?? Bell;
  // The sentence's dates: UTC on the server and while hydrating (the row is
  // server-rendered on /notifications), the viewer's own zone after.
  const timeZone = useViewerTimeZone();
  const d = describeNotification(item, { isAdmin, timeZone });
  const popover = density === "popover";
  return (
    <Link
      href={d.href}
      onClick={onNavigate}
      className={cn(
        "flex items-start gap-3 transition-colors hover:bg-elevated/50",
        popover ? "px-4 py-3" : "px-5 py-4",
        item.readAt ? "" : "bg-primary/5",
      )}
    >
      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-elevated text-primary-bright">
        <Icon className="h-4 w-4" aria-hidden />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className={cn("text-sm text-foreground", popover ? "leading-5" : "leading-6")}>
          <span className="font-medium">{d.subject}</span> {d.body}
        </p>
        <RelativeTime iso={item.createdAt} className="text-xs text-subtle" />
      </div>
      {item.readAt ? null : (
        <span
          role="img"
          aria-label="New"
          className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary"
        />
      )}
    </Link>
  );
}
