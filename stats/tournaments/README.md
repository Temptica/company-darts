# Tournaments

One JSON file per tournament in this folder; the site gets a **🏆 Tournament** tab as soon as there is one.
Files starting with `_` (like `_example.json`) are skipped. Copy it, e.g. to `open-2027.json`, and fill it in.

| Field | Meaning |
|---|---|
| `name` | Shown on the site |
| `game` | `x01`, `cricket` or `bermuda`: only matches of this game count |
| `variant` | Optional, X01 only: start score, e.g. `"501"` |
| `from`, `to` | Dates (inclusive). Only matches played in this period count |
| `groups` | Group name → player names. Use the names from `players.json` (name or alias) or the name shown on the site |
| `advance` | How many per group go through to the knockout (default 2) |
| `knockout` | Optional: your own first knockout round, e.g. `[["A1","B2"],["B1","A2"]]`. Default: group winners against runners-up of another group, players from the same group in opposite halves |
| `results` | Optional: results played elsewhere or walkovers: `{ "players": ["Player One", "Player Four"], "winner": "Player Four", "legs": [1, 3], "date": "2027-06-05", "stage": "group" }` (`stage` is `group` or `knockout`) |
| `exclude` | Optional: match ids that shouldn't count (see the match id in the laptop's `data/matches/`) |

**How board matches are assigned.** A match counts when it's the tournament's game, inside the dates, and between exactly
two tournament players:
- the **first** match between two players of the same group is their **group match**;
- after the last group match, a match between the two players of an open **knockout tie** decides that tie;
- anything else (a rematch, a friendly between other players) doesn't count. The Tournament tab shows how many didn't.

The group table is ordered by wins, then leg difference, legs won, and head-to-head.

**Changes go live by themselves:** edit or add the file on GitHub, the laptop picks it up within 10 minutes
(auto-update) and republishes the site.
