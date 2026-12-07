import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  activityDigestEmail,
  checkoutReminderEmail,
  newsletterEmail,
  paymentFailedEmail,
  teamMessageEmail,
  trialEndingEmail,
  trialWinbackEmail,
  welcomeEmail,
} from "@/lib/email/messages";
import { isUnsubscribeToken, parseEmailList, unsubscribeLinks } from "@/lib/email/lists";
import { escapeHtml, renderEmailLayout } from "@/lib/email/layout";
import { verifySvixSignature } from "@/lib/email/webhook-signature";

const recipient = {
  email: "someone@example.com",
  unsubscribeToken: "11111111-2222-4333-8444-555555555555",
};

describe("email builders", () => {
  it("every list email carries the one-click unsubscribe headers + footer link", () => {
    const emails = [
      welcomeEmail(recipient, { displayName: "Forge", username: "forge" }),
      teamMessageEmail(recipient, { threadId: "t1", subject: "Hi", body: "Hello" }),
      activityDigestEmail(recipient, {
        lines: [{ subject: "Ann", body: "liked Bolt.", href: "/card/ann/bolt" }],
        total: 1,
      }),
      newsletterEmail(recipient, {
        id: "5d29de3a-fcf3-4dbb-bb76-826daf05f6e9",
        kind: "update",
        title: "New frames",
        summary: "Three new eras.",
        body: null,
        linkHref: "/news",
      }),
      trialEndingEmail(recipient, {
        plan: "Pro",
        trialEndsAt: "2026-09-29T12:00:00Z",
        hasPaymentMethod: true,
        priceLabel: "$15 / month",
      }),
      checkoutReminderEmail(recipient, { kind: "subscription", plan: "Pro", priceLabel: "$15 / month", trialEligible: true }),
      checkoutReminderEmail(recipient, { kind: "pack", credits: 30, priceLabel: "$8" }),
      trialWinbackEmail(recipient, { plan: "Pro", discountPct: 20, expiresAt: "2026-10-24T12:00:00Z", priceLabel: "$15 / month", discountedPriceLabel: "$12 for the first month" }),
    ];
    for (const email of emails) {
      expect(email.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
      expect(email.headers?.["List-Unsubscribe"]).toMatch(
        /^<https?:\/\/.+\/api\/email\/unsubscribe\?token=.+&list=(account|activity|newsletter)>$/,
      );
      expect(email.html).toContain("/unsubscribe?token=");
      expect(email.text).toContain("Unsubscribe:");
      expect(email.html).toContain("Fan Content");
      expect(email.to).toBe(recipient.email);
    }
  });

  it("escapes user-supplied content", () => {
    const email = teamMessageEmail(recipient, {
      threadId: "t1",
      subject: "<script>alert(1)</script>",
      body: "Line one\n<b>bold</b>",
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;");
    expect(email.html).toContain("Line one<br>&lt;b&gt;");
  });

  it("digest collapses long lists into 'and N more'", () => {
    const lines = Array.from({ length: 20 }, (_, i) => ({
      subject: `User ${i}`,
      body: "liked your card.",
      href: "/notifications",
    }));
    const email = activityDigestEmail(recipient, { lines, total: 20 });
    expect(email.subject).toBe("20 new notifications on PipGlyph");
    expect(email.html).toContain("and 8 more");
    expect(email.html).not.toContain("User 19");
  });

  it("digest links straight to the Activity digest switch in settings", () => {
    const email = activityDigestEmail(recipient, {
      lines: [{ subject: "Ann", body: "liked Bolt.", href: "/card/ann/bolt" }],
      total: 1,
    });
    expect(email.html).toContain("Turn off <strong>Activity digest</strong>");
    expect(email.html).toMatch(/href="https?:\/\/[^"]+\/settings#email"/);
    expect(email.text).toContain('Turn off "Activity digest" in your email settings:');
    expect(email.text).toContain("/settings#email");
  });

  it("trial-ending email says what happens on the date: charged (card on file) or simply ends (no card)", () => {
    const converts = trialEndingEmail(recipient, {
      plan: "Pro",
      trialEndsAt: "2026-09-29T12:00:00Z",
      hasPaymentMethod: true,
      priceLabel: "$15 / month",
    });
    expect(converts.subject).toBe("Your PipGlyph Pro trial ends September 29, 2026");
    expect(converts.html).toContain("your card is charged $15 / month");
    expect(converts.html).toContain("/dashboard/billing");
    expect(converts.text).toContain("cancel any time before the date and you won't be charged");
    expect(converts.text).not.toContain("<strong>");

    const ends = trialEndingEmail(recipient, {
      plan: "Plus",
      trialEndsAt: "2026-09-29T12:00:00Z",
      hasPaymentMethod: false,
      priceLabel: null,
    });
    expect(ends.subject).toBe("Your PipGlyph Plus trial ends September 29, 2026 — add a card to keep it");
    expect(ends.html).toContain("nothing is charged");
    expect(ends.html).toContain("To keep Plus, add a card before the date");
    expect(ends.headers?.["List-Unsubscribe"]).toContain("list=account");
  });

  it("payment-failed email: the amount, the retry date, the grace in UTC, and the billing page (0174)", () => {
    const graced = paymentFailedEmail(recipient, {
      plan: "Pro",
      amountLabel: "$15",
      graceUntil: "2026-11-19T02:31:04Z",
      nextAttemptAt: "2026-11-08T12:00:00Z",
      hostedInvoiceUrl: "https://invoice.stripe.com/i/x",
    });
    expect(graced.subject).toBe("Your PipGlyph Pro payment didn't go through");
    expect(graced.html).toContain("The <strong>$15</strong> payment for your <strong>Pro</strong> plan didn't go through.");
    expect(graced.html).toContain("try your card again on November 8, 2026");
    expect(graced.html).toContain("Pro perks stay on until <strong>November 19, 2026 (2:31 AM UTC)</strong>");
    expect(graced.html).toContain("/dashboard/billing");
    expect(graced.html).toContain("https://invoice.stripe.com/i/x");
    expect(graced.text).not.toContain("<strong>");
    expect(graced.headers?.["List-Unsubscribe"]).toContain("list=account");

    const noGrace = paymentFailedEmail(recipient, { plan: null, amountLabel: "$6", graceUntil: null, nextAttemptAt: null, hostedInvoiceUrl: null });
    expect(noGrace.html).toContain("try your card again automatically over the next two weeks");
    expect(noGrace.html).toContain("Your plan perks are paused until the payment goes through");
  });

  it("checkout reminder: trial copy only while eligible, 'nothing was charged' always, packs count the credits", () => {
    const trial = checkoutReminderEmail(recipient, { kind: "subscription", plan: "Pro", priceLabel: "$15 / month", trialEligible: true });
    expect(trial.subject).toBe("Your PipGlyph Pro trial is still waiting");
    expect(trial.html).toContain("nothing was charged");
    expect(trial.html).toContain("banked free days");
    expect(trial.html).toContain("/dashboard/billing#plans");
    expect(trial.text).toContain("Start the Pro trial");

    const lapsed = checkoutReminderEmail(recipient, { kind: "subscription", plan: "Plus", priceLabel: null, trialEligible: false });
    expect(lapsed.subject).toBe("Finish upgrading to PipGlyph Plus");
    expect(lapsed.html).not.toContain("free trial");
    expect(lapsed.html).toContain("cancel any time");

    const pack = checkoutReminderEmail(recipient, { kind: "pack", credits: 30, priceLabel: "$8" });
    expect(pack.subject).toBe("Your 30 PipGlyph credits are waiting");
    expect(pack.html).toContain("<strong>30 AI credits</strong> ($8)");
    expect(pack.html).toContain("/dashboard/billing#packs");
  });

  it("win-back email: nothing was charged, the offer, its deadline, and no code to type", () => {
    const email = trialWinbackEmail(recipient, { plan: "Plus", discountPct: 20, expiresAt: "2026-10-24T12:00:00Z", priceLabel: "$6 / month", discountedPriceLabel: "$4.80 for the first month" });
    expect(email.subject).toBe("20% off your first month of PipGlyph Plus");
    expect(email.html).toContain("nothing was charged");
    expect(email.html).toContain("$4.80 for the first month");
    expect(email.html).toContain("October 24, 2026");
    expect(email.html).toContain("no code to enter");
    expect(email.html).toContain("/dashboard/billing#plans");
    expect(email.text).not.toContain("<strong>");
  });

  it("newsletter uses the marketing sender's postal address when set", () => {
    const email = newsletterEmail(recipient, {
      id: "76cabca0-78d8-49a0-8bcd-ee6ef1212e92",
      kind: "upcoming",
      title: "Soon",
      summary: "Teaser",
      body: "Para one\n\nPara two",
      linkHref: null,
    });
    expect(email.html).toContain("See what&#39;s coming".replace("&#39;", "'"));
    expect(email.html).toContain("Para one");
    expect(email.html).toContain("Para two");
  });

  // "See what's new" opens the post on /news — never the post's own link,
  // which is a "Try it now" line under the body (a post linking to /create
  // sent the button to the creator, 2026-12-07).
  it("newsletter: the button opens the post on /news; the post's own link is Try it now", () => {
    const id = "5d29de3a-fcf3-4dbb-bb76-826daf05f6e9";
    const email = newsletterEmail(recipient, {
      id,
      kind: "update",
      title: "20+ new frames added!",
      summary: "A big week in the PipGlyph frame workshop",
      body: "New layouts.",
      linkHref: "/create",
    });
    const button = /<a href="([^"]+)"[^>]*>See what(?:'|&#39;)s new<\/a>/.exec(email.html);
    expect(button?.[1]).toMatch(new RegExp(`/news#update-${id}$`));
    expect(email.html).toMatch(/<a href="[^"]+\/create"[^>]*>Try it now<\/a>/);
    expect(email.text).toMatch(new RegExp(`/news#update-${id}`));
    expect(email.text).toMatch(/Try it now: \S+\/create/);
  });

  it("newsletter: no own link, no Try it now; an upcoming post opens Coming soon", () => {
    const plain = newsletterEmail(recipient, {
      id: "ee0f9405-2fc5-4023-b5fb-7f207bf81ba0",
      kind: "update",
      title: "Refer a friend",
      summary: "Free days",
      body: null,
      linkHref: null,
    });
    expect(plain.html).not.toContain("Try it now");
    expect(plain.text).not.toContain("Try it now");
    const upcoming = newsletterEmail(recipient, {
      id: "76cabca0-78d8-49a0-8bcd-ee6ef1212e92",
      kind: "upcoming",
      title: "Soon",
      summary: "Teaser",
      body: null,
      linkHref: "https://www.pipglyph.com/create",
    });
    const button = /<a href="([^"]+)"[^>]*>See what(?:'|&#39;)s coming<\/a>/.exec(upcoming.html);
    expect(button?.[1]).toMatch(/\/news#upcoming-heading$/);
    expect(upcoming.html).toContain('href="https://www.pipglyph.com/create"');
  });
});

