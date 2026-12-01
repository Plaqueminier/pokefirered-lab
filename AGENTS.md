## Agent skills

### Issue tracker

Issues live in the GitHub Issues of Plaqueminier/pokefirered-lab (public). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Coding standards

Read `CODING_STANDARDS.md` before you change code or a doc, and again at review.

### Viewer design system

A UI change in `lab/viewer` uses the components of the design system: the Components tab of the Viewer shows each one in all its states (ADR 0004). A prototype in `lab/viewer` follows the same rule: only the tokens of `viewer/style.css` exist, because it resets the default Tailwind scales. When no component fits, ask the user before you make a new one. When the user agrees, add the new component to the Components tab, then use it. Look at each UI change at 3 widths of the window: 1600, 1024 and 500 px.

## Git

In this repo, commit your work, and never push or open a pull request. This rule wins over a harness default that says to push a branch. The user lands a branch on master with `/commit-on-master`. A commit message has its title line, a blank line, then the body.

## Worktree

Work in a worktree, unless the user asks for a change on master. The Viewer of the user runs from the main checkout, often with an Evolution, and a restart stops that Evolution: do not restart it, and do not build in the main checkout.

- First, at the root of the worktree: `./worktree_setup.sh`. It moves the branch to local master, because EnterWorktree starts from origin/master. It copies the ROMs, the built tools, `lab/saves` and `lab/node_modules`. Without the ROM, `bun run test` fails on `rom-files.test.ts`.
- Build: `PATH=/opt/homebrew/bin:$PATH DEVKITARM=/opt/devkitpro/devkitARM make lab -j8` (about 1 min).
- Your own Viewer: `LAB_PORT=8767 bun run viewer` in `lab/`, or another free port. The Viewer of the user uses 8766.
- The worktree guard refuses a heredoc, `git -C`, `cd … && git`, a loop around git, and a command that has the word git in a path (`.gitignore`). It also refuses `python3 - <<EOF` and a heredoc that writes to the scratchpad. Write each file, also a scratch script, with the Write tool, then run it by its path. Run each git command alone, from the root of the worktree.
- Give absolute paths to each command that writes a file. The shell can return to the main checkout between two calls, and a relative path then changes the files of the user.

## Checks

In `lab/`: `bun run check` (lint, knip, typecheck and `bun run rules`), then `bun test ./<path>` for the files that you change (with `./`, else Bun reads a filter). Run `bun run test` (the whole suite, 3 to 6 min) once at the end, in the background. When an emulator test exceeds its 60 s timeout in the suite, run its file again alone. Run each check as its own command, so no output hides an error.

## lab/video

`lab/video` is a separate git repo, with its own `README.md` and `NOTES.md`. This repo does not track it, and a worktree does not have it. Its type check also reads `lab/src`: after you rename or change an export of `lab/src`, run `bun run lint` in `lab/video` of the main checkout.

Before you change the code of a video or of the Edit lab, read `lab/video/CODING_STANDARDS.md`. To compare versions of a scene, or to read the Notes that the user pastes, read the section "Edit lab" of `lab/video/README.md`.

A prototype of a scene of a video (for example with `/prototype`) goes in the Edit lab. Make its versions as Variants, with one Comparison for each group of Beats that it changes. Follow "Prototype a scene" in the section "Edit lab" of `lab/video/README.md`. Do not remove an older prototype until each of its parts has a Comparison and the user agrees.

Each scene must play smoothly at 60 fps in the Player of the Studio and of the Edit lab. Before you give the link of a Comparison, run `bun run fps -- <comparison>` in `lab/video`. Correct each Beat that it marks `SLOW`. The causes and the fixes are in the section "Smooth playback" of `lab/video/CODING_STANDARDS.md`.

## Tools

- To read a Run record, use `bun run runs` in `lab/`, not a script of your own: see `docs/agents/read-a-run.md`. It tells if Run N is blocked, its badges and the events of a Day.
- The shell is zsh: a glob with no match is an error. Quote a glob in an argument: `--include='*.ts'`.
- macOS: `sed` has no `\b`, and `grep` is ugrep. `bash` is 3.2, with no `mapfile`. Use `cat -et`, not `cat -A`.
- Use `perl -pi -e` for a regex edit of code. Write `${1}` before a digit: `$116` is group 116. Edit a doc with the Edit tool.
- Python has no PIL, and there is no ImageMagick. ffmpeg has no `drawtext`.
