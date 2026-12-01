import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { FrameCompare } from "@/components/admin/frame-compare";
import {
  FrameReviewChecklist,
  type ChecklistEra,
} from "@/components/admin/frame-review-checklist";
import { FrameVerifyCheckbox } from "@/components/admin/frame-verify-checkbox";
import { FrameReferencePicker } from "@/components/admin/frame-reference-picker";
import { FrameGuide } from "@/components/admin/frame-guide";
import { MarkedRendersPanel } from "@/components/admin/marked-renders-panel";
import { FrameTemplateSignOffPage } from "@/components/admin/frame-template-signoff-page";
import { listFramePreviewCards } from "@/lib/cards/frame-preview-cards";
import {
  framePreviewEditHref,
  groupFramePreviewsByTemplate,
} from "@/lib/cards/frame-preview-groups";
import { firstColourToWalk, walkthroughHref } from "@/lib/creator/frame-preview";
import { countMarkedRenders } from "@/lib/cards/rebake-batch";
import { createAdminClient, isAdminConfigured } from "@/lib/supabase/admin";
import { getFrameProfileOverrides } from "@/lib/cards/frame-profile-overrides";
import {
  FRAME_COLOR_KEYS,
  FRAME_REFERENCES,
  findFrameReference,
  frameComboKey,
  frameReferenceNote,
  frameReferenceOptions,
  referenceThumbUrl,
  referenceTierLabel,
  sampleFramePreview,
  type FrameColorKey,
  type FrameReference,
} from "@/lib/cards/frame-reference-registry";
import { readFrameReviews, type FrameReview } from "@/lib/cards/frame-reviews";
import { AdminLoadError } from "@/components/admin/admin-load-error";
import { listFrameReviewEvents } from "@/lib/cards/frame-review-events";
import { FACE_PARAM, parseCardFace, type CardFace } from "@/lib/cards/card-face";
import { faceUnderTest, isDfcBackBody } from "@/lib/cards/dfc";
import {
  overrideHash,
  verificationState,
} from "@/lib/cards/frame-verification-state";
import { CARD_LAYOUT_VERSION } from "@/lib/cards/layout-version";
import { eraForTemplate } from "@/lib/creator/frame-picker";
import { eraGroupFrameLabel } from "@/lib/creator/frame-resolve";
import {
  FrameCompareFaceError,
  buildFrameComparePayload,
  type FrameComparePayload,
} from "@/lib/scryfall/reference-preview";
import { frameAnatomyOf } from "@/lib/cards/anatomy";
import { crownReferenceFor } from "@/lib/cards/crown";
import { getCurrentProfile } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import type { CardPreviewData } from "@/components/cards/card-preview";
import {
  FRAME_ERA_LABELS,
  FRAME_ERA_VALUES,
  FRAME_TEMPLATE_VALUES,
  type FrameEra,
  type FrameTemplate,
} from "@/types/card";

// ---------------------------------------------------------------------------
// Admin — frame verification.
//
// Checklist mode (default): every (template, color) combination the site
// ships, grouped by era, with its real reference printing and a verify
// checkbox. Checking publishes the combination to the frame picker for all
// users; unchecking withdraws it — verification is the only availability
// gate (lib/cards/frame-availability.ts).
//
// Compare mode (?template=&color=[&ref=]): renders the reference card
// through OUR pipeline (content mapped live from Scryfall — no hand
// transcription) and overlays the official scan with overlay / side-by-side
// / difference modes. The registry lists several printings per combo
// (short text, long text, another set); `ref` picks one of them, an
// admin-pinned printing wins when no `ref` is given. Admin-only; the
// Scryfall lookup isn't logged to scryfall_calls (that table backs per-user
// quotas for end-user features).
//
// Per FACE (TODO 5.0b): a BACK body (FrameProfile.dfc.role "back") is
// compared, scored, walked and ticked on its printing's BACK face — its
// `card_faces[1]`, Scryfall's `/back/` scan — and its rows say so; on any
// other template `&face=back` shows the printing's back as the preview
// draws a legacy back today (the back's content on the front's frame and
// colour) against the back scan, with a Front / Back switch when the
// printing has one. The tick records the combo's own face (a back body's
// back; otherwise the front).
// ---------------------------------------------------------------------------