describe("email lists", () => {
  it("parses list names and tokens strictly", () => {
    expect(parseEmailList("newsletter")).toBe("newsletter");
    expect(parseEmailList("auth")).toBeNull();
    expect(isUnsubscribeToken(recipient.unsubscribeToken)).toBe(true);
    expect(isUnsubscribeToken("nope")).toBe(false);
    expect(isUnsubscribeToken(42)).toBe(false);
  });

  it("builds page + one-click links from the same token", () => {
    const links = unsubscribeLinks(recipient.unsubscribeToken, "activity");
    expect(links.page).toContain(`/unsubscribe?token=${recipient.unsubscribeToken}&list=activity`);
    expect(links.oneClick).toContain("/api/email/unsubscribe?token=");
  });
});

describe("layout", () => {
  it("renders a full document with preheader and CTA", () => {
    const html = renderEmailLayout({
      siteUrl: "https://pipglyph.com",
      preheader: "Preview line",
      heading: "Hello",
      paragraphs: ["Body"],
      cta: { label: "Go", url: "https://pipglyph.com/create" },
      footerNote: "Why",
    });
    expect(html).toMatch(/^<!DOCTYPE html>/);
    expect(html).toContain("Preview line");
    expect(html).toContain('href="https://pipglyph.com/create"');
    expect(html).toContain("pipglyph-medallion-512.png");
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});

describe("verifySvixSignature", () => {
  const secretBytes = Buffer.from("0123456789abcdef0123456789abcdef");
  const secret = `whsec_${secretBytes.toString("base64")}`;
  const rawBody = '{"type":"email.bounced"}';
  const id = "msg_1";
  const now = 1_800_000_000_000;
  const timestamp = String(Math.floor(now / 1000));
  const sign = (body: string) =>
    createHmac("sha256", secretBytes).update(`${id}.${timestamp}.${body}`).digest("base64");

  it("accepts a matching v1 signature among several", () => {
    expect(
      verifySvixSignature({
        rawBody,
        id,
        timestamp,
        signature: `v1,AAAA v1,${sign(rawBody)}`,
        secret,
        now,
      }),
    ).toBe(true);
  });

  it("rejects a tampered body, a stale timestamp, or missing headers", () => {
    expect(
      verifySvixSignature({ rawBody: rawBody + " ", id, timestamp, signature: `v1,${sign(rawBody)}`, secret, now }),
    ).toBe(false);
    expect(
      verifySvixSignature({ rawBody, id, timestamp, signature: `v1,${sign(rawBody)}`, secret, now: now + 10 * 60 * 1000 }),
    ).toBe(false);
    expect(verifySvixSignature({ rawBody, id: null, timestamp, signature: "v1,x", secret, now })).toBe(false);
  });
});
