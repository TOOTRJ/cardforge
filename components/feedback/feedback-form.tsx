"use client";

// Feedback intake form — category-first (the picker routes the submission
// and reveals the right context field), one subject + message, and a clear
// success state that sets expectations. Deep-linkable: ?category=frame /
// ?template=m15pw preselect, ?from=/some/page is captured as context.

import { useState } from "react";
import Link from "@/components/ui/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChipGroup, type ChipOption } from "@/components/ui/chip-group";
import { FieldGroup, inputClass, textareaClass } from "@/components/creator/field-group";
import { retiredFrameTemplate } from "@/lib/cards/card-display";
import { submitFeedbackAction } from "@/lib/feedback/actions";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_KEYS,
  feedbackSchema,
  type FeedbackCategory,
} from "@/lib/feedback/schemas";
import {
  FRAME_ERA_LABELS,
  FRAME_ERA_VALUES,
  FRAME_SET_ERA,
  FRAME_TEMPLATE_LABELS,
  FRAME_TEMPLATE_SET,
  FRAME_TEMPLATE_VALUES,
} from "@/types/card";

export function FeedbackForm({ signedIn }: { signedIn: boolean }) {
  const params = useSearchParams();
  const initialCategory = ((): FeedbackCategory => {
    const c = params.get("category");
    return (FEEDBACK_CATEGORY_KEYS as string[]).includes(c ?? "")
      ? (c as FeedbackCategory)
      : "bug";
  })();
  const initialTemplate = ((): string => {
    const t = params.get("template");
    // An old link naming a retired frame (TODO 4.54) opens on the frame
    // that replaced it.
    return (FRAME_TEMPLATE_VALUES as readonly string[]).includes(t ?? "")
      ? (t as string)
      : (retiredFrameTemplate(t) ?? "");
  })();

  const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [frameTemplate, setFrameTemplate] = useState(initialTemplate);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    subject?: string;
    message?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);

  const categoryOptions: ChipOption<FeedbackCategory>[] =
    FEEDBACK_CATEGORIES.map((c) => ({
      value: c.key,
      label: c.label,
      description: c.hint,
    }));

  const showFrameSelect = category === "frame";
  const activeHint = FEEDBACK_CATEGORIES.find((c) => c.key === category)?.hint;

  const onSubmit = async () => {
    // `?from=` is context, not user input: a value the schema rejects (an
    // absolute URL, a stray space) is dropped rather than allowed to block
    // the submit — it used to make the Send button do nothing at all.
    const from = params.get("from") ?? "";
    const payload = {
      category,
      subject,
      message,
      frame_template: showFrameSelect ? frameTemplate : "",
      page_url: feedbackSchema.shape.page_url.safeParse(from).success ? from : "",
    };

    // Same schema the server action runs — catches empty/too-long fields
    // with inline messages before a round trip. The server re-validates.
    const parsed = feedbackSchema.safeParse(payload);
    if (!parsed.success) {
      const errors: { subject?: string; message?: string } = {};
      let other: string | null = null;
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if ((key === "subject" || key === "message") && !errors[key]) {
          errors[key] = issue.message;
        } else if (key !== "subject" && key !== "message" && !other) {
          other = issue.message;
        }
      }
      setFieldErrors(errors);
      // Anything the form has no field for still gets said out loud.
      setFormError(other && !errors.subject && !errors.message ? other : null);
      return;
    }
    setFieldErrors({});
    setFormError(null);

    setSending(true);
    try {
      const result = await submitFeedbackAction(payload);
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      setSent(true);
    } finally {
      setSending(false);
    }
  };

  if (sent) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-primary/40 bg-primary/5 px-6 py-10 text-center">
        <CheckCircle2 className="h-8 w-8 text-primary-bright" aria-hidden />
        <p className="text-sm font-medium text-foreground">
          Thank you — we read every submission.
        </p>
        <p className="max-w-md text-sm leading-6 text-muted">
          Your feedback goes straight to the team. You can track its status in
          the list below.
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            setSent(false);
            setSubject("");
            setMessage("");
          }}
        >
          Send more feedback
        </Button>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-lg border border-border/60 bg-elevated/40 px-6 py-8">
        <p className="text-sm leading-6 text-muted">
          Sign in to send feedback — it lets us follow up and show you the
          status of what you&apos;ve reported.
        </p>
        <Link
          href="/login?redirectTo=%2Ffeedback"
          className="inline-flex items-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void onSubmit();
      }}
    >
      {/* ONE control with a role of its own (a radiogroup): `kind="control"`,
          the row named for the field and described by the hint — a named
          group round it said the field twice (TODO 3b.36, as 3b.24 in the
          creator). */}
      <FieldGroup kind="control" label="What kind of feedback is this?" helper={activeHint}>
        {(aria) => (
          <ChipGroup
            ariaLabel="What kind of feedback is this?"
            ariaDescribedBy={aria["aria-describedby"]}
            layout="grid-2"
            size="md"
            value={category}
            onChange={setCategory}
            options={categoryOptions}
          />
        )}
      </FieldGroup>

      {showFrameSelect ? (
        <FieldGroup
          label="Which frame?"
          helper="Optional — pick the frame the issue appears on."
        >
          <select
            value={frameTemplate}
            onChange={(e) => setFrameTemplate(e.target.value)}
            className={inputClass(false)}
          >
            <option value="">Not sure / several</option>
            {/* One group per era, as the frame picker lists them: labels
                are era-relative and repeat across eras ("Token" = the M15
                full-art design and Alpha's, TODO 4.48a; "Standard",
                "Land"), never inside one. */}
            {FRAME_ERA_VALUES.map((era) => (
              <optgroup key={era} label={FRAME_ERA_LABELS[era]}>
                {FRAME_TEMPLATE_VALUES.filter(
                  (t) => FRAME_SET_ERA[FRAME_TEMPLATE_SET[t]] === era,
                ).map((t) => (
                  <option key={t} value={t}>
                    {FRAME_TEMPLATE_LABELS[t]}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </FieldGroup>
      ) : null}

      <FieldGroup label="Subject" error={fieldErrors.subject}>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          aria-invalid={Boolean(fieldErrors.subject)}
          maxLength={120}
          required
          placeholder={
            category === "frame_request"
              ? "e.g. Retro artifact frame"
              : category === "feature"
                ? "e.g. Deck export to PDF"
                : "A short summary"
          }
          className={inputClass(false)}
        />
      </FieldGroup>

      <FieldGroup
        label="Details"
        error={fieldErrors.message}
        helper={
          category === "bug" || category === "frame"
            ? "What did you do, what did you expect, and what happened instead? A link to the card helps a lot."
            : "The more specific, the better."
        }
      >
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          aria-invalid={Boolean(fieldErrors.message)}
          maxLength={2000}
          required
          rows={6}
          placeholder="Tell us everything…"
          className={textareaClass(false)}
        />
      </FieldGroup>
      {formError ? (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      ) : null}

      <div>
        <Button type="submit" disabled={sending || !subject.trim() || !message.trim()}>
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <Send className="h-4 w-4" aria-hidden />
          )}
          {sending ? "Sending…" : "Send feedback"}
        </Button>
      </div>
    </form>
  );
}
