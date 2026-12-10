// Two two-colour 2015-frame planeswalker printings (Scryfall, 2026-12-09),
// read by the walker pairs' tests (walker-pair-masters.test.ts,
// tests/unit/scryfall/anatomy-gaps-declared.test.ts). Kept OUT of the JSON
// fixture folders on purpose: those are every "nothing else moves" test's
// population (tests/unit/scryfall/fixture-printings.ts), recorded on main.
export const WALKER_PAIR_PRINTINGS = {
  "war-211": {
    "id": "678ce3bf-152d-45ca-87ae-ad46c921328b",
    "oracle_id": "b7da26c9-78a6-41c5-a5ef-6555e8274d7a",
    "name": "Ral, Storm Conduit",
    "released_at": "2019-05-03",
    "layout": "normal",
    "set": "war",
    "set_name": "War of the Spark",
    "set_type": "expansion",
    "collector_number": "211",
    "frame": "2015",
    "border_color": "black",
    "full_art": false,
    "textless": false,
    "keywords": [
      "Scry"
    ],
    "type_line": "Legendary Planeswalker — Ral",
    "mana_cost": "{2}{U}{R}",
    "colors": [
      "R",
      "U"
    ],
    "color_identity": [
      "R",
      "U"
    ],
    "rarity": "rare"
  },
  "war-231": {
    "id": "a9b575d3-f3f9-4ff4-8e5c-da7c2ec69882",
    "oracle_id": "29d58aa4-9a7e-4052-9b0d-fc282f1be40e",
    "name": "Kaya, Bane of the Dead",
    "released_at": "2019-05-03",
    "layout": "normal",
    "set": "war",
    "set_name": "War of the Spark",
    "set_type": "expansion",
    "collector_number": "231",
    "frame": "2015",
    "border_color": "black",
    "full_art": false,
    "textless": false,
    "keywords": [],
    "type_line": "Legendary Planeswalker — Kaya",
    "mana_cost": "{3}{W/B}{W/B}{W/B}",
    "colors": [
      "B",
      "W"
    ],
    "color_identity": [
      "B",
      "W"
    ],
    "rarity": "uncommon"
  },
} as const;
