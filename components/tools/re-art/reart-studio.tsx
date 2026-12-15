"use client";

import Link from "@/components/ui/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, Loader2, Paintbrush, Play, Sparkles } from "lucide-react";
import { ReartCardWordsDialog } from "./reart-card-words-dialog";
import { ReartEarlierPicturesDialog } from "./reart-earlier-pictures-dialog";
import { ReartUndoDialog } from "./reart-undo-dialog";
import { ReartScenesDialog } from "./reart-scenes-dialog";
import { handReartRunToServerAction } from "@/lib/tools/re-art/background-actions";
import { requestReartBackgroundStop } from "@/lib/tools/re-art/background-client";
import { Button } from "@/components/ui/button";
import { ChipGroup } from "@/components/ui/chip-group";
import { FieldGroup } from "@/components/creator/field-group";
import { useUpgradeModal } from "@/components/billing/upgrade-modal-provider";
import { useLeaveWarning } from "@/components/ai/use-leave-warning";
import { BulkProgress } from "@/components/tools/bulk-customize/bulk-progress";
import { useBulkRunner } from "@/components/tools/bulk-customize/use-bulk-runner";
import { remainingCapacity, type CardCapacity } from "@/lib/billing/capacity-copy";
import type { GenerationJobView, JobStep } from "@/lib/ai/generation-jobs";
import { trackToolEvent } from "@/lib/tools/track-client";
import {
  type ReartBackground,
  reartBackgroundIsLive,
  REART_BACKGROUND_UNAVAILABLE,
  REART_BACKGROUND_ON_COPY,
  REART_BACKGROUND_STOP_FAILED,
  REART_MAX_CARDS,
  REART_SCENES_AT_ONCE,
  EMPTY_REART_STYLE,
  REART_DEFAULT_METHOD,
  REART_DEFAULT_MODEL,
  REART_DEFAULT_VISIBILITY,
  REART_METHODS,
  REART_METHOD_HINTS,
  REART_METHOD_LABELS,
  REART_MODELS,
  REART_SAMPLE_MAX,
  REART_SCOPE_HINTS,
  REART_SCOPE_LABELS,
  REART_SCOPE_VALUES,
  REART_TOOL_SLUG,
  REART_VISIBILITY_VALUES,
  REART_REFERENCE_WITH_RESTYLE,
  buildReartPrompt,
  cleanReartIpName,
  normalizeReartStyle,
  reartMethodVerb,
  reartModelLabel,
  reartModelOf,
  reartWordingOf,
  reartRunMode,
  reartRunOutcome,
  reartStateCountsInStyle,
  reartStateIsSettled,
  reartStyleProblem,
  sameReartStyle,
  sameReartStyleFields,
  scopeTakes,
  suggestReartSample,
  type ReartRunInput,
  type ReartScope,
  type NormalReartStyle,
  type ReartMethod,
  type ReartModelId,
  type ReartStudioEntry,
  type ReartVisibility,
} from "@/lib/tools/re-art/model";
import { restoreReartArtAction, saveReartStyleAction, setReartLocksAction } from "@/lib/tools/re-art/actions";
import type { ReartRun, StoredReartStyle } from "@/lib/tools/re-art/server";
import { ReartStylePanel } from "./reart-style-panel";
import { ReartConfirmDialog } from "./reart-confirm-dialog";
import { ReartCardGrid, type ReartGridFilter } from "./reart-card-grid";
import { ReartRunList } from "./reart-run-list";

// ---------------------------------------------------------------------------
// The Re-art studio for one deck: (1) the deck's style, (2) a sample of a
// few cards to judge it, (3) the whole deck — each priced in the confirm
// before anything is charged — then each card on its own (re-roll, paint
// one, put its old art back). A run goes through Bulk Customize's runner
// (the AI jobs' one step door) and its progress panel; the page behind is
// refreshed as cards land.
//
// The runner lives in the browser, so what a run came to is the studio's to
// say (the tool's log, lib/tools/track-client.ts trackToolEvent):
// `run_finished` each time the runner ends — painted, failed, credits
// really charged, why it stopped — and the maker's `stop`, `continue` and
// `retry`. Numbers and codes only.
// ---------------------------------------------------------------------------

const VISIBILITY_LABELS: Record<ReartVisibility, string> = {
  public: "Public",
  unlisted: "Unlisted",
  private: "Private",
};

/** How often the cards behind a running batch are re-read. */
const REFRESH_EVERY_MS = 8_000;
/** How often the page reads a carried run's row again when no card lands. */
const CARRIED_REFRESH_MS = 60_000;

/** `background`: the run is long enough to walk away from — its confirm
 *  offers "Keep painting if I close this page" (0218). */
type Confirm = { title: string; description: string; input: ReartRunInput; background?: boolean };

/** What a run's confirm says of the style it paints in: the licensed
 *  property it names, and whether a reference picture goes with each prompt. */
const licenceOf = (style: { ipName?: string; referenceUrl?: string | null } | null | undefined) => ({
  ipName: cleanReartIpName(style?.ipName),
  reference: Boolean(style?.referenceUrl),
});

/** A stored style as the form holds it (no version). */
const styleOf = (stored: StoredReartStyle): NormalReartStyle => ({
  preset: stored.preset,
  theme: stored.theme,
  mode: stored.mode,
  prompt: stored.prompt,
  // The licensed property it names and its reference picture (0214): keys
  // only where the style holds one.
  ...(stored.ipName ? { ipName: stored.ipName } : {}),
  ...(stored.referenceUrl ? { referenceUrl: stored.referenceUrl } : {}),
});

