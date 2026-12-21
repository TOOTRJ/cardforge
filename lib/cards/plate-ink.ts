// ---------------------------------------------------------------------------
// Where each stat PLATE master puts ink (layout v33, TODO 3.29) — the keep-out
// the rules layout holds its lines to (lib/cards/rules-layout.ts
// statKeepOuts): a rules line whose ink would run under the P/T plate or the
// planeswalker's loyalty shield steps the text down a size instead.
//
// Measured by scripts/measure-plate-ink.mjs on every colour of every plate a
// profile draws (`plateAssetPathTemplate`): the bounding box of the pixels at
// least half opaque — the plate's body, not its faint drop shadow — united
// over the colours, as fractions of the plate image (rounded outward). Both
// renderers stretch the image over the plate's box (StatSlot.plateRect, else
// the stat's rect; objectFit "fill"), so the fractions place the ink wherever
// a profile or an override puts that box. Bucket plates were read from a
// sha256-verified local build (FRAMES_BUILD_DIR), git plates from
// public/frames; tests/unit/cards/plate-ink.test.ts re-measures whichever it
// can read. Re-run the script (and update this table) when a plate changes.
// No imports: the client preview and the server bake share it.
// ---------------------------------------------------------------------------

type InkBox = { left: number; top: number; right: number; bottom: number };

/** A plate's ink as fractions of its image, keyed by the profile's
 *  plateAssetPathTemplate. */
