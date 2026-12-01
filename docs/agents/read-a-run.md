# Read a Run record

Use `bun run runs` in `lab/` to answer a question about a **Run**: "is Run 92 blocked, and where?", "did it get badge 3?", "what happened between two Milestones?". Do not write a script that parses the file. A record has up to 1.3 GB, and the command reads each one only once.

## The command

```
bun run runs list
bun run runs show <id> [--decisions <n>]
bun run runs events <id> [--type <types>] [--from <Milestone | frame>] [--to <Milestone | frame>] [--last <n>]
bun run runs grep <id> <regex> [--field <fields>]
```

- `<id>` is the **Run id** (`92` or `00092`) or the file name.
- `list` gives one line for each **Run record**. Each line has these facts:
  - the AI model and the **Coach**;
  - the version of the Bot;
  - the last **Milestone**, the game time and the whiteouts;
  - the date and the size of the file, and whether it has a **Checkpoint**;
  - the end reason of each part.
- `show` answers "is it blocked, and where". It gives these facts:
  - each part and its end;
  - the map at the end and the last **Milestone**;
  - the **Stuck counter** and the situation of the last **Model call**;
  - the frame and the game time of each **Milestone**;
  - each whiteout, with its map and its foe;
  - the stuck stretches (a **Stuck counter** of 20 or more) and the maps that the player entered in each one;
  - the maps that the player entered since the last **Milestone**;
  - the last **Model calls** (10 by default), with the situation, the action, the reason, the note and the `say`.
- `events` gives one line for each event: the frame, the game time, the type and the facts. `--type model,action,milestone,map,battle,faint,whiteout` keeps these types. `--from badge-2 --to badge-3` keeps the events of one Day of `lab/video`. The bounds are included.
- `grep` finds a case-insensitive regex in the **Model calls** and the **Summary calls**. The default fields are `reason`, `note` and `say`. The other fields are `situation`, `action`, `mission`, `objective`, `advice`, `character`, `voice`, `error` and `summary`.
- The game time counts from frame 0 of the record, at 59.7275 frames each second: `h:mm:ss`.
- `--dir <folder>` reads another runs folder. In a worktree, the command reads the `lab/runs` of the main checkout.

The first read of a record parses the whole file (about 1 s for each GB). The command then writes the record with no prompt to `lab/.cache/runs/<name>.events.json`, and the facts of `list` to `<name>.summary.json`. The next commands read these files: `show` on a record of 900 MB takes less than 0.1 s. The cache knows the size and the date of the record, so a new part of the record makes a new read.

## What a record on disk holds

- The path is `lab/runs/<id>-<bot>-<version>-<date>.json`, for example `lab/runs/00092-model-52-2026-11-30T09-56-51.256Z.json`. The version and the date are those of the first part.
- The **Checkpoint** of a record is `<name>.json.checkpoint`, next to it.
- The **Harness** writes the record when a part ends. An **Extended Run** writes a new record in place of the file, with the same name. So the file holds the parts that ended. The part that plays now is only in the **Viewer**: the command cannot see it.

## The shape of a record

The command reads the record for you. Read this part only to change the command, or for a fact that it does not give.

| Field | What it holds |
| --- | --- |
| `format` | 3 for a current record (see `RECORD_FORMAT`) |
| `header.bot` | `name`, `version`, and for a model bot `model`: `id`, `provider`, `coach.id`, `whiteoutLimit`, the limits |
| `header.parts[]` | each earlier part of an **Extended Run**: `frame` (its end), `events` (the number of events at its end), `bot`, `result` |
| `header.parent`, `header.runStart` | for a **Continued Run**: the file of the parent, and the first frame of this **Run** |
| `buttons` | `[keys, frames]` holds: their sum is the last frame of the record |
| `events[]` | all the events, in the order of their frames |
| `track`, `state` | the place of the player, and the **State track** |
| `result` | the last part: `endReason`, `frames`, `milestones` (all the **Milestones** of the **Run**), `rawInputs` |

The types of the events (`RunEvent` in `lab/src/harness/record.ts`):

- `model`: a **Model call**. It has `situation`, `stuck` (the **Stuck counter**), `decision` (`reason`, `action`, `mission`, `objective`, `note`, `say`) or `error`, `answer`, `usage` and `prompt`. The prompts hold 97 % of the bytes of a record.
- `summary`: a **Summary call** of the **Memory tree**.
- `action`: `action` (the **Macro-action** or the **Raw input**) and `result` (`status`, `frames`, `text`).
- The **Game events**: `map`, `battle` (`state` `start` or `end`, `trainer`, `foe`) and `milestone`.
- The state events (`StateEvent` in `lab/src/harness/game-events.ts`): `faint` (`species`, `side`), `whiteout`, `heal`, `level`, `catch`, `item`, `purchase`, `money`, `trainer`, `obstacle`, `flash`, `surf`, `strength` and `fly`.

Common errors:

- There is no `header.model`: it is `header.bot.model`.
- A `model` event has no `reply`: it has `answer` and `decision`.
- A decision has no `notes`: it has `note`, since the **Memory tree**.
- A whiteout has no foe: the foe is the one of the battle that ends at the same frame.