export function ReartStudio({
  deck,
  storedStyle,
  entries,
  username,
  capacity,
  balance,
  aiAvailable,
  sceneAvailable = false,
  canPickModel = false,
  pausedRunId,
  background = null,
  runs,
}: {
  deck: { id: string; slug: string; title: string };
  storedStyle: StoredReartStyle | null;
  entries: ReartStudioEntry[];
  username: string | null;
  capacity: CardCapacity | null;
  balance: number | null;
  aiAvailable: boolean;
  /** A text model is configured: "Write a scene with AI" (0217) is offered. */
  sceneAvailable?: boolean;
  /** The viewer may name the model that paints (admins and testers —
   *  canPickReartModel; the server holds the same rule). Absent: the picker
   *  isn't shown and every run is Automatic. */
  canPickModel?: boolean;
  pausedRunId: string | null;
  /** The server's part of that run, where it was handed one (0218): alive,
   *  the studio shows the run going on; otherwise it offers Continue. */
  background?: ReartBackground | null;
  runs: ReartRun[];
}) {
  const router = useRouter();
  const upgrade = useUpgradeModal();
  const [savedStyle, setSavedStyle] = useState<StoredReartStyle | null>(storedStyle);
  const [style, setStyle] = useState<NormalReartStyle>(storedStyle ? styleOf(storedStyle) : EMPTY_REART_STYLE);
  /** The card whose own words are being written (0209). */
  const [wordsEntry, setWordsEntry] = useState<ReartStudioEntry | null>(null);
  const [wordsOpen, setWordsOpen] = useState(false);
  /** The card whose earlier pictures are open (0215) — by id, so the dialog
   *  shows the page's latest reading of it. */
  const [earlierId, setEarlierId] = useState<string | null>(null);
  const [earlierOpen, setEarlierOpen] = useState(false);
  const earlierEntry = earlierId ? (entries.find((entry) => entry.id === earlierId) ?? null) : null;
  const [saving, startSaving] = useTransition();
  const [saveError, setSaveError] = useState<string | null>(null);
  /** The form paints another LOOK than the deck's saved one (or none is
   *  saved): a run in it starts a new version, and one card can't be
   *  painted until it is saved. */
  const lookChanged = !savedStyle || !sameReartStyle(savedStyle, style);
  /** The form holds something to save: another look, or the OTHER mode's
   *  draft (a prompt written and then left for the template — the same
   *  look, but it was dropped on a reload). */
  const dirty = !savedStyle || !sameReartStyleFields(savedStyle, style);
  /** The maker ticked the sentence about the licensed property the form
   *  names (0214). Needed — and sent, and recorded by the server — only
   *  while the deck's saved style doesn't name that property. */
  const [attested, setAttested] = useState(false);
  const formIpName = cleanReartIpName(style.ipName);
  const needsConfirmation = formIpName !== "" && formIpName !== (savedStyle?.ipName ?? "");
  const problem =
    reartStyleProblem(style) ??
    (needsConfirmation && !attested ? "Tick the confirmation under the property's name first." : null);
  /** What a run that carries the form's style sends with it. */
  const confirmation = needsConfirmation && attested ? { attested: true } : {};
  const hasReference = Boolean(style.referenceUrl);

  /** The cards the tool can paint — a LOCKED one (0216) is never one of a
   *  run's, a sample's or a count's, though it stays in the list. */
  const paintable = useMemo(() => entries.filter((entry) => entry.kind !== "skip" && !entry.locked), [entries]);
  /** The cards picked with "Select cards" (0216), by entry. */
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [locking, startLocking] = useTransition();
  /** The run whose undo is open. */
  const [undoRun, setUndoRun] = useState<string | null>(null);
  const [undoOpen, setUndoOpen] = useState(false);
  /** "Keep painting if I close this page" (0218), as the run's confirm
   *  shows it: on unless the maker turns it off. */
  const [keepGoing, setKeepGoing] = useState(true);
  /** The run the server is carrying alongside this page (its job id). */
  const [carried, setCarried] = useState<string | null>(null);
  /** A Stop of the server's part that hasn't been answered yet (its run),
   *  and one the server never acknowledged. */
  const [stopping, setStopping] = useState<string | null>(null);
  const [stopFailed, setStopFailed] = useState<string | null>(null);
  /** "Write scenes…" for the cards picked in the list (0217). */
  const [scenesFor, setScenesFor] = useState<ReartStudioEntry[] | null>(null);
  const [scenesOpen, setScenesOpen] = useState(false);
  /** Cards a batch wrote a scene for on this page: they have words of their
   *  own now, whatever the list last read says (the page's re-read may not
   *  have landed when "Write scenes…" is pressed again). */
  const [sceneWritten, setSceneWritten] = useState<ReadonlySet<string>>(new Set());
  const [sample, setSample] = useState<Set<string>>(
    () =>
      new Set(
        suggestReartSample(
          // Settled cards last: a sample is a named paint, and a card that
          // was given its own art back — or other art since — is someone's
          // choice, never a default pick.
          paintable.map((entry) => ({ id: entry.id, board: entry.board, bucket: entry.bucket, inStyle: reartStateIsSettled(entry.state) })),
        ),
      ),
  );
  const [scope, setScope] = useState<ReartScope>("all");
  const [visibility, setVisibility] = useState<ReartVisibility>(REART_DEFAULT_VISIBILITY);
  /** The model that paints the next run (for testing; 0211). Not part of
   *  the deck's style: cards painted by any model are in the same style. */
  const [pickedModel, setModel] = useState<ReartModelId>(REART_DEFAULT_MODEL);
  const model: ReartModelId = canPickModel ? pickedModel : REART_DEFAULT_MODEL;
  const picked = reartModelOf(model);
  /** What each picture of the next run starts from (for testing; 0212):
   *  the prompt alone, or the card's own art. Not part of the style. */
  const [pickedMethod, setMethod] = useState<ReartMethod>(REART_DEFAULT_METHOD);
  // One picture goes with a prompt: with a reference picture in the style
  // every picture starts from the prompt (the other chip is off, and says
  // why) — and the pick is dropped, so removing the picture later never
  // brings "the card's own art" back unasked (a reset during render).
  if (hasReference && pickedMethod !== REART_DEFAULT_METHOD) setMethod(REART_DEFAULT_METHOD);
  const method: ReartMethod = canPickModel && !hasReference ? pickedMethod : REART_DEFAULT_METHOD;
  /** The wording the next run's prompts are in, and the most the model reads. */
  const { framing, bodyMax } = reartWordingOf(model, method, hasReference);
  const [filter, setFilter] = useState<ReartGridFilter>("all");
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [job, setJob] = useState<GenerationJobView | null>(null);
  const [skipped, setSkipped] = useState<Array<{ name: string; reason: string }>>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const runner = useBulkRunner(job);
  const progressRef = useRef<HTMLHeadingElement>(null);

  // A sample entry that left the deck drops out of the sample.
  const sampleIds = useMemo(() => [...sample].filter((id) => paintable.some((entry) => entry.id === id)), [sample, paintable]);
  /** A sample card that shows a picture Re-art painted: painting it again
   *  replaces that picture — kept to go back to (the sample's confirm says
   *  so). */
  const sampleReplacesReart = useMemo(
    () => paintable.some((entry) => entry.artNow === "reart" && sampleIds.includes(entry.id)),
    [paintable, sampleIds],
  );
  /** A sample that holds a real card MAKES a card of the maker's own. */
  const sampleMakesCards = useMemo(
    () => paintable.some((entry) => entry.kind === "printing" && sampleIds.includes(entry.id)),
    [paintable, sampleIds],
  );

  const inStyle = paintable.filter((entry) => reartStateCountsInStyle(entry.state)).length;
  /** Painted in this style and showing other art now: a run over the deck
   *  leaves them as they are (a re-roll paints one). */
  const otherArtNow = paintable.filter((entry) => scopeTakes(scope, entry.kind) && entry.state === "changed").length;
  const paintedInSaved = paintable.filter((entry) => entry.state === "in_style").length;
  /** As the list's "Left as they are" filter counts them: the cards a run
   *  never paints, and the ones that show other art now. */
  const leftAsTheyAre = entries.length - paintable.length + paintable.filter((entry) => entry.state === "changed").length;
  const toPaint = lookChanged
    ? paintable.filter((entry) => scopeTakes(scope, entry.kind)).length
    : paintable.filter((entry) => scopeTakes(scope, entry.kind) && !reartStateIsSettled(entry.state)).length;
  const slots = capacity ? remainingCapacity(capacity) : null;

  // One card's whole prompt as the form's style would send it — the first
  // card a run would paint, built by the function the step paints with.
  const promptPreview = useMemo(() => {
    // A card painted from the DECK's prompt: one with no words of its own,
    // else one whose words stand in it — never one that uses only its own
    // words (its prompt shows nothing of the deck's) unless every card does.
    const card = paintable.find((entry) => !entry.words) ?? paintable.find((entry) => !entry.words?.only) ?? paintable[0];
    if (!card) return null;
    const built = buildReartPrompt(
      { title: card.name, typeLine: card.typeLine, rulesText: card.rulesText, flavorText: card.flavorText },
      style,
      card.words,
      // In the wording the picked model is sent, held to what it reads —
      // and as a restyle's when the pictures start from the cards' art.
      framing,
      bodyMax,
      method,
    );
    return {
      name: card.name,
      prompt: built.prompt,
      // Longer than a picture's prompt can be: its end is left out.
      cut: built.cut,
      // A real card's text isn't known here: it is read when it is painted.
      partial: card.kind === "printing",
    };
  }, [paintable, style, framing, bodyMax, method]);

  const doneCount = runner.steps.filter((s) => s.status === "done").length;
  const failedCount = runner.steps.filter((s) => s.status === "failed").length;
  const total = runner.steps.length;
  const settled = job !== null && !runner.running && doneCount + failedCount === total;
  const paused = job !== null && !runner.running && runner.paused && !settled;
  const running = job !== null && runner.running;
  /** The server is carrying this run too: closing the page doesn't stop it.
   *  The page's re-reads say when its part has ended (the hour ran out, the
   *  run was stopped) or when nobody is driving it any more (a preview has
   *  no cron): this page then paints the rest alone, as it always did. */
  const serverEnded = job !== null && background?.jobId === job.id && !reartBackgroundIsLive(background);
  const carriedNow = job !== null && carried === job.id && !serverEnded;
  // …and a Stop the server hasn't answered keeps the warning: leaving
  // before it lands could leave the server painting.
  useLeaveWarning((running && !carriedNow) || stopping !== null);

  // The cards behind the run: re-read as they land (at most every few
  // seconds) and once more when a run ends.
  const lastRefresh = useRef(0);
  useEffect(() => {
    if (!running || doneCount === 0) return;
    if (Date.now() - lastRefresh.current < REFRESH_EVERY_MS) return;
    lastRefresh.current = Date.now();
    router.refresh();
  }, [doneCount, running, router]);
  useEffect(() => {
    if (runner.runsEnded > 0) router.refresh();
  }, [runner.runsEnded, router]);
  // While the server carries the run, its row is read again every minute
  // even when no card lands (a slow stretch): "the server is carrying this"
  // is read from when it last looked, and must not go stale on screen.
  useEffect(() => {
    if (!running || carried === null) return;
    const timer = setInterval(() => {
      lastRefresh.current = Date.now();
      router.refresh();
    }, CARRIED_REFRESH_MS);
    return () => clearInterval(timer);
  }, [running, carried, router]);
  useEffect(() => {
    if (runner.stoppedBy === "CARD_CAPACITY") upgrade.open("capacity", "reart_deck");
    if (runner.stoppedBy === "INSUFFICIENT_CREDITS") upgrade.open("credits", "reart_deck");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner.stoppedBy]);

  // The run's outcome for the tool's log, once each time the runner ends
  // (after the refresh above, so the page's re-read never waits for it).
  // `passStart` is the job's steps as this pass began: a continued run
  // reports each pass's own cards and credits.
  const passStart = useRef<JobStep[]>([]);
  const reportedPass = useRef<string | null>(null);
  const resumedRun = useRef(false);
  useEffect(() => {
    if (!job || runner.runsEnded === 0) return;
    const pass = `${job.id}:${runner.runsEnded}`;
    if (reportedPass.current === pass) return;
    reportedPass.current = pass;
    const outcome = reartRunOutcome({
      before: passStart.current,
      after: runner.steps,
      retried: runner.runsEnded > 1,
      stoppedBy: runner.stoppedBy,
      error: runner.error !== null,
    });
    passStart.current = runner.steps;
    trackToolEvent(REART_TOOL_SLUG, "run_finished", {
      ...outcome,
      mode: reartRunMode(job.request),
      pass: runner.runsEnded,
      resumed: resumedRun.current,
      // The model the run named (a code from the tool's own list; 0211),
      // and a run that started from the cards' own art (0212).
      ...(typeof job.request?.model === "string" ? { model: job.request.model } : {}),
      ...(job.request?.method === "restyle" ? { method: "restyle" } : {}),
    });
    // Only the end of a pass reports; the values are that render's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runner.runsEnded]);

  const begin = (next: GenerationJobView, left: Array<{ name: string; reason: string }>, resumed = false) => {
    passStart.current = next.steps;
    reportedPass.current = null;
    resumedRun.current = resumed;
    setConfirmOpen(false);
    setSkipped(left);
    setJob(next);
    // The run's own heading takes the focus once it is on screen.
    requestAnimationFrame(() => progressRef.current?.focus());
  };

  const saveStyle = () => {
    setSaveError(null);
    startSaving(async () => {
      const result = await saveReartStyleAction(deck.id, style, { attested: needsConfirmation && attested });
      if (!result.ok) {
        setSaveError(result.error);
        return;
      }
      setSavedStyle({ ...result.style, version: result.version });
      setStyle(result.style);
      setAttested(false);
      toast.success("Style saved for this deck.");
      router.refresh();
    });
  };

  const openConfirm = (next: Confirm) => {
    setConfirm(next);
    setConfirmOpen(true);
  };

  const sampleBlocked = problem ?? (sampleIds.length === 0 ? "Tick “In the sample” on a card or two first." : null);
  const deckBlocked =
    problem ??
    (toPaint === 0
      ? otherArtNow > 0
        ? "No card is waiting to be painted. A card that has other art now is left as it is: re-roll it to paint it."
        : "Every card here is in the deck's style already."
      : null);
  const lockedReason = running ? "Wait for the run to finish." : null;

  // One card is painted in the deck's SAVED style (a one-card run names no
  // style: sending the form's would make it the deck's and put every other
  // card out of style). So while the form shows a style that isn't saved,
  // one-card paints wait — they used to paint in the saved one without a
  // word.
  const paintBlocked = !savedStyle
    ? "Save the deck's style first: one card is painted in the saved style."
    : lookChanged
      ? "You changed the style. Save it or undo your changes first: one card is painted in the deck's saved style."
      : null;

  const paintOne = (entry: ReartStudioEntry) => {
    if (running || busy) return;
    if (paintBlocked) {
      toast.error(paintBlocked);
      return;
    }
    // EVERY one-card paint goes through the confirm, which prices it and
    // charges nothing until Paint is pressed. A real card's price (and its
    // card slot) is only known once its printing is read; the maker's own
    // card used to be charged the moment its link was pressed — and a
    // re-roll replaces a picture that can't be brought back.
    const description =
      entry.kind === "printing"
        ? "It becomes your own card, painted in the deck's saved style."
        : entry.ownPictureOnCard
          ? // This deck's own picture is on it: a re-roll keeps it (0215).
            "The picture Re-art painted on it is kept: you can go back to it under “Earlier pictures”."
          : entry.artNow === "reart"
            ? "This replaces the picture on it now, which Re-art painted for another of your decks. That deck keeps it."
            : entry.artNow === "own"
              ? "Your card gets new art in the deck's saved style. The art it has now can be put back from this page."
              : // No art, or not known (the other decks couldn't be asked):
                // nothing is promised either way.
                "Your card gets new art in the deck's saved style.";
    openConfirm({
      title: `${entry.state ? "Re-roll" : "Paint"} ${entry.name}`,
      description: `${description} Nothing is charged until you press Paint.`,
      input: { deckId: deck.id, entryIds: [entry.id], scope: "all", visibility, model, method },
    });
  };

  // Several cards at once (the list's selection): each is painted in the
  // deck's SAVED style, as one card is, and priced in the confirm first.
  const paintSelected = (picked: ReartStudioEntry[]) => {
    if (running || busy || picked.length === 0) return;
    if (paintBlocked) {
      toast.error(paintBlocked);
      return;
    }
    if (picked.length === 1) {
      paintOne(picked[0]);
      return;
    }
    // One run names at most this many cards (the plan's own limit): said
    // here, in words, rather than refused as a run that "couldn't be read".
    if (picked.length > REART_MAX_CARDS) {
      toast.error(`A selection paints up to ${REART_MAX_CARDS} cards at a time — you picked ${picked.length}. Pick fewer, or use “Re-art the deck…”.`);
      return;
    }
    const keeps = picked.some((entry) => entry.ownPictureOnCard);
    openConfirm({
      background: true,
      title: `Paint ${picked.length} selected cards`,
      description: `Each is painted in the deck's saved style.${
        keeps ? " A picture Re-art painted on one of them is kept: you can go back to it under “Earlier pictures”." : ""
      } Nothing is charged until you press Paint.`,
      input: { deckId: deck.id, entryIds: picked.map((entry) => entry.id), scope: "all", visibility, model, method },
    });
  };

  // An AI-written scene (0217) is the card's own words — a SCENE: offered
  // where a text model is configured and the run paints from the prompt (a
  // run that starts from the card's own art reads the words as what
  // CHANGES in that picture).
  const canScene = sceneAvailable && method === "paint";
  // A scene is written for the deck's SAVED world: while the form shows a
  // style that isn't saved, it waits (as one card's paint does).
  const sceneBlocked = !savedStyle
    ? "Save the deck's style first: a scene is written for the deck's saved world."
    : lookChanged
      ? "You changed the style. Save it or undo your changes first: a scene is written for the deck's saved world."
      : null;
  const writeScenes = (picked: ReartStudioEntry[]) => {
    if (running || busy || picked.length === 0) return;
    if (sceneBlocked) {
      toast.error(sceneBlocked);
      return;
    }
    // One scene a CARD: a card on two rows of the deck is painted once,
    // from its first row's words — a scene for the second would be paid
    // for and never painted.
    const cardsSeen = new Set<string>();
    const once = picked.filter((entry) => {
      const cardId = entry.card?.id;
      if (!cardId) return true;
      if (cardsSeen.has(cardId)) return false;
      cardsSeen.add(cardId);
      return true;
    });
    if (once.length > REART_SCENES_AT_ONCE) {
      toast.error(`Scenes are written for up to ${REART_SCENES_AT_ONCE} cards at a time — you picked ${once.length}. Pick fewer.`);
      return;
    }
    setScenesFor(once);
    setScenesOpen(true);
  };

  const setLocks = (picked: ReartStudioEntry[], lock: boolean) => {
    if (running || locking || picked.length === 0) return;
    startLocking(async () => {
      try {
        const result = await setReartLocksAction(
          deck.id,
          picked.map((entry) => entry.id),
          lock,
        );
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        const what = picked.length === 1 ? picked[0].name : `${picked.length} cards`;
        toast.success(lock ? `${what} locked: the tool leaves ${picked.length === 1 ? "it" : "them"} as ${picked.length === 1 ? "it is" : "they are"}.` : `${what} unlocked.`);
        // A card just locked leaves the sample: a sample never paints it.
        if (lock) setSample((prev) => new Set([...prev].filter((id) => !picked.some((entry) => entry.id === id))));
        router.refresh();
      } catch {
        toast.error("We couldn't reach PipGlyph — try again.");
      }
    });
  };

  const restore = (entry: ReartStudioEntry) => {
    if (running || busy || !entry.card) return;
    setBusy(entry.id);
    void restoreReartArtAction(deck.id, entry.card.id)
      .then((result) => {
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(`${entry.name} has its old art back.`);
        router.refresh();
      })
      .catch(() => toast.error("We couldn't reach PipGlyph — try again."))
      .finally(() => setBusy(null));
  };

  // "Keep painting if I close this page": the run is handed to the server,
  // which carries it on alongside this page (a step is claimed by exactly
  // one of them). A hand-over that can't be made leaves the run as it
  // always was — this page paints it — and says so.
  const handedOver = useRef(new Set<string>());
  /** Runs the maker pressed Stop on: a hand-over whose answer arrives after
   *  the press must not leave the server painting. */
  const stoppedRuns = useRef(new Set<string>());
  /** Stop, for the server's part of a run. A plain request the browser
   *  sends even if the tab is closed right after the press (never a server
   *  action: one waits behind this page's own refreshes, and could be
   *  lost); the page says so when the server doesn't acknowledge it. */
  /** Hand-overs that haven't answered yet. */
  const handingOver = useRef(new Set<string>());
  const stopServerPart = (jobId: string) => {
    stoppedRuns.current.add(jobId);
    setCarried(null);
    setStopFailed(null);
    setStopping(jobId);
    void requestReartBackgroundStop(jobId).then((ok) => {
      // A hand-over still on its way is taken back when it answers (below):
      // the Stop is not over — and the page goes on warning about leaving —
      // until then. (The server refuses that hand-over too: it finds the
      // Stop this request left for it.)
      if (ok && handingOver.current.has(jobId)) return;
      setStopping((now) => (now === jobId ? null : now));
      if (ok) router.refresh();
      else setStopFailed(jobId);
    });
  };
  /** `first`: the hand-over a run makes as it starts (not Continue's). */
  const handOver = (jobId: string, first = false) => {
    handedOver.current.add(jobId);
    handingOver.current.add(jobId);
    stoppedRuns.current.delete(jobId);
    setStopFailed(null);
    void handReartRunToServerAction(jobId, first)
      .then((result) => {
        handingOver.current.delete(jobId);
        if (stoppedRuns.current.has(jobId)) {
          // Stopped while the hand-over was on its way: taken back at once
          // if it landed after all; else the Stop is simply over.
          if (result.ok) stopServerPart(jobId);
          else setStopping((now) => (now === jobId ? null : now));
          return;
        }
        if (result.ok) setCarried(jobId);
        else toast.error(result.error);
      })
      .catch(() => {
        handingOver.current.delete(jobId);
        // No answer: it may have landed all the same — a stopped run is
        // stopped once more, to be sure.
        if (stoppedRuns.current.has(jobId)) stopServerPart(jobId);
        else toast.error(REART_BACKGROUND_UNAVAILABLE);
      });
  };

  const continuePaused = async (attach = false) => {
    if (!pausedRunId || running) return;
    const response = await fetch(`/api/ai/jobs/${pausedRunId}`).catch(() => null);
    const body = (await response?.json().catch(() => null)) as { ok?: boolean; job?: GenerationJobView } | null;
    if (!body?.ok || !body.job) {
      if (!attach) toast.error("That run can't be continued — start a new one.");
      return;
    }
    begin(body.job, [], true);
    if (attach) {
      // The server is carrying it: this page shows it going on (and helps).
      setCarried(body.job.id);
      return;
    }
    trackToolEvent(REART_TOOL_SLUG, "continue", { earlier_visit: true });
    // A run its maker had handed to the server is handed to it again.
    if (background?.jobId === body.job.id) handOver(body.job.id);
  };

  // Opened on a run the server is carrying right now: shown going on, at
  // once (never as a paused run to "continue"). Once per page.
  const attached = useRef(false);
  useEffect(() => {
    if (attached.current || !pausedRunId || background?.jobId !== pausedRunId || !reartBackgroundIsLive(background)) return;
    attached.current = true;
    void continuePaused(true);
    // Only the page's first read decides.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The progress panel's Stop and Continue / Try the failed ones again, said
  // to the tool's log as they are pressed; the runner does what it did.
  const waitingCount = total - doneCount - failedCount;
  const loggedRunner: typeof runner = {
    ...runner,
    stop: () => {
      trackToolEvent(REART_TOOL_SLUG, "stop", { painted: doneCount, failed: failedCount, waiting: waitingCount, carried: carriedNow });
      runner.stop();
      // Stop means stop: the server's part of the run ends too (a card
      // being painted is finished). Asked whenever there MAY be one — a
      // hand-over still on its way, a row this page hasn't read lately —
      // never only when the page believes it is being carried.
      if (job && (carried === job.id || handedOver.current.has(job.id) || background?.jobId === job.id)) stopServerPart(job.id);
    },
    retryFailed: () => {
      trackToolEvent(REART_TOOL_SLUG, paused ? "continue" : "retry", {
        earlier_visit: false,
        failed: failedCount,
        waiting: waitingCount,
      });
      runner.retryFailed();
      // Whatever the server carried before, it carries this pass only once
      // it has said so again (below): until then the page claims nothing.
      setCarried(null);
      // A paused run that was handed to the server is handed to it again:
      // the cards still waiting are its to ask for. Cards that FAILED are
      // tried again by this page alone (the server asks for waiting cards
      // only), so a retry of a finished run is not handed over.
      if (job && paused && handedOver.current.has(job.id)) handOver(job.id);
    },
  };

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href="/dashboard/tools/re-art-deck"
            className="inline-flex w-fit items-center gap-1 rounded-sm text-xs text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Another deck
          </Link>
          <h2 className="truncate font-display text-xl font-semibold text-foreground sm:text-2xl">{deck.title}</h2>
          <p className="text-sm tabular-nums text-muted">
            {/* One string: the JSX text after the plural lost its leading
                space ("7 cardsin the deck's style"). */}
            {`${inStyle} of ${paintable.length} card${paintable.length === 1 ? "" : "s"} in the deck's style`}
            {leftAsTheyAre > 0 ? ` · ${leftAsTheyAre} left as ${leftAsTheyAre === 1 ? "it is" : "they are"}` : ""}
          </p>
        </div>
        <Link
          href={`/deck/${deck.slug}`}
          className="inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm text-foreground hover:border-border-strong hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
        >
          Open the deck
        </Link>
      </div>

      {!aiAvailable ? (
        <p role="status" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
          AI art isn&apos;t available right now — you can set the style, and paint once it&apos;s back.
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <ReartStylePanel
            style={style}
            onChange={setStyle}
            dirty={dirty}
            saved={Boolean(savedStyle)}
            saving={saving}
            onSave={saveStyle}
            onReset={
              savedStyle
                ? () => {
                    setStyle(styleOf(savedStyle));
                    setSaveError(null);
                    setAttested(false);
                  }
                : undefined
            }
            preview={promptPreview}
            framing={framing}
            method={method}
            savedIpName={savedStyle?.ipName ?? ""}
            attested={attested}
            onAttested={setAttested}
            onPatch={setStyle}
            problem={problem}
            saveError={saveError}
            // Only another LOOK repaints the cards painted in the saved one.
            paintedInSaved={lookChanged ? paintedInSaved : 0}
          />

          {canPickModel ? (
          <section aria-labelledby="reart-model" className="flex flex-col gap-3 rounded-frame border border-border/60 bg-surface/50 p-4 sm:p-5">
            <h2 id="reart-model" className="font-display text-lg text-foreground">
              Model and method <span className="text-sm text-muted">(for testing)</span>
            </h2>
            <FieldGroup
              kind="control"
              label="Painted by"
              helper={`${picked.hint} One credit a picture, whichever model paints.`}
            >
              {(aria) => (
                <ChipGroup
                  ariaLabel="Painted by"
                  ariaDescribedBy={aria["aria-describedby"]}
                  keepCase
                  size="sm"
                  options={REART_MODELS.map((option) => ({ value: option.id, label: option.label, description: option.hint }))}
                  value={model}
                  onChange={setModel}
                />
              )}
            </FieldGroup>
            {picked.framing === "plain" && method === "paint" ? (
              <p className="text-xs text-subtle">
                This model is sent the same prompt in plainer words: no quoted card name and a different closing line.
                The other wording made it paint a card frame with the title in it.
              </p>
            ) : null}
            <FieldGroup kind="control" label="Each picture starts from" helper={`${REART_METHOD_HINTS[method]} One credit a picture either way.`}>
              {(aria) => (
                <ChipGroup
                  ariaLabel="Each picture starts from"
                  ariaDescribedBy={aria["aria-describedby"]}
                  keepCase
                  size="sm"
                  options={REART_METHODS.map((value) =>
                    value === "restyle" && hasReference
                      ? {
                          value,
                          label: REART_METHOD_LABELS[value],
                          // Off, and its reason is part of its name (a small
                          // chip draws no description).
                          badge: <span className="font-normal opacity-80">— not with a reference picture</span>,
                          disabled: true,
                        }
                      : { value, label: REART_METHOD_LABELS[value], description: REART_METHOD_HINTS[value] },
                  )}
                  value={method}
                  onChange={setMethod}
                />
              )}
            </FieldGroup>
            {hasReference && canPickModel ? (
              <p className="text-xs text-subtle">
                {REART_REFERENCE_WITH_RESTYLE}{" "}
                {model === REART_DEFAULT_MODEL
                  ? "With a reference picture, Automatic paints with Gemini 2.5 Flash Image, a model that can look at a picture. "
                  : ""}
                The prompt is sent with the picture, in plain words.
              </p>
            ) : null}
            {method === "restyle" ? (
              <p className="text-xs text-subtle">
                {model === REART_DEFAULT_MODEL
                  ? "Automatic repaints with Gemini 2.5 Flash Image, the model the app already restyles with. "
                  : ""}
                The prompt is sent with the picture, in plain words, and opens with an instruction to keep every
                figure and pose and to leave out any signature in it. A signature painted into the original can still
                come through on some models: look before you publish. Some models decline some real cards&apos; art; a
                card that is declined is not charged.
              </p>
            ) : null}
            <p className="text-xs text-subtle">
              Both choices are for the next run, the sample and single cards alike. They are not part of the
              deck&apos;s style: each card says how it was made, and by which model.
            </p>
          </section>
          ) : null}

          <section aria-labelledby="reart-sample" className="flex flex-col gap-3 rounded-frame border border-border/60 bg-surface/50 p-4 sm:p-5">
            <h2 id="reart-sample" className="font-display text-lg text-foreground">
              2. Try it on a few cards
            </h2>
            <p className="text-sm text-muted">
              Paint up to {REART_SAMPLE_MAX} cards first and judge the style before you pay for the whole deck. They are
              saved like any other: a real card becomes your own, your own card gets the new art.
            </p>
            {sampleIds.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm">
                {sampleIds.map((id) => {
                  const entry = paintable.find((e) => e.id === id)!;
                  return (
                    <li key={id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-foreground">{entry.name}</span>
                      <button
                        type="button"
                        data-sample-remove={id}
                        onClick={() => {
                          // The button removes itself: the focus goes to the
                          // next one, else the one before, else the paint button.
                          const at = sampleIds.indexOf(id);
                          const next = sampleIds[at + 1] ?? sampleIds[at - 1] ?? null;
                          setSample((prev) => new Set([...prev].filter((x) => x !== id)));
                          requestAnimationFrame(() => {
                            const target = next
                              ? document.querySelector<HTMLElement>(`[data-sample-remove="${next}"]`)
                              : document.getElementById("reart-paint-sample");
                            target?.focus();
                          });
                        }}
                        className="shrink-0 rounded-sm text-xs text-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-bright/60"
                      >
                        Remove<span className="sr-only"> {entry.name} from the sample</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            <p className="text-xs text-subtle">Tick “In the sample” on any card to change the picks.</p>
            {sampleMakesCards ? (
              // The sample is painted before step 3 is reached, and its real
              // cards are saved with the same choice: say which, and where.
              <p className="text-xs text-subtle">
                A real card in the sample becomes your own card, saved{" "}
                <span className="text-foreground">{VISIBILITY_LABELS[visibility].toLowerCase()}</span> — “Show the new
                cards” in step 3 decides it for the sample too, so set it first if you want another.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                id="reart-paint-sample"
                variant="secondary"
                onClick={() => {
                  if (sampleBlocked || lockedReason) return;
                  openConfirm({
                    title: `Paint ${sampleIds.length} sample card${sampleIds.length === 1 ? "" : "s"}`,
                    description: `The deck's style is saved as it is now.${
                      sampleReplacesReart ? " A picture Re-art painted on a sample card is replaced, and kept to go back to." : ""
                    } Nothing is charged until you press Paint.`,
                    input: { deckId: deck.id, style, entryIds: sampleIds, sample: true, scope: "all", visibility, model, method, ...confirmation },
                  });
                }}
                aria-disabled={sampleBlocked || lockedReason ? true : undefined}
                aria-describedby={sampleBlocked || lockedReason ? "reart-sample-blocked" : undefined}
                className={sampleBlocked || lockedReason ? "cursor-not-allowed opacity-60" : undefined}
              >
                <Sparkles className="h-4 w-4" aria-hidden />
                Paint the sample…
              </Button>
              {sampleBlocked || lockedReason ? (
                <p id="reart-sample-blocked" className="text-xs text-muted">
                  {lockedReason ?? sampleBlocked}
                </p>
              ) : null}
            </div>
          </section>

          <section aria-labelledby="reart-deck" className="flex flex-col gap-4 rounded-frame border border-border/60 bg-surface/50 p-4 sm:p-5">
            <h2 id="reart-deck" className="font-display text-lg text-foreground">
              3. Re-art the deck
            </h2>
            <FieldGroup kind="control" label="Cards" helper={REART_SCOPE_HINTS[scope]}>
              {(aria) => (
                <ChipGroup
                  ariaLabel="Cards"
                  ariaDescribedBy={aria["aria-describedby"]}
                  keepCase
                  size="sm"
                  options={REART_SCOPE_VALUES.map((value) => ({ value, label: REART_SCOPE_LABELS[value] }))}
                  value={scope}
                  onChange={setScope}
                />
              )}
            </FieldGroup>
            {scope !== "own" || sampleMakesCards ? (
              // Also while the sample holds a real card: it is saved with
              // this choice, whatever the full run's cards are set to.
              <FieldGroup
                kind="control"
                label="Show the new cards"
                helper="For the real cards that become yours. Cards with strong language are saved private whatever you pick."
              >
                {(aria) => (
                  <ChipGroup
                    ariaLabel="Show the new cards"
                    ariaDescribedBy={aria["aria-describedby"]}
                    keepCase
                    size="sm"
                    options={REART_VISIBILITY_VALUES.map((value) => ({ value, label: VISIBILITY_LABELS[value] }))}
                    value={visibility}
                    onChange={setVisibility}
                  />
                )}
              </FieldGroup>
            ) : null}
            <p className="text-sm tabular-nums text-foreground">
              {toPaint} card{toPaint === 1 ? "" : "s"} to paint
              {!lookChanged && inStyle > 0 ? ` · ${inStyle} in this style already` : ""}
              {!lookChanged && otherArtNow > 0 ? ` · ${otherArtNow} with other art now, left as ${otherArtNow === 1 ? "it is" : "they are"}` : ""}
              {slots !== null ? ` · ${slots} card slot${slots === 1 ? "" : "s"} left` : ""}
              {balance !== null ? ` · ${balance} credit${balance === 1 ? "" : "s"}` : ""}
            </p>
            <p className="text-xs text-muted">
              New art on your own cards shows in every deck that holds them. You can put a card&apos;s old art back from
              here, and go back to a picture Re-art painted earlier.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                onClick={() => {
                  if (deckBlocked || lockedReason) return;
                  openConfirm({
                    background: true,
                    title: `Re-art ${deck.title}`,
                    description: "The deck's style is saved as it is now. Nothing is charged until you press Paint.",
                    input: { deckId: deck.id, style, scope, visibility, model, method, ...confirmation },
                  });
                }}
                aria-disabled={deckBlocked || lockedReason ? true : undefined}
                aria-describedby={deckBlocked || lockedReason ? "reart-deck-blocked" : undefined}
                className={deckBlocked || lockedReason ? "cursor-not-allowed opacity-60" : undefined}
              >
                <Paintbrush className="h-4 w-4" aria-hidden />
                Re-art the deck…
              </Button>
              {deckBlocked || lockedReason ? (
                <p id="reart-deck-blocked" className="text-xs text-muted">
                  {lockedReason ?? deckBlocked}
                </p>
              ) : null}
            </div>
            {pausedRunId && !job ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
                <span className="mr-auto">A run of this deck stopped with cards still to paint.</span>
                <Button variant="outline" size="sm" onClick={() => void continuePaused()}>
                  <Play className="h-4 w-4" aria-hidden />
                  Continue it
                </Button>
              </div>
            ) : null}
          </section>

          {job ? (
            <section aria-labelledby="reart-progress" className="flex flex-col gap-3 rounded-frame border border-primary/40 bg-surface/60 p-4 sm:p-5">
              <h2 id="reart-progress" ref={progressRef} tabIndex={-1} className="flex items-center gap-2 font-display text-lg text-foreground focus:outline-none">
                {running ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                {settled ? "The run is done" : paused ? "The run is paused" : "Painting…"}
              </h2>
              {running && carriedNow ? (
                <p role="status" className="text-sm text-muted">
                  {REART_BACKGROUND_ON_COPY}
                </p>
              ) : null}
              {stopFailed === job.id ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-warning/40 bg-warning/10 p-3 text-sm text-warning">
                  <span className="mr-auto">{REART_BACKGROUND_STOP_FAILED}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      // The button goes with its alert: the focus is handed on.
                      progressRef.current?.focus();
                      stopServerPart(job.id);
                    }}
                  >
                    Stop it
                  </Button>
                </div>
              ) : null}
              <BulkProgress
                runner={loggedRunner}
                total={total}
                doneCount={doneCount}
                failedCount={failedCount}
                settled={settled}
                paused={paused}
                skipped={skipped}
                noun="painted"
                doing="Painting"
                unit="run"
                modelLabel={canPickModel ? reartModelLabel : undefined}
                modelVerb={`${reartMethodVerb(job.request?.method === "restyle" ? "restyle" : "paint")} by`}
                pausedNote="You can continue it later from this page; the cards painted so far are saved."
                finishedAction={
                  <Button variant="secondary" onClick={() => setJob(null)}>
                    Done
                  </Button>
                }
              />
            </section>
          ) : null}

          {runs.length > 0 ? (
            <ReartRunList
              runs={runs}
              undoHeld={running}
              onUndo={(run) => {
                setUndoRun(run.id);
                setUndoOpen(true);
              }}
            />
          ) : null}
        </div>

        <ReartCardGrid
          entries={entries}
          username={username}
          filter={filter}
          onFilter={setFilter}
          sample={new Set(sampleIds)}
          onToggleSample={(id) =>
            setSample((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else if (next.size < REART_SAMPLE_MAX) next.add(id);
              return next;
            })
          }
          busy={busy}
          locked={running}
          paintBlocked={running ? null : paintBlocked}
          onPaintOne={paintOne}
          onEditWords={(entry) => {
            if (running) return;
            setWordsEntry(entry);
            setWordsOpen(true);
          }}
          onEarlier={(entry) => {
            if (running) return;
            setEarlierId(entry.id);
            setEarlierOpen(true);
          }}
          onRestore={restore}
          selection={{
            selected,
            onSelected: setSelected,
            onPaint: paintSelected,
            onLock: setLocks,
            ...(canScene ? { onScenes: writeScenes } : {}),
            working: locking,
          }}
        />
      </div>

      {wordsEntry ? (
        <ReartCardWordsDialog
          open={wordsOpen}
          onOpenChange={setWordsOpen}
          framing={framing}
          bodyMax={bodyMax}
          method={method}
          deckId={deck.id}
          entry={wordsEntry}
          style={style}
          onSaved={(words) => {
            setWordsOpen(false);
            // The dialog reopens on what was saved until the page's re-read
            // lands.
            setWordsEntry({ ...wordsEntry, words });
            toast.success(words ? `${wordsEntry.name} has its own words.` : `${wordsEntry.name} is painted from its name and type again.`);
            router.refresh();
          }}
          scene={
            canScene
              ? {
                  // The scene is the card's words already (the server saved
                  // it): the dialog stays open on it, and the list re-reads.
                  onWritten: (words) => {
                    setWordsEntry({ ...wordsEntry, words });
                    toast.success(`${wordsEntry.name} has an AI-written scene. It is used the next time the card is painted.`);
                    router.refresh();
                  },
                  onOutOfCredits: () => upgrade.open("credits", "reart_deck"),
                  blocked: sceneBlocked,
                }
              : undefined
          }
        />
      ) : null}

      {scenesFor ? (
        <ReartScenesDialog
          open={scenesOpen}
          onOpenChange={setScenesOpen}
          deckId={deck.id}
          entries={scenesFor}
          balance={balance}
          // A card that got its scene has words of its own now: pressing
          // "Write scenes…" again leaves it alone (never paid for twice)
          // unless the maker asks to replace. The selection stays as it
          // was, so "Paint selected…" paints these cards from their scenes.
          withWords={sceneWritten}
          onWritten={(entryId) => setSceneWritten((prev) => new Set([...prev, entryId]))}
          onDone={(written, failedCount) => {
            if (written > 0) {
              toast.success(
                `${written} scene${written === 1 ? "" : "s"} written.${failedCount > 0 ? ` ${failedCount} card${failedCount === 1 ? "" : "s"} got none: the dialog says why.` : ""}`,
              );
              router.refresh();
            }
          }}
          onOutOfCredits={() => upgrade.open("credits", "reart_deck")}
        />
      ) : null}

      {earlierEntry ? (
        <ReartEarlierPicturesDialog
          open={earlierOpen}
          onOpenChange={setEarlierOpen}
          deckId={deck.id}
          entry={earlierEntry}
          onChosen={() => {
            setEarlierOpen(false);
            toast.success(`${earlierEntry.name} shows the picture you picked.`);
            router.refresh();
          }}
          onGone={() => router.refresh()}
        />
      ) : null}

      {undoRun ? (
        <ReartUndoDialog
          open={undoOpen}
          onOpenChange={setUndoOpen}
          runId={undoRun}
          onUndone={(undone, failedCount) => {
            if (undone > 0) {
              toast.success(
                `${undone} card${undone === 1 ? "" : "s"} put back.${failedCount > 0 ? ` ${failedCount} couldn't be: the dialog says why.` : ""}`,
              );
            }
            router.refresh();
          }}
        />
      ) : null}

      {confirm ? (
        <ReartConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          input={confirm.input}
          title={confirm.title}
          description={confirm.description}
          // The style the run paints in: the form's, or (one card) the saved one.
          licence={licenceOf(confirm.input.style ?? savedStyle)}
          background={confirm.background ? { checked: keepGoing, onChange: setKeepGoing } : undefined}
          onStarted={(next, left, version) => {
            begin(next, left);
            if (confirm.background && keepGoing) handOver(next.id, true);
            // The style the run paints in is the deck's now.
            const runStyle = confirm.input.style ? normalizeReartStyle(confirm.input.style) : null;
            if (runStyle) {
              setSavedStyle({ ...runStyle, version });
              setStyle(runStyle);
              setAttested(false);
            }
          }}
        />
      ) : null}
    </div>
  );
}