export const PLATE_INK: Readonly<Record<string, InkBox>> = {
  // Card Conjurer's M15 plate and its skins: ink from 1156.9 / 1864.8 px of an
  // HD card (the body's lit bevel), nothing of it in the soft shadow below.
  "/frames/m15/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  "/frames/m15artifact/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  // The Vehicle plate (TODO 4.5c): Card Conjurer's brown m15PTV (381 × 209),
  // one image under every colour key, drawn at M15's plate box — the body
  // with its bevels, none of the soft shadow.
  "/frames/m15vehicle/pt/{color}.png": { left: 0.0761, top: 0.0526, right: 0.9922, bottom: 0.8613 },
  // The Nyx dress (TODO 4.7) prints M15's own plates: m15's seven images.
  "/frames/m15nyx/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  // The Universes Beyond plates (TODO 4.25): Card Conjurer's smooth
  // `m15/ub/pt` set (282 × 154), drawn at M15's plate box — the same body
  // within a pixel of M15's at HD.
  "/frames/m15ub/pt/{color}.png": { left: 0.0744, top: 0.0454, right: 0.9965, bottom: 0.8637 },
  "/frames/m15ubartifact/pt/{color}.png": { left: 0.0744, top: 0.0454, right: 0.9965, bottom: 0.8637 },
  // …and the Universes Beyond Vehicle's ONE brown plate (TODO 4.25
  // follow-up: the pack's `pt/v.png`, toned), the same body as the set's.
  "/frames/m15ubvehicle/pt/{color}.png": { left: 0.0744, top: 0.0454, right: 0.9965, bottom: 0.8637 },
  // …and the Universes Beyond extended-art spell frame's set (TODO 4.25):
  // the same seven and the artifact plate under `a`.
  "/frames/extendedartub/pt/{color}.png": { left: 0.0744, top: 0.0454, right: 0.9965, bottom: 0.8637 },
  // The Zendikar Rising hedron showcase (TODO 4.11): its pack's plates and
  // the 'Nickname' pack's (282 × 154), drawn at M15's plate box.
  "/frames/fullart/pt/{color}.png": { left: 0.0744, top: 0.0454, right: 0.9965, bottom: 0.8637 },
  "/frames/m15snow/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  "/frames/m15devoid/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  // The transform backs' dark plates (TODO 5.1a; CC's transform pt<K>.png,
  // 285 × 156, drawn at M15's plate box by m15dfcback and m15dfcbackleft):
  // the body with its lit bevel, none of the soft shadow.
  "/frames/m15dfcback/pt/{color}.png": { left: 0.0736, top: 0.0512, right: 0.993, bottom: 0.8654 },
  // …and the saga creature back's (TODO 4.5d, part B): those plates toned
  // onto FIN's, their alpha the same — the same ink.
  "/frames/sagacreaturedfcback/pt/{color}.png": { left: 0.0736, top: 0.0512, right: 0.993, bottom: 0.8654 },
  "/frames/m15borderless/pt/{color}.png": { left: 0.051, top: 0.0071, right: 1, bottom: 0.9286 },
  "/frames/m15borderlessartifact/pt/{color}.png": { left: 0.051, top: 0.0071, right: 1, bottom: 0.9286 },
  // The borderless light box (TODO 4.37): CC's regular silver artifact
  // plate (m15PTA, m15artifact's `c`) under every key, at M15's plate box.
  "/frames/m15borderlesslight/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  // The Prototype frame (TODO 4.7): the same silver artifact plate
  // (m15artifact's `c`, byte for byte) under every band.
  "/frames/prototype/pt/{color}.png": { left: 0.0742, top: 0.0436, right: 0.9974, bottom: 0.8641 },
  // The flip creatures' plates (TODO 4.21a, layout v38): CC's two-plate image
  // cut into one per half (scripts/lib/cc-frames.mjs FLIP_PT_BOXES); the
  // bottom one is upside-down in the source and drawn unturned, so both
  // read the same box — the body with its bevels, none of the soft shadow.
  "/frames/flip/pt/{color}-top.png": { left: 0.0987, top: 0.0625, right: 0.9836, bottom: 0.85 },
  "/frames/flip/pt/{color}-bottom.png": { left: 0.0987, top: 0.0625, right: 0.9836, bottom: 0.85 },
  // The planeswalker's starting-loyalty shield (cut out of each master).
  "/frames/m15pw/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  // …and its tall twin's (TODO 4.7's tall walker): CC's same shield, through
  // the same mask.
  "/frames/m15pwtall/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  // …and the extended-art walker's (TODO 4.5b b2): CC's same shield, through
  // the same mask.
  "/frames/extendedartpw/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  // …and the borderless planeswalkers' (4.33): CC's same shield, through
  // the same mask.
  "/frames/m15borderlesspw/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  "/frames/m15borderlesspwtall/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  // The MH2 sketch walker (a 4.67 follow-up): the m15pw shield, inverted.
  "/frames/mh2sketchpw/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  // The transform planeswalker front (TODO 5.13b): m15pw's shield cut out of
  // its own masters (the rim notch's black beside it; its backs draw m15pw's).
  "/frames/m15pwdfcfront/loyalty/{color}.png": { left: 0.025, top: 0.0389, right: 0.975, bottom: 0.9611 },
  // The 2003 frame's plates (TODO 4.10b): Card Conjurer's 8th pt/<K>.png
  // (322 × 176), drawn at MODERN.pt.plateRect — the body with its outline,
  // none of the soft shadow under and beside it.
  "/frames/modern/pt/{color}.png": { left: 0.0621, top: 0.0681, right: 0.9535, bottom: 0.9035 },
  // The futureshifted frame's plates (TODO 4.15): Card Conjurer's 'Future
  // Shifted' futurePT<K>.png (129 × 81), drawn at FUTURE.pt.plateRect — the
  // plate fills its image but a soft row under it; `c` the lilac plate and
  // `a` the artifact plate since 4.15b; the land's is the pack's futurePTL
  // under `c` and `m`, its colour's spell plate under w u b r g (4.15b).
  "/frames/future/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 0.9877 },
  "/frames/futureland/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 0.9877 },
  // …and its 2024 redrawing's (TODO 4.15d): the same pack plates, toned
  // whole (`c` the artifact plate; the land's futurePTL under every key, as
  // drawn) — the alpha, and so the ink box, the pack's.
  "/frames/futurereprint/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 0.9877 },
  "/frames/futurelandreprint/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 0.9877 },
  // The Lord of the Rings scroll's plates (TODO 4.11): Card Conjurer's
  // scroll P/T (435 × 266), drawn at the pack's ptBounds — the rolled
  // parchment with its curls, none of the soft shadow round it.
  "/frames/lotrscroll/pt/{color}.png": { left: 0.1425, top: 0.1992, right: 0.9472, bottom: 0.9286 },
  // The Strixhaven Mystical Archive's plates (TODO 4.11 wave 2): Card
  // Conjurer's 'Mystical Archive (STA)' P/T (424 × 213), drawn at the pack's
  // ptBounds — the plate fills the image all but its 1–2 px soft rim.
  "/frames/mysticalarchive/pt/{color}.png": { left: 0.0023, top: 0.0093, right: 0.9977, bottom: 0.9907 },
  // The Lord of the Rings ring's plates (TODO 4.11): Card Conjurer's ring
  // P/T (268 × 134), drawn at the pack's ptBounds — the bevelled plate with
  // its rim, none of the soft shadow left of and under it.
  "/frames/lotr/pt/{color}.png": { left: 0.0522, top: 0.0074, right: 1, bottom: 0.9254 },
  // The MUL Tarkir showcase's plates (TODO 4.11): Card Conjurer's Tarkir P/T
  // (274 × 150; the white one 273 × 150, stretched to them), drawn at the
  // pack's ptBounds (274 × 150) — the bevelled plate and its
  // coloured ends fill the image to every edge.
  "/frames/tarkirdragon/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 1 },
  // The New Capenna Art Deco showcase's plate (TODO 4.11 wave 2): Card
  // Conjurer's 'Golden Age (SNC)' P/T (254 × 134) under every key, drawn at
  // the pack's bounds — the gold-rimmed plate fills its image but for its
  // rounded corners.
  "/frames/sncartdeco/pt/{color}.png": { left: 0.0039, top: 0.0074, right: 0.9961, bottom: 0.9926 },
  // The D&D Sourcebook showcase's plate (TODO 4.11 wave 2): Card Conjurer's
  // one 'Power/Toughness' (260 × 132) under every key, drawn at the pack's
  // ptBounds — the bevelled parchment plate fills the image to every edge.
  "/frames/dndsourcebook/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 1 },
  // The MKM dossier showcase's tag (TODO 4.11 wave 2): Card Conjurer's one
  // 'Power/Toughness Box' (392 × 195) under every key, drawn at the pack's
  // ptBounds — the paper tag with its string hole fills the image but for
  // 3 px of its shadow on the left and 1 at the top.
  "/frames/dossier/pt/{color}.png": { left: 0.0076, top: 0.0051, right: 1, bottom: 1 },
  // The Enchanting Tales showcase's plates (TODO 4.11 wave 2): Card
  // Conjurer's six 'Power/Toughness' (499 × 276; c the white one), drawn at
  // the pack's bounds — the plate and its curled tail fill the image to
  // every edge.
  "/frames/enchantingtales/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 1 },
  // The Stained Glass showcase's plates (TODO 4.11 wave 2): Card Conjurer's
  // 'Power/Toughness' (262 × 127) per key, drawn at the pack's ptBounds —
  // the bronze-rimmed plate fills the image to every edge.
  "/frames/stainedglass/pt/{color}.png": { left: 0, top: 0, right: 1, bottom: 1 },
  // The Doctor Who TARDIS showcase's P/T box (TODO 4.11 wave 2): Card
  // Conjurer's one 'Power/Toughness' (299 × 173) under every key, drawn at
  // the pack's ptBounds — the box and its side tabs, its drop shadow below
  // and left left out (α < 128).
  "/frames/tardis/pt/{color}.png": { left: 0.0501, top: 0.0173, right: 0.9867, bottom: 0.9133 },
  // The Ravnica City plates (TODO 4.61): Card Conjurer's gold plate (287 ×
  // 145) with each colour's gems laid in, drawn at the pack's ptBounds —
  // the scrollwork plate fills the image but for its anti-aliased rim.
  "/frames/ravnicacity/pt/{color}.png": { left: 0.0069, top: 0.0068, right: 0.9966, bottom: 0.9932 },
  // The OTJ Breaking News box (TODO 4.11 wave 2): Card Conjurer's
  // 'Power/Toughness Box' per key (406 × 200), drawn at the pack's ptBounds —
  // the torn paper box fills the image but for its shadow on the left and
  // the top.
  "/frames/breakingnews/pt/{color}.png": { left: 0.0837, top: 0.105, right: 1, bottom: 1 },
  // The Innistrad: Double Feature P/T box (TODO 5.9): Card Conjurer's DBL
  // 'Power/Toughness' per key (353 × 179), drawn at the pack's bounds — the
  // dark face in its coloured rim fills the image to its anti-aliased edge.
  "/frames/doublefeature/pt/{color}.png": { left: 0.0028, top: 0.0055, right: 0.9972, bottom: 0.9945 },
  // The Modern Horizons 2 sketch P/T boxes (TODO 4.67): Card Conjurer's
  // 'Power/Toughness' per key (306 × 151), drawn at the pack's bounds. The
  // pack draws each as a patch of the card's corner round the plate; the
  // importer clears that paper outside each plate's OWN traced rim
  // (MH2_PLATE_RIMS, owner 2026-12-02 — before it the keep-out was the whole
  // patch and a long text fell to the 42 px floor), so the ink is the rims':
  // from 1158 / 1854 HD px, united over the keys (the black plate's outline
  // on the left, where a stroke runs into it; the gold plate's double rule
  // on top, kept from its upper stroke's row 7 (MH2_GOLD_DOUBLE_RULE) —
  // its top-right run over the masters' black is cut, MH2_GOLD_TOP_RIGHT_RUN);
  // the artifact dress's one silver plate from 1163 / 1860.
  "/frames/mh2sketch/pt/{color}.png": { left: 0.1176, top: 0.0463, right: 0.987, bottom: 0.9537 },
  "/frames/mh2sketchartifact/pt/{color}.png": { left: 0.1339, top: 0.086, right: 0.987, bottom: 0.9537 },
  // Git plates: the Tarkir showcases' plates / ribbon.
  "/frames/avatar/pt/{color}.png": { left: 0.0037, top: 0.007, right: 0.9963, bottom: 0.993 },
  "/frames/bloomburrow/pt/{color}.png": { left: 0.0022, top: 0.0076, right: 0.9978, bottom: 0.9924 },
  // The anime showcase's P/T outline (TODO 4.11, layout v70): MSE's pt.png
  // in the strokes' tone, one for every key.
  "/frames/bloomanime/pt/{color}.png": { left: 0.0078, top: 0, right: 0.9882, bottom: 0.9868 },
  "/frames/tarkirdraconic/pt/{color}.png": { left: 0.0054, top: 0.0106, right: 0.9973, bottom: 0.9841 },
  "/frames/tarkirghostfire/pt/{color}.png": { left: 0.0051, top: 0.0048, right: 0.9949, bottom: 0.9952 },
  // The ghostfire walker's shield (TODO 4.5b b3): MSE's loyalty.png put on
  // print's face (scripts/build-ghostfire-walker-frames.mjs), its teal rim
  // inside m15pw's plate box.
  "/frames/tarkirghostfirepw/loyalty/{color}.png": { left: 0.0458, top: 0.0649, right: 0.9625, bottom: 0.9416 },
};

type Rect = { topPct: number; leftPct: number; widthPct: number; heightPct: number };

/** A plate's ink in card percents, drawn over `box` (the plate's box), or
 *  null for a plate the table doesn't know. */
export function plateInkRect(assetPathTemplate: string, box: Rect): Rect | null {
  const ink = PLATE_INK[assetPathTemplate];
  if (!ink) return null;
  return {
    leftPct: box.leftPct + ink.left * box.widthPct,
    topPct: box.topPct + ink.top * box.heightPct,
    widthPct: (ink.right - ink.left) * box.widthPct,
    heightPct: (ink.bottom - ink.top) * box.heightPct,
  };
}
