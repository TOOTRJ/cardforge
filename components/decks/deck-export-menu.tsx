"use client";

import { useState } from "react";
import {
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Package,
  Printer,
  ScrollText,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useUpgradeModal } from "@/components/billing/upgrade-modal-provider";
import { useDeckExport } from "@/components/decks/deck-export-provider";
import { trackFunnelEvent } from "@/lib/analytics/funnel-client";
import {
  perSheetLabel,
  PrintBacksCheckbox,
  PrintBleedCheckbox,
  SheetOptionsFields,
} from "@/components/cards/print-sheet-options";
import { APPROX_BYTES_PER_CARD, formatBytes, type DeckExportQuality } from "@/lib/decks/export-client";
import {
  DEFAULT_PRINT_SELECTION_SETTINGS,
  loadPrintSelectionSettings,
  savePrintSelectionSettings,
  type PrintSelectionSettings,
} from "@/lib/cards/print-selection";
import type { DeckPdfLayout } from "@/lib/render/card-pdf";
import { planSheet } from "@/lib/render/sheet-layout";
import { cn } from "@/lib/utils";
import { areDeckGuidesEnabled } from "@/lib/ai/deck-ai-pause";

// ---------------------------------------------------------------------------
// DeckExportMenu — the deck owner's export hub (Pro). Two builds, both run
// in the background by DeckExportProvider with a progress card:
//   Deck ZIP   — clean card images (HD, standard, or MakePlayingCards' poker-
//                size files — TODO 6.1, MPC's bleed), cover,
//                deck.pdf report (stats, decklist, AI guide + combos),
//                decklist.txt
//   Print PDF  — one card per page, or proxy sheets (Letter / A4) with the
//                print options of My Cards' selection export (TODO 6.15,
//                components/cards/print-sheet-options.tsx): spacing, cut
//                guides, card size, and the 1/8″ bleed (pages or sheets —
//                a bleed sheet makes room: Letter prints landscape); real
//                cards land on a checklist page
// Every PDF card and HD image is the card's 600 ppi print render, the art
// at full resolution (lib/decks/export-client.ts exportCardHref); every
// image and page is portrait — a Battle or Split comes out upright, and one
// line says so when the deck holds one. The
// options start from the ones this browser used last — shared with the
// selection export and the download modal (lib/cards/print-selection.ts) —
// and are saved when a build starts.
// A free/Plus owner never sees this dialog: the Export button opens the
// upgrade modal straight away (owner decision 2026-09-15). Copying the
// decklist as text is free for everyone and lives in the deck header
// (components/decks/deck-copy-decklist.tsx), not here.
// ---------------------------------------------------------------------------

type DeckExportMenuProps = {
  deckId: string;
  deckSlug: string;
  /** Whether the viewer's plan includes batch export (Pro). */
  allowBatchExport: boolean;
  /** Unique custom (remixed) cards — what gets rendered. */
  customCardCount: number;
  /** Real cards not customized yet — listed, not printed. */
  realCardCount: number;
  hasCover: boolean;
  /** Custom cards with a back face of their own (TODO 5.3): the "Include
   *  back faces" option shows only when there is one. */
  doubleFacedCount?: number;
  /** Custom cards on a landscape frame (Battle, Split): every file of them
   *  comes out upright (lib/render/portrait-download.ts), which the dialog
   *  says when there is one. */
  landscapeCount?: number;
};

const QUALITY_OPTIONS: Array<{ value: DeckExportQuality; label: string; detail: string; wide?: boolean }> = [
  { value: "hd", label: "HD", detail: "1500 × 2100 · print quality" },
  { value: "default", label: "Standard", detail: "750 × 1050 · sharing & screens" },
  {
    value: "mpc",
    label: "MakePlayingCards",
    detail: "1644 × 2244 · MPC's poker-size upload, bleed included",
    wide: true,
  },
];

const LAYOUT_OPTIONS: Array<{ value: DeckPdfLayout; label: string }> = [
  { value: "pages", label: "One per page" },
  { value: "sheet-letter", label: "Sheets · Letter" },
  { value: "sheet-a4", label: "Sheets · A4" },
];

/** A layout tile's second line, for the options as set: "2.5 × 3.5 in, one
 *  card each", "9 per sheet with corner marks", "6 per sheet (landscape
 *  page) with full-length lines". */