/** The compare view's own URL for a combo, with the switches it keeps. */
function compareHref(
  template: FrameTemplate,
  color: FrameColorKey,
  options: { ref?: string | null; legendary?: boolean; face?: CardFace | null } = {},
): string {
  const params = new URLSearchParams({ template, color });
  if (options.ref) params.set("ref", options.ref);
  if (options.legendary) params.set("legendary", "1");
  // A back body's face is its own: the parameter names only a front
  // template's back view.
  if (options.face === "back" && !isDfcBackBody(template)) params.set(FACE_PARAM, "back");
  return `/admin/frame-compare?${params.toString()}`;
}

/** The Front / Back switch (TODO 5.0b): on a back body a fixed badge (the
 *  body never dresses a front); elsewhere the two faces of a printing that
 *  has a back scan, and nothing for a single-faced printing. */
function FaceSwitcher({
  template,
  color,
  face,
  hasBackScan,
  refId,
  faceName,
}: {
  template: FrameTemplate;
  color: FrameColorKey;
  face: CardFace;
  hasBackScan: boolean;
  /** The registry alternate on screen (?ref=), kept across the switch. */
  refId: string | null;
  faceName: string | null;
}) {
  const label = (
    <span className="text-[11px] uppercase tracking-wider text-subtle">Face</span>
  );
  if (isDfcBackBody(template)) {
    return (
      <div className="flex flex-wrap items-center gap-1.5" data-testid="face-switcher" data-face="back">
        {label}
        <span className="rounded-md border border-primary/60 bg-primary/15 px-2 py-1 text-[11px] font-medium text-foreground">
          Back{faceName ? ` · ${faceName}` : ""}
        </span>
        <span className="text-[11px] text-muted">
          A back-face frame: compared, scored and ticked against the printing&apos;s back.
        </span>
      </div>
    );
  }
  if (!hasBackScan && face === "front") return null;
  const chips = [
    { key: "front" as const, label: "Front", href: compareHref(template, color, { ref: refId }) },
    { key: "back" as const, label: "Back", href: compareHref(template, color, { ref: refId, face: "back" }) },
  ];
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="face-switcher" data-face={face}>
      {label}
      {chips.map((chip) => (
        <Link
          key={chip.key}
          href={chip.href}
          aria-current={chip.key === face ? "page" : undefined}
          className={cn(
            "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
            chip.key === face
              ? "border-primary/60 bg-primary/15 text-foreground"
              : "border-border/50 text-muted hover:text-foreground",
          )}
        >
          {chip.label}
          {chip.key === face && faceName ? ` · ${faceName}` : ""}
        </Link>
      ))}
      {face === "back" ? (
        <span className="text-[11px] text-muted">
          The back as a legacy back draws today: its content on this frame and the front&apos;s colour. The tick and
          its recorded score stay the front&apos;s.
        </span>
      ) : null}
    </div>
  );
}

