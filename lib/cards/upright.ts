// ---------------------------------------------------------------------------
// Upright: a landscape card (Battle, Split, Room — FrameProfile.orientation
// "landscape") stood up as it is printed, a quarter turn ANTICLOCKWISE (its
// title up the left edge, a split's first half at the bottom). Owner
// 2026-11-30. Every download of one is turned (lib/render/portrait-download.ts)
// and so is every picture a play export hands to another program — TTS,
// Cockatrice, Draftmancer — through /render-cdn's `turn=upright` copy
// (lib/cards/render-cdn.ts uprightRenderCdnUrl, app/render-cdn/[...path]).
//
// LIGHT on purpose — no imports: the /render-cdn route answers every gallery
// tile's miss and must not load the frame profiles (lib/cards/template-layout)
// to know which templates are landscape. The set below IS the profiles'
// answer, held to it by tests/unit/cards/upright.test.ts (every template and
// every retired name); a new landscape frame is added here in the same
// change, or that test fails.
// ---------------------------------------------------------------------------

/** sharp's rotate() turns CLOCKWISE: 270° is the quarter turn anticlockwise
 *  that stands a landscape card up as it is printed. */
export const UPRIGHT_TURN_DEGREES = 270;

/** The frame templates whose card is 7:5 — FrameProfile.orientation
 *  "landscape" (profile overrides never change it). */
export const LANDSCAPE_TEMPLATES: ReadonlySet<string> = new Set(["battle", "split", "fuse", "room", "m15borderlessroom"]);

/** True when a stored `frame_style.template` names a landscape frame. A
 *  retired name never maps onto one (the test holds that too). */
export function isLandscapeTemplateName(template: unknown): boolean {
  return typeof template === "string" && LANDSCAPE_TEMPLATES.has(template);
}

/** The `/render-cdn` query parameter, and its one value, that asks for a
 *  stored FRONT bake turned upright. */
export const UPRIGHT_TURN_PARAM = "turn";
export const UPRIGHT_TURN_VALUE = "upright";

/** A stored object larger than this isn't one of our bakes (an HD PNG is
 *  ~3 MB): the upright copy is never read, let alone turned, past it. Here,
 *  not beside the turn, so /render-cdn can check it without loading sharp. */
export const UPRIGHT_MAX_SOURCE_BYTES = 25 * 1024 * 1024;