function layoutDetail(layout: DeckPdfLayout, settings: PrintSelectionSettings): string {
  if (layout === "pages") return settings.bleed ? "One card each, with its bleed" : "2.5 × 3.5 in, one card each";
  const plan = planSheet(layout === "sheet-a4" ? "a4" : "letter", {
    gap: settings.gap,
    marks: settings.marks,
    cardSize: settings.cardSize,
    bleed: settings.bleed,
  });
  return `${perSheetLabel(plan)} with ${settings.marks === "lines" ? "full-length lines" : "corner marks"}`;
}

export function DeckExportMenu({
  deckId,
  deckSlug,
  allowBatchExport,
  customCardCount,
  realCardCount,
  hasCover,
  doubleFacedCount = 0,
  landscapeCount = 0,
}: DeckExportMenuProps) {
  const [open, setOpen] = useState(false);
  // The print options this browser used last (loaded as the dialog opens).
  const [settings, setSettings] = useState<PrintSelectionSettings>(DEFAULT_PRINT_SELECTION_SETTINGS);
  const patch = (next: Partial<PrintSelectionSettings>) => setSettings((prev) => ({ ...prev, ...next }));
  const { quality, layout } = settings;
  const upgrade = useUpgradeModal();
  const exporter = useDeckExport();
  const onOpenChange = (next: boolean) => {
    if (next) setSettings(loadPrintSelectionSettings());
    setOpen(next);
  };

  if (!allowBatchExport) {
    return (
      <Button
        variant="outline"
        type="button"
        onClick={() => {
          // Funnel (TODO DK3.8): an export wanted by a plan without it.
          trackFunnelEvent("deck_export_clicked", { kind: "upgrade" });
          upgrade.open("deck_export");
        }}
      >
        <Download className="h-4 w-4" aria-hidden /> Export
        <ProBadge />
      </Button>
    );
  }

  const startExport = (kind: "zip" | "pdf") => {
    trackFunnelEvent("deck_export_clicked", { kind, preset: quality, layout });
    savePrintSelectionSettings({ ...settings, kind });
    exporter.start({
      deckId,
      kind,
      quality,
      layout,
      sheet: { gap: settings.gap, marks: settings.marks, cardSize: settings.cardSize },
      // The bleed is a PDF option; the ZIP's images are the plain print files.
      bleed: kind === "pdf" && settings.bleed,
      // A double-faced card's back too (TODO 5.3), unless switched off.
      includeBacks: settings.includeBacks,
    });
    setOpen(false);
  };

  const zipEstimate = formatBytes(customCardCount * APPROX_BYTES_PER_CARD[quality] + (hasCover ? 400 * 1024 : 0) + 60 * 1024);
  const minutesEstimate = Math.max(1, Math.ceil((customCardCount * 2.5) / 60));
  const busy = exporter.busy;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
          Export
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Export this deck</DialogTitle>
          <DialogDescription>
            Exports build in the background — start one, keep browsing, and watch the progress card at the bottom right.
            {customCardCount > 0 ? (
              <> Every card renders clean at full resolution, so {customCardCount} card{customCardCount === 1 ? "" : "s"} takes about {minutesEstimate} minute{minutesEstimate === 1 ? "" : "s"}.</>
            ) : null}
          </DialogDescription>
        </DialogHeader>

        {busy ? (
          <div className="flex items-center gap-3 rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-foreground">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent" aria-hidden />
            <span className="flex-1">An export is already running. It has to finish before another starts.</span>
            <Button type="button" size="sm" variant="outline" onClick={() => { setOpen(false); exporter.openDetails(); }}>
              View progress
            </Button>
          </div>
        ) : null}

        {doubleFacedCount > 0 ? (
          <PrintBacksCheckbox
            checked={settings.includeBacks}
            onChange={(next) => patch({ includeBacks: next })}
            testId="deck-export-backs"
            hint={`${doubleFacedCount} double-faced card${doubleFacedCount === 1 ? "" : "s"}: the back as its own image in the ZIP, and its own page or beside its front on the PDF.`}
          />
        ) : null}

        {landscapeCount > 0 ? (
          <p className="text-xs leading-5 text-subtle" data-testid="deck-export-upright">
            Battle and split cards come out upright, like the printed card: the design on its side, its name up the
            left edge.
          </p>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          {/* Deck ZIP */}
          <section className="flex flex-col gap-4 rounded-xl border border-gold/30 bg-gold/5 p-5">
            <header className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gold/15 text-gold">
                <Package className="h-5 w-5" aria-hidden />
              </span>
              <div className="flex flex-col gap-0.5">
                <h3 className="text-base font-semibold text-foreground">Deck package · ZIP</h3>
                <p className="text-xs leading-5 text-muted">Everything about the deck in one download.</p>
              </div>
            </header>
            <ul className="grid gap-1.5 text-sm text-muted">
              <Included icon={ImageIcon}>
                {customCardCount} clean card image{customCardCount === 1 ? "" : "s"}, no watermark
              </Included>
              <Included icon={ScrollText}>
                {areDeckGuidesEnabled()
                  ? "deck.pdf — stats and decklist, plus the how-to-play guide if the deck has one"
                  : "deck.pdf — stats and decklist"}
              </Included>
              <Included icon={FileText}>decklist.txt</Included>
              {hasCover ? <Included icon={Sparkles}>Cover art</Included> : null}
            </ul>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-subtle">Image size</legend>
              <div className="grid grid-cols-2 gap-2">
                {QUALITY_OPTIONS.map((option) => (
                  <ChoiceTile
                    key={option.value}
                    name="export-quality"
                    checked={quality === option.value}
                    onChange={() => patch({ quality: option.value })}
                    label={option.label}
                    detail={option.detail}
                    className={option.wide ? "col-span-2" : undefined}
                  />
                ))}
              </div>
            </fieldset>
            <div className="mt-auto flex items-center justify-between gap-3">
              <span className="text-xs tabular-nums text-subtle">≈ {zipEstimate}</span>
              <Button type="button" disabled={busy || (customCardCount === 0 && realCardCount === 0)} onClick={() => startExport("zip")}>
                <Download className="h-4 w-4" aria-hidden />
                Build ZIP
              </Button>
            </div>
          </section>

          {/* Print PDF */}
          <section className="flex flex-col gap-4 rounded-xl border border-border/70 bg-elevated/30 p-5">
            <header className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-elevated text-foreground">
                <Printer className="h-5 w-5" aria-hidden />
              </span>
              <div className="flex flex-col gap-0.5">
                <h3 className="text-base font-semibold text-foreground">Print proxies · PDF</h3>
                <p className="text-xs leading-5 text-muted">
                  Your custom cards at true card size. Sheets repeat each card by its deck quantity.
                </p>
              </div>
            </header>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-xs font-semibold uppercase tracking-wider text-subtle">Layout</legend>
              <div className="grid gap-2">
                {LAYOUT_OPTIONS.map((option) => (
                  <ChoiceTile
                    key={option.value}
                    name="export-layout"
                    checked={layout === option.value}
                    onChange={() => patch({ layout: option.value })}
                    label={option.label}
                    detail={layoutDetail(option.value, settings)}
                  />
                ))}
              </div>
            </fieldset>
            {layout !== "pages" ? (
              <SheetOptionsFields value={settings} onChange={patch} className="gap-3 sm:grid-cols-1" />
            ) : null}
            <PrintBleedCheckbox
              checked={settings.bleed}
              onChange={(next) => patch({ bleed: next })}
              testId="deck-export-bleed"
              hint={
                layout === "pages"
                  ? "Each page is the card with its bleed, crop marks on the trim."
                  : "Each card runs 1/8″ past its trim; the guides mark the trim. Fewer cards fit on a sheet."
              }
            />
            {realCardCount > 0 ? (
              <p className="text-xs leading-5 text-subtle">
                {realCardCount} real card{realCardCount === 1 ? " not customized yet goes" : "s not customized yet go"} on a checklist page instead of printing.
              </p>
            ) : null}
            <div className="mt-auto flex items-center justify-end">
              <Button type="button" variant="outline" disabled={busy || (customCardCount === 0 && realCardCount === 0)} onClick={() => startExport("pdf")}>
                <Printer className="h-4 w-4" aria-hidden />
                Build PDF
              </Button>
            </div>
          </section>
        </div>

        <span className="sr-only">{deckSlug}</span>
      </DialogContent>
    </Dialog>
  );
}

function Included({ icon: Icon, children }: { icon: typeof ImageIcon; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 shrink-0 text-gold" aria-hidden />
      <span>{children}</span>
    </li>
  );
}

function ChoiceTile({
  name,
  checked,
  onChange,
  label,
  detail,
  className,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  detail: string;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer flex-col gap-0.5 rounded-lg border px-3 py-2 transition-colors",
        checked
          ? "border-primary-bright/60 bg-primary/10"
          : "border-border/60 bg-surface/40 hover:border-border hover:bg-elevated/60",
        className,
      )}
    >
      <input type="radio" name={name} className="sr-only" checked={checked} onChange={onChange} />
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="text-[11px] leading-4 text-subtle">{detail}</span>
    </label>
  );
}

function ProBadge() {
  return (
    <Badge variant="accent" className="text-[10px]">
      Pro
    </Badge>
  );
}