export const metadata: Metadata = {
  title: "Frame compare",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function isTemplate(value: string | undefined): value is FrameTemplate {
  return (FRAME_TEMPLATE_VALUES as readonly string[]).includes(value ?? "");
}

function isColorKey(value: string | undefined): value is FrameColorKey {
  return (FRAME_COLOR_KEYS as readonly string[]).includes(value ?? "");
}

/** The switcher between the registry's printings for a combo (+ the pinned
 *  one). Plain links: the page is server-rendered per request. */
function ReferenceSwitcher({
  template,
  color,
  options,
  activeId,
  pinned,
  face,
}: {
  template: FrameTemplate;
  color: FrameColorKey;
  options: FrameReference[];
  activeId: string | null;
  pinned: FrameReference | null;
  /** Kept across the switch (a front template's back view). */
  face: CardFace;
}) {
  if (options.length + (pinned ? 1 : 0) < 2) return null;
  const chip = (label: string, href: string, active: boolean, title?: string) => (
    <Link
      key={href}
      href={href}
      title={title}
      className={cn(
        "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
        active
          ? "border-primary/60 bg-primary/15 text-foreground"
          : "border-border/50 text-muted hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="reference-switcher">
      <span className="text-[11px] uppercase tracking-wider text-subtle">Reference</span>
      {pinned
        ? chip(
            `Pinned · ${pinned.name} (${pinned.set.toUpperCase()})`,
            compareHref(template, color, { face }),
            activeId === null,
          )
        : null}
      {options.map((option, index) => {
        const tier = referenceTierLabel(option);
        const title = [option.note, tier].filter(Boolean).join(" · ");
        return chip(
          `${option.name} (${option.set.toUpperCase()})${index === 0 ? " · default" : ""}${tier ? " · ⚠" : ""}`,
          compareHref(template, color, { ref: option.scryfallId, face }),
          activeId === option.scryfallId,
          title || undefined,
        );
      })}
    </div>
  );
}

/** The "Legendary" toggle (TODO 4.6a): the combo with its crowned print and
 *  the crown switched on, or back. Only where the template draws a crown. */
function LegendaryToggle({
  template,
  color,
  on,
  available,
  face,
}: {
  template: FrameTemplate;
  color: FrameColorKey;
  on: boolean;
  available: boolean;
  face: CardFace;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="legendary-toggle">
      <span className="text-[11px] uppercase tracking-wider text-subtle">Legendary crown</span>
      {[
        { label: "Off", href: compareHref(template, color, { face }), active: !on },
        { label: "On", href: compareHref(template, color, { face, legendary: true }), active: on },
      ].map((chip) => (
        <Link
          key={chip.label}
          href={chip.href}
          aria-current={chip.active ? "page" : undefined}
          className={cn(
            "rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
            chip.active
              ? "border-primary/60 bg-primary/15 text-foreground"
              : "border-border/50 text-muted hover:text-foreground",
          )}
        >
          {chip.label}
        </Link>
      ))}
      {on && !available ? (
        <span className="text-[11px] text-muted">No crowned print for this colour — the sample render is crowned instead.</span>
      ) : null}
    </div>
  );
}

/** Cards a frame-geometry change marked (null stamp) — never fatal. */
async function markedRenderCount(): Promise<number> {
  if (!isAdminConfigured()) return 0;
  try {
    return await countMarkedRenders(createAdminClient());
  } catch {
    return 0;
  }
}

export default async function AdminFrameComparePage({
  searchParams,
}: {
  searchParams: Promise<{
    template?: string;
    color?: string;
    ref?: string;
    legendary?: string;
    face?: string | string[];
  }>;
}) {
  const profile = await getCurrentProfile();
  // Non-admins get a 404 (don't reveal the route exists).
  if (!profile?.is_admin) notFound();

  const { template, color, ref, legendary, face: faceParam } = await searchParams;
  const [{ reviews, error: reviewsError }, markedCount] = await Promise.all([readFrameReviews(), markedRenderCount()]);
  // A failed read reads every combo as unverified and unpinned: say so.
  const reviewsFailed = reviewsError != null;

  // ----- Sign-off mode (TODO 2.4): a template, no colour -----
  if (isTemplate(template) && color === undefined) {
    return (
      <FrameTemplateSignOffPage
        template={template}
        reviews={reviews}
        markedCount={markedCount}
        viewerId={profile.id}
        reviewsFailed={reviewsFailed}
      />
    );
  }

  // ----- Compare mode -----
  if (isTemplate(template) && isColorKey(color)) {
    const review = reviews.get(frameComboKey(template, color));
    // Admin-pinned reference wins over the registry default — unless the
    // admin explicitly picked one of the registry's printings via ?ref=.
    const pinned: FrameReference | null =
      review?.referenceScryfallId && review.referenceName
        ? {
            name: review.referenceName,
            set: review.referenceSet ?? "",
            scryfallId: review.referenceScryfallId,
          }
        : null;
    // "Legendary" (TODO 4.6a): the crowned print and the crown switched on.
    const drawsCrown = frameAnatomyOf(template).crown;
    const crowned = drawsCrown && legendary === "1";
    const crownRef = crowned ? crownReferenceFor(template, color) : null;
    const chosen = crowned ? null : findFrameReference(template, color, ref);
    // The combo's own reference — what a tick records, crowned or not.
    const tickReference = chosen ?? pinned ?? FRAME_REFERENCES[template][color];
    // Crowned with no crowned print for this colour: the sample, crowned.
    const reference = crowned ? crownRef : tickReference;
    const options = frameReferenceOptions(template, color);
    const { note, confirm } = frameReferenceNote(template);
    const tier = referenceTierLabel(reference);
    // The face compared (TODO 5.0b): a back body's back; else `?face=back`
    // or the front.
    const face = faceUnderTest(template, parseCardFace(faceParam));
    // A lookup that THROWS (Scryfall unreachable, a reset connection — not a
    // 404, which answers null) falls back to the sample content below with
    // "Reference lookup failed", like the sign-off's side-by-side, instead
    // of erroring the page. A printing that has no such face is named.
    let payload: FrameComparePayload | null = null;
    let faceMissing: string | null = null;
    if (reference) {
      try {
        payload = await buildFrameComparePayload(reference.scryfallId, template, face);
      } catch (error: unknown) {
        if (error instanceof FrameCompareFaceError) {
          faceMissing = error.message;
        } else {
          console.warn(
            `[frame-compare] reference lookup failed for ${template}/${color} (${reference.scryfallId}):`,
            error instanceof Error ? error.message : error,
          );
        }
      }
    }

    const verified = review?.verified ?? false;
    const overrides = await getFrameProfileOverrides();
    const currentHash = overrideHash(overrides[template] ?? null);
    const state = verificationState(
      {
        verified,
        verifiedLayoutVersion: review?.verifiedLayoutVersion ?? null,
        verifiedOverrideHash: review?.verifiedOverrideHash ?? null,
        colorKey: color,
      },
      template,
      currentHash,
    );
    const history = await listFrameReviewEvents(template, color);
    const recordedScore = (review?.scoreJson as { overall?: number } | null)?.overall;

    // Fall back to sample content when there's no reference (or the lookup
    // failed) — the frame can still be eyeballed. Saved layout overrides are
    // attached so this page renders EXACTLY what users see (the editor's
    // draft supersedes them while editing).
    const basePreview =
      payload?.preview ??
      (sampleFramePreview(template, color) as CardPreviewData);
    const preview: CardPreviewData = crowned
      ? {
          ...basePreview,
          // The sample stands in for a colour with no crowned print: make it
          // Legendary so the crown shows.
          supertype: /\blegendary\b/i.test(basePreview.supertype ?? "")
            ? basePreview.supertype
            : ["Legendary", basePreview.supertype].filter(Boolean).join(" "),
          frameStyle: { ...basePreview.frameStyle, crown: true },
          profileOverrides: overrides,
        }
      : { ...basePreview, profileOverrides: overrides };

    const referenceLine =
      reference && payload
        ? `Reference: ${reference.name} (${reference.set.toUpperCase()})${
            crownRef ? " — crowned print" : chosen ? "" : pinned ? " — admin-pinned" : ""
          }${
            payload.face === "back"
              ? ` — back face${payload.faceName ? ` (${payload.faceName})` : ""}`
              : payload.faceName
                ? ` — front face (${payload.faceName})`
                : ""
          }.${
            // What to compare when the printing isn't the whole card
            // (split/m: the gold half of a hybrid // gold split).
            // (Not crowned, the reference IS the tick's — a FrameReference.)
            !crownRef && tickReference?.note ? ` ${tickReference.note}` : ""
          }${tier && !crownRef ? ` ⚠ ${tier[0].toUpperCase()}${tier.slice(1)}.` : ""}`
        : reference && faceMissing
          ? `${faceMissing} Showing sample content instead.`
          : reference
            ? `Reference lookup failed (${reference.name}) — showing sample content instead. Reload to retry.`
            : "No real printing exists for this combination — eyeball the sample render.";

    return (
      <DashboardShell>
        <Link
          href="/admin/frame-compare"
          className="mb-4 inline-flex items-center gap-1.5 rounded-md border border-border/50 px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-border-strong hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to all frames
        </Link>
        <PageHeader
          // The template key beside the label (TODO 4.48a: labels repeat
          // across eras — "Standard", "Land").
          eyebrow={`Admin · Frame compare · ${template}`}
          title={`${eraGroupFrameLabel(template)} · ${color.toUpperCase()}`}
          description={referenceLine}
          actions={
            <span className="flex flex-wrap items-center gap-4">
              <FrameReferencePicker
                template={template}
                colorKey={color}
                isCustom={Boolean(pinned)}
                face={faceUnderTest(template)}
              />
              <FrameVerifyCheckbox
                template={template}
                colorKey={color}
                verified={verified}
                referenceId={tickReference?.scryfallId ?? null}
                withLabel
              />
            </span>
          }
        />
        {reviewsFailed ? <AdminLoadError what="the frame reviews" className="mt-4" /> : null}
        <MarkedRendersPanel initialCount={markedCount} />
        {verified ? (
          <div
            className={cn(
              "mt-3 rounded-md border px-3 py-2 text-xs leading-5",
              state.stale
                ? "border-gold/50 bg-gold/5 text-foreground"
                : "border-border/50 text-muted",
            )}
            data-testid="verification-record"
          >
            {state.stale ? (
              <strong className="mr-1">Needs re-verification:</strong>
            ) : state.legacy ? (
              <strong className="mr-1">Verified (no record):</strong>
            ) : (
              <strong className="mr-1">Verified:</strong>
            )}
            {state.stale
              ? `${state.reasons.join("; ")}. Tick the box again once it looks right.`
              : state.legacy
                ? "ticked before layout versions were recorded — tick it again to record the current layout, override and score."
                : `layout v${review?.verifiedLayoutVersion} · override ${review?.verifiedOverrideHash}${
                    typeof recordedScore === "number" ? ` · frame score ${recordedScore}%` : ""
                  } — current layout v${CARD_LAYOUT_VERSION} · override ${currentHash}.`}
          </div>
        ) : null}
        {history.length > 0 ? (
          <details className="mt-3 rounded-md border border-border/40 px-3 py-2 text-xs text-muted">
            <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-subtle">
              History ({history.length})
            </summary>
            <ul className="mt-2 flex flex-col gap-1">
              {history.map((event) => (
                <li key={event.id} className="flex flex-wrap gap-2 tabular-nums">
                  <span className="text-subtle">{event.createdAt.slice(0, 16).replace("T", " ")}</span>
                  <span className="font-medium text-foreground">{event.action}</span>
                  {event.colorKey === "*" ? <span>(whole template)</span> : null}
                  {event.layoutVersion != null ? <span>layout v{event.layoutVersion}</span> : null}
                  {event.overrideHash ? <span>override {event.overrideHash}</span> : null}
                  {typeof (event.scoreJson as { overall?: number } | null)?.overall === "number" ? (
                    <span>frame {(event.scoreJson as { overall: number }).overall}%</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        <div className="mt-4 flex flex-col gap-3">
          <p className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <Link
              href={walkthroughHref({ template, colorKey: color, ref: chosen?.scryfallId ?? null, face })}
              className="text-muted underline-offset-2 hover:text-foreground hover:underline"
              title={`Open the creator on this frame and colour as an admin preview, prefilled from the reference printing on screen (TODO 2.2)${
                face === "back" ? ", with the preview on the back face" : ""
              }.`}
            >
              Walk the stepper on {template}/{color}
              {face === "back" ? " (back face)" : ""}
            </Link>
            <Link
              href={`/admin/frame-compare?template=${template}`}
              className="text-muted underline-offset-2 hover:text-foreground hover:underline"
              title="Score every colour, see the walked previews and publish the whole template (TODO 2.4)."
            >
              Sign off {template}
            </Link>
          </p>
          <FaceSwitcher
            template={template}
            color={color}
            face={face}
            hasBackScan={payload?.hasBackScan ?? false}
            refId={chosen?.scryfallId ?? null}
            faceName={payload?.faceName ?? null}
          />
          {drawsCrown ? (
            <LegendaryToggle
              template={template}
              color={color}
              on={crowned}
              available={crownRef !== null}
              face={face}
            />
          ) : null}
          {crowned ? null : (
            <ReferenceSwitcher
              template={template}
              color={color}
              options={options}
              activeId={chosen?.scryfallId ?? (pinned ? null : (reference?.scryfallId ?? null))}
              pinned={pinned}
              face={face}
            />
          )}
          {confirm || note ? (
            <p
              className={cn(
                "rounded-md border px-3 py-2 text-xs leading-5",
                confirm
                  ? "border-gold/40 bg-gold/5 text-foreground"
                  : "border-border/50 text-muted",
              )}
              data-testid="reference-note"
            >
              {confirm ? (
                <strong className="mr-1">Confirm the thumbnail before trusting this reference.</strong>
              ) : null}
              {note}
            </p>
          ) : null}
        </div>
        <div className="mt-6 flex flex-col gap-4">
          <FrameGuide />
          <FrameCompare
            key={`${template}/${color}/${reference?.scryfallId ?? "sample"}${crowned ? "/crowned" : ""}${
              face === "back" ? "/back" : ""
            }`}
            preview={preview}
            scanUrl={payload?.scanUrl ?? null}
            scanAlt={`Official scan of ${reference?.name ?? "reference card"}${
              payload?.face === "back" ? " (back face)" : ""
            }`}
            template={template}
            colorKey={color}
            referenceId={chosen?.scryfallId ?? null}
            face={face}
            savedOverride={overrides[template] ?? null}
          />
        </div>
      </DashboardShell>
    );
  }

  // ----- Checklist mode -----
  const templatesByEra = new Map<FrameEra, FrameTemplate[]>();
  for (const t of FRAME_TEMPLATE_VALUES) {
    const era = eraForTemplate(t);
    templatesByEra.set(era, [...(templatesByEra.get(era) ?? []), t]);
  }

  const [checklistOverrides, previewCards] = await Promise.all([
    getFrameProfileOverrides(),
    // Walked preview cards (TODO 2.3), listed under their template.
    listFramePreviewCards(profile.id),
  ]);
  const previewsByTemplate = groupFramePreviewsByTemplate(previewCards);
  const stateOf = (review: FrameReview | undefined, t: FrameTemplate) =>
    verificationState(
      {
        verified: review?.verified ?? false,
        verifiedLayoutVersion: review?.verifiedLayoutVersion ?? null,
        verifiedOverrideHash: review?.verifiedOverrideHash ?? null,
        ...(review ? { colorKey: review.colorKey } : {}),
      },
      t,
      overrideHash(checklistOverrides[t] ?? null),
    );
  const eras: ChecklistEra[] = FRAME_ERA_VALUES.filter((era) =>
    templatesByEra.has(era),
  ).map((era) => ({
    era,
    label: FRAME_ERA_LABELS[era],
    templates: (templatesByEra.get(era) ?? []).map((t) => {
      const { note, confirm } = frameReferenceNote(t);
      // A back body's rows show, compare and walk the printing's BACK face
      // (TODO 5.0b).
      const face = faceUnderTest(t);
      const combos = FRAME_COLOR_KEYS.map((colorKey) => {
          const review = reviews.get(frameComboKey(t, colorKey));
          const custom =
            review?.referenceScryfallId && review.referenceName
              ? {
                  name: review.referenceName,
                  set: review.referenceSet ?? "",
                  scryfallId: review.referenceScryfallId,
                }
              : null;
          const reference = custom ?? FRAME_REFERENCES[t][colorKey];
          const alternates = Math.max(0, frameReferenceOptions(t, colorKey).length - 1);
          const state = stateOf(review, t);
          return {
            colorKey,
            colorLabel: colorKey.toUpperCase(),
            verified: review?.verified ?? false,
            isCustomReference: Boolean(custom),
            referenceId: reference?.scryfallId ?? null,
            stale: state.stale,
            staleReasons: state.reasons,
            legacy: state.legacy,
            alternates,
            tier: referenceTierLabel(custom ? null : FRAME_REFERENCES[t][colorKey]),
            reference: reference
              ? {
                  name: reference.name,
                  set: reference.set,
                  thumbUrl: referenceThumbUrl(reference, face),
                }
              : null,
            walkHref: walkthroughHref({ template: t, colorKey, face }),
          };
        });
      return {
        template: t,
        label: eraGroupFrameLabel(t),
        hasOverride: Boolean(checklistOverrides[t]),
        note,
        confirm,
        face,
        combos,
        walkHref: walkthroughHref({ template: t, colorKey: firstColourToWalk(combos), face }),
        signOffHref: `/admin/frame-compare?template=${t}`,
        previews: (previewsByTemplate.get(t) ?? []).map((card) => ({
          id: card.id,
          title: card.title,
          colorKey: card.colorKey,
          createdAt: card.createdAt,
          editHref: card.ownedByViewer ? framePreviewEditHref(card) : null,
        })),
      };
    }),
  }));

  const allCombos = eras.flatMap((e) => e.templates).flatMap((t) => t.combos);
  const verifiedCount = allCombos.filter((c) => c.verified).length;
  const staleCount = allCombos.filter((c) => c.verified && c.stale).length;
  const withReference = allCombos.filter((c) => c.reference).length;

  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Admin"
        title="Frame verification"
        description="Every frame/color combination the site ships, with the real printing to verify against. Checking a box publishes that combination to the frame picker; every combination stays out of the picker until it is verified."
        actions={
          <span className="flex flex-wrap items-center gap-2">
            <Badge variant="default">
              {withReference}/{allCombos.length} with a reference
            </Badge>
            {staleCount > 0 ? (
              <Badge variant="default">{staleCount} need re-verification</Badge>
            ) : null}
            <Badge variant="primary">
              {verifiedCount}/{allCombos.length} verified
            </Badge>
          </span>
        }
      />
      {reviewsFailed ? <AdminLoadError what="the frame reviews" className="mt-4" /> : null}
      <MarkedRendersPanel initialCount={markedCount} />
      <div className="mt-6 flex flex-col gap-4">
        <FrameGuide defaultOpen />
        <FrameReviewChecklist eras={eras} />
      </div>
    </DashboardShell>
  );
}
