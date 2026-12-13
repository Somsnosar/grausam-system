# New and changed files

Everything added or changed on top of vanilla dnd5e 5.3.3. Keep this file current.

## Insight and obscurity

New files:

- `module/insight.mjs`: insight rules (obscurity DC, disadvantage, passive insight, which sources reveal a target).
- `module/obscurity.mjs`: reveal sources, the masked alternate image, and the token and tile config fields.
- `tests/insight-test.mjs`, `tests/obscurity-test.mjs`: run with `node tests/<name>`.

Changed files:

- `module/config.mjs`: adds the `ins` ability (starts at 0).
- `module/data/actor/templates/common.mjs`: insight modifier equals its value.
- `dnd5e.mjs`: imports and calls `registerObscurityHooks()`.
- `lang/en.json`: insight and obscurity strings.

## Using it

- Insight appears as a seventh ability on sheets and in skill ability dropdowns.
- Token and tile config: tick **Obscured**, then set the DC (blank = 10 + half level or CR) and the revealed image.
- An effect that reveals an area sets these keys on the carrier's actor flags:
  - `flags.dnd5e.reveal.radius` (feet, required)
  - `flags.dnd5e.reveal.insight` (optional; defaults to the carrier's insight)
  - `flags.dnd5e.reveal.walls` (true to be blocked by walls)
  - `flags.dnd5e.reveal.public` (true to reveal for everyone, not just the carrier's owners)
