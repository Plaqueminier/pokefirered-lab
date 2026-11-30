import { Backpack, Bot, Camera, ChartColumn, Cpu, DoorOpen, Eye, Gauge, Hand, ListTree, Map as MapIcon, MonitorPlay, PanelRightOpen, Play, Shapes, Skull, SlidersHorizontal, Trophy } from "lucide-preact";
import { Card, NumberBadge } from "./components";
import { LoopDiagram } from "./doc-diagrams";
import { RAW_INPUT_FORM } from "./doc-harness";
import { Block, BLOCKS2, DocCard, GRID3, Page, Terms } from "./doc-parts";
import viewerGrid from "./doc/grid.png";
import viewerRace from "./doc/race.png";
import viewerLab from "./doc/viewer-lab.png";

export function LoopPage() {
  return (
    <Page
      lead="A Bot plays the game through the Harness, and the game is frozen at each Decision point until the Bot gives the next action."
      details={[
        ["Frozen game", "in a Run of a Bot, the game runs only during an action (ADR 0002): the same Run at any speed of the Bot."],
        ["Viewer Run", "no Bot: the keyboard or a replay plays it, in real time."],
        ["`zoom`, `viewAtlas`", "no frames run: the model gets a new call at once, at the same Decision point."],
        ["Walk after a wild battle or a trigger with no text", "the model bot can continue a walk with no Model call (page “Stuck, reflection and review”)."],
        ["Raw input", `\`${RAW_INPUT_FORM}\`: one press when no Macro-action fits. The Harness counts them. A in front of a cut tree or a rock that the party can remove uses the move, with no question and no text. A in front of water uses SURF when the party can use it. During the animation of an evolution, the Harness removes B, so the press reaches the game after the animation.`],
      ]}
    >
      <Card>
        <div class="hidden @3xl:block">
          <LoopDiagram layout="row" />
        </div>
        <div class="overflow-x-auto @3xl:hidden">
          <div class="min-w-[420px]">
            <LoopDiagram layout="cycle" />
          </div>
        </div>
      </Card>
      <div class={BLOCKS2}>
        <Block label="🔁 One turn of the loop">
          <Terms
            numbered
            rows={[
              ["Harness", "runs the emulator to the next Decision point; it decides nothing, except the use of FLASH, the field moves of a walk (CUT, ROCK SMASH, SURF and FLY) and the speed of a walk"],
              ["Decision point", "the game waits for an input: walk, text, choice, battle…"],
              ["Model call", "the model bot asks its AI model for one action"],
              ["Macro-action", "the Harness plays the action in the game, or one Raw input"],
            ]}
          />
        </Block>
        <Block label="⏸️ Frozen game (ADR 0002)">
          <Terms
            rows={[
              ["Bot Run", "the game runs only during an action"],
              ["Same Run", "at any speed of the Bot, the same frames"],
              ["Viewer Run", "no Bot: the keyboard or a replay plays it, in real time"],
            ]}
          />
        </Block>
      </div>
    </Page>
  );
}

export function PrinciplePage() {
  return (
    <Page
      lead="The words of the lab, each with one meaning (GLOSSARY.md)."
      details={[
        ["Run", "an emulator that plays from the Starting save, or from a copy with the names of its character."],
        ["Bot", "decides what to do, and acts only through the Harness."],
        ["Harness", "plays the actions of the Bot in the game; decides nothing, except the use of FLASH on a Dark map, the field moves of a walk (CUT, ROCK SMASH, SURF and FLY), the speed of a walk and an evolution that B cannot stop."],
        ["Decision point", "the game waits for an input: walk, text, choice, battle action…"],
        ["Knowledge level", "`player`: what a careful player knows · `full`: also the exact HP and stats of the enemy, and all the maps in the Atlas."],
        [
          "Atlas",
          "what the Run knows of the world. It has the maps visited and the cells seen on the screen: 15 × 10, or 3 × 3 on a Dark map with no FLASH at the `player` level. " +
            "On the map of the player, the cells are the cells of the game now. On another map, they are the cells of that map at the last step of the player on it, after its map scripts. " +
            "The ROM has the Card Key doors of Silph Co. open, and the map scripts close them. So the cells of the ROM stay only for a map with no step of the player on it. " +
            "Some map scripts read a flag or a var that another map changes, on Pokémon Mansion and Victory Road. There the cells are those of the last step with the values now. With no such step, they are the cells of the ROM. " +
            "The route of a goTo uses the same cells. The exits of another map stay the exits of the ROM: the game sets the destination of an Elevator exit again at each entry. " +
            "The Atlas has the exits taken, with their destination and arrival cell. A flight with FLY is not an exit. " +
            "An Elevator exit has one destination for each floor that the player reached by it or came from. At the `full` level, it has one for each map with a warp to the Elevator that the player can take. " +
            "The Atlas has the exits seen. For an exit of an outdoor map or an entrance from inside, it has the kind of place that a player sees. " +
            "It has the things checked, the people seen and their texts, and the person of the last talk. A person is at the cell where the player last saw it. " +
            "It has the slides taken with a goTo, from the spin tile to the real end. It has the numbers of the Parts of a map where the player saw a spin tile. " +
            "It has the edges blocked by water while the party cannot use SURF, and the fixed obstacles seen that still close a way. " +
            "On a map where two elevations of land touch, it has the elevation of each seen cell. " +
            "At the `full` level, it has all the maps, but only the fixed obstacles seen.",
        ],
      ]}
    >
      <div class={GRID3}>
        <DocCard icon={Play} title="Run" lines={["an emulator that plays from the Starting save, or a copy with names", "10 at most at the same time: the Viewer Run and 9 places"]} />
        <DocCard icon={Bot} title="Bot" lines={["decides what to do", "acts only through the Harness"]} />
        <DocCard icon={Cpu} title="Harness" lines={["plays the actions of the Bot in the game", "decides nothing, except the use of FLASH, the field moves of a walk, the speed of a walk and an evolution that B cannot stop"]} />
        <DocCard icon={Hand} title="Decision point" lines={["the game waits for an input", "walk, text, choice, battle action…"]} />
        <DocCard icon={Eye} title="Knowledge level" lines={["`player` what a careful player knows", "`full` also the exact HP and stats of the enemy, and all the maps"]} />
        <DocCard icon={MapIcon} title="Atlas" lines={["what the Run knows of the world", "maps visited, cells seen (15 × 10, or 3 × 3 in the dark at the `player` level), exits, things to check, people and their texts", "slides taken, edges blocked by water with no SURF, fixed obstacles", "on another map, its cells at the last step of the player on it; the route of a goTo uses them too", "on a map where two elevations of land touch, the elevation of each seen cell"]} />
      </div>
    </Page>
  );
}

// x and y in percent of the screenshot.
const LAB_SPOTS = [
  { x: 40, y: 9, title: "Top bar", text: "the Run, Bots, the cost or the tokens and the limit, the Stuck counter, the Model calls, the badges, the money, the map, the time" },
  { x: 6, y: 30, title: "Screen", text: "the game, dim with the seconds while the Run waits for the model or writes its memory, and under it the controls: pause, the speeds ×1 to ×16 and Max, the overlay, the sound, the savestate, the keys" },
  { x: 6, y: 82, title: "Decision line and party", text: "a hover shows the answer of the call; the Pokémon cards" },
  { x: 47.7, y: 36, title: "Rail", text: "Whole map, Model, Stats, Memory tree, Bag and PC" },
  { x: 88, y: 60, title: "Panel", text: "one panel at a time; a click moves the cursor of all the panels" },
  { x: 12, y: 92, title: "Timeline", text: "the Game events as icons; a click goes to a frame, a drag selects a range" },
];

export function ViewerPage() {
  return (
    <Page
      lead="Six tabs: Lab, Grid, Race, Evolutions, Doc and Components; a change of tab stops no Run. The page opens on the Grid tab, and a hidden tab does not draw. This page tells the Lab tab; the Grid, the Race and the Evolutions have their own pages."
      details={[
        ["Keyboard", "in the Grid, Race, Evolutions, Doc and Components tabs, the keyboard does not play. In the Grid, Evolutions, Doc and Components tabs, the arrow keys scroll the page."],
        ["Top bar", "on one line: the Run (choose another Run, or a Run record to replay, in its list), a button “Bots” (start N Runs of a Bot with their maximum total cost or tokens, stop the shown Run), the cost or the tokens with the limit, the Stuck counter, the Model calls, the badges, the money, the map and the time."],
        ["Replay", "a hover on the button next to the Run shows the facts of the Run record, with the number of its Game events."],
        ["Screen controls", "pause, the speeds from ×1 to ×16 and Max, the overlay with its legend on a hover, the sound and its volume, the savestate, the Starting save, and the keys on a hover."],
        ["Decision line", "the last action of the Bot; a hover shows the answer of the call, with no character."],
        ["Whole map", "the canvas, with the Exits and “What can stop you” at its right (a click on an exit shows its map, a click on a trainer or a trigger centres the map on it), a search of the maps, and the data of a cell in a card at the pointer. In a fight or a menu, it keeps the last map of the Run. When 2 or more Map parts have an exit, each of them has a tint, except the largest. Inside a building or a cave, both ends of a warp have one color. At a large zoom, each warp on any map shows the short name of its map. The switch Exits turns off these colors and names. The other floors stand next to the floor shown, with no people (switch Floors), and a pointer on a warp shows both ends and its arrival cell."],
        [
          "Model",
          "the Model calls with the flags of the Unusual calls (unreadable, impossible, Reflection, Review, expensive, more turns, new Mission, repeated) and a filter chip for each flag. One call in full: the answer (with the Coach advice in force, part by part, in a Run with a Coach, and the sentences that a Review turn removed), what it played, the cost (none on a Plan provider), then the character of the Run and the blocks of its prompt, in colors, that fold.",
        ],
        [
          "Stats",
          "the Run for a video, in large numbers: the time, the cost or the tokens, the Stuck counter and the prompt tokens at the cursor, what happened since the last heal, the latest Game events, then the chapters (up to each Milestone), the Areas and the charts of the cost or the tokens, the Stuck counter and the prompt tokens, and the counts of the selection (heals, purchases, money spent, catches, fainted Pokémon of the player, trainers beaten, whiteouts, Unusual calls).",
        ],
        ["Stats selection", "a click on a chapter or an Area selects it, and the stats and the charts follow it; a drag on a chart selects a range; “−2 h” shows the 2 hours before the cursor in the charts; “Whole Run” selects the whole Run again and returns the cursor to now. The Model calls of the selection and their actions fold under the stats."],
        ["Memory tree", "the tree at the cursor, one node at a time: the top nodes as the model sees them, also with the place claims that the prompts hide (page “Memory tree”), and “(removed)” on a node with no sentence left; a click opens a node, its two halves and the Summary call that made it (its prompt and answer). A tab lists the Summary calls of the selection."],
        ["Bag and PC", "the five pockets of the Bag with their items (quantity and description), the items of the PC and the Pokémon of the boxes at the cursor, and the changes of the Bag and the PC with their times; a click on a change goes to it."],
        [
          "Timeline",
          "the Game events of the Run as icons on one track (Milestones, fainted Pokémon, new Pokémon, evolutions, trainer battles, heals, new places, obstacles removed, FLASH used, SURF used, STRENGTH used, FLY used, and as options the levels, wild battles, purchases and items got), with a chip for each kind. A hover shows the events, a click goes to a frame (in a replay, the screen jumps to it), a drag selects a range.",
        ],
        ["Cursor", "one cursor (a frame) and one selection (a range of frames) for all the panels: a click on a Model call or on the Timeline moves them, Esc returns them to now."],
        ["Toast", "at each notice and each new Milestone."],
        ["Doc", "the fifth tab: 22 short pages in 4 groups, in a side list; the page is in the URL (`?doc=<page>`), and each page ends with Details."],
        [
          "Components",
          "the sixth tab: the design system of the Viewer (ADR 0004), each component in all its states, in five groups (Base, Controls, Data, Surfaces, Lab). Also the type colors, the PP, EXP and stat bars, the Pokémon card and its hover card, the popover, the toast, the badges, the filter chip, the collapsible block, the list row, the prompt text with colors, the card at the pointer, the legend and the key list; the tooltip is in the top layer. A new part of the Viewer uses these components.",
        ],
      ]}
    >
      <div class="grid grid-cols-1 gap-6 @4xl:grid-cols-[1.4fr_1fr]">
        <div class="relative self-start overflow-hidden rounded-card border border-line">
          <img src={viewerLab} alt="The Lab tab of the Viewer" class="block h-auto w-full" />
          {LAB_SPOTS.map((spot, i) => (
            <span key={spot.title} class="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>
              <NumberBadge n={i + 1} />
            </span>
          ))}
        </div>
        <Block label="🖥️ The Lab tab">
          <ol class="m-0 flex list-none flex-col gap-2.5 p-0 text-sm">
            {LAB_SPOTS.map((spot, i) => (
              <li key={spot.title} class="flex items-start gap-2.5">
                <NumberBadge n={i + 1} />
                <span class="min-w-0 pt-0.5">
                  <b class="font-semibold text-fg">{spot.title}</b> <span class="text-muted">{spot.text}</span>
                </span>
              </li>
            ))}
          </ol>
        </Block>
      </div>
      <Block label="🧭 The panels" sub="One cursor (a frame) and one selection (a range of frames) for all the panels. Esc returns them to now.">
        <div class={GRID3}>
          <DocCard icon={MapIcon} title="Whole map" lines={["the canvas, the Exits and “What can stop you”", "a search of the maps, a card at the pointer", "colors of the warps, map parts; the other floors"]} />
          <DocCard icon={Bot} title="Model" lines={["the Model calls, with the flags of the Unusual calls", "one call in full: answer, result, cost if any, prompt"]} />
          <DocCard icon={ChartColumn} title="Stats" lines={["large numbers for a video: time, cost or tokens, Stuck counter", "chapters, Areas, charts, the counts of the selection"]} />
          <DocCard icon={ListTree} title="Memory tree" lines={["the top nodes at the cursor, with the mark “in the prompt”, also with the place claims that the prompts hide", "a top node with only place claims keeps the mark, but the prompt drops it", "a click opens a node and its Summary call"]} />
          <DocCard icon={Backpack} title="Bag and PC" lines={["the five pockets, the PC and its boxes at the cursor", "the changes, with their times"]} />
          <DocCard icon={Shapes} title="Components tab" lines={["the design system (ADR 0004)", "each component in all its states"]} />
        </div>
      </Block>
    </Page>
  );
}

const SHOT = "block h-auto w-full rounded-card border border-line";

export function GridPage() {
  return (
    <Page
      lead="2, 4 or 9 Runs at the same time, each in its own cell: a live Run, or a replay of a Run record."
      details={[
        ["Game time", "the frames of the game as h:mm:ss, with the battles in it and the waits for the model out of it."],
        ["End of a replay", "a replay at its last frame stays on it and shows its Run result, and the others go on. The cursor stops at the end of the longest replay."],
        ["Names", "a cell shows the names of the trainer and the rival of its Run, when its Run has a Character turn with names: both in a Grid of 9; the trainer in a Grid of 2 or 4, and the rival in its tooltip. Each Run has its own emulator, so it keeps its names when another Run becomes the shown Run."],
        ["Party", "in a Grid of 2 or 4, a cell shows the party of its Run: the nickname, the species, the level and the HP of each Pokémon, and a star on the starter. A live Run reads its game; a replay reads the State track of its Run record at the frame of the cursor, so a record from before format 3 shows no party. A Grid of 9 has no place for the party."],
        ["Run id", "in a Grid of 2 or 4, a cell shows the Run id of its Run record: the number at the start of its file name. A new or continued Run gets it when it writes its Run record, and shows “#…” until then. An extended Run keeps the Run id of its Run record. An Evolution numbers its Run records in its own folder, so its name comes before the number."],
        ["Whiteout", "in a Grid of 2 or 4, “whiteout = death” in red tells that the first whiteout ends the Run (a Whiteout limit of 1). “whiteouts 1 of 3” counts the whiteouts of a higher limit: amber after a whiteout, red when one or none is left. “no whiteout limit” tells that the Run continues after each whiteout, as a Bot with no model does."],
        ["Player and Coach", "in a Grid of 2 or 4, the model of the player and the model of the Coach are on two lines, with no provider prefix. A long Coach id goes on the next line; a long player id is cut, and its tooltip gives the full id."],
        ["Click on a cell", "a live Run becomes the shown Run. A replay plays in the Lab tab, at the frame of the Grid cursor. In a Grid of 2 or 4, the band, the screen, the player and the facts take the click; the party does not."],
        ["Places", "the 9 places are for the Runs of the Bots and the replays of the Grid together, and the bar gives the free places. A start past the free places gets a notice."],
        ["Cost", "the form “Bots” shows the maximum total cost of its N Runs, or the maximum total tokens on a Plan provider. Each Run keeps its own limit."],
        ["Smaller Grid", "a replay in a cell that goes away leaves the Grid."],
        ["Ended Runs", "an ended live Run keeps its cell until you remove it: the X of its cell, or “Remove N ended” in the bar. It also leaves the Run select. Its Run record stays, so you can still replay it or continue it."],
        ["Continue", "the button “Continue” of an ended Run opens the form “Bots” on its Run record, with “Keep the same Run” on. After the end reason `whiteout` or `time limit`, or `goal` at `champion`, this checkbox is off and disabled, so the form starts a Continued Run. Other Runs can play at the same time."],
        ["Reload", "the Grid does not keep its replays when the last page closes. The live Runs fill it again."],
        ["Errors", "a worker that fails, or a Run record of another origin, shows its error in its cell."],
        ["Lab tab only", "the panels, the Timeline, the keyboard, the speed and the savestate are for the shown Run. The Grid has no sound, and the arrow keys scroll the page."],
        ["Screens", "the page asks only for the Runs of its cells, and only while the tab shows. A screen goes out only when its frame changed. A cell of a Grid of 2 or 4 gets 20 screens a second, a cell of a Grid of 9 gets 10. The shown Run gets 60, only while the Lab tab shows. A slow page gets no new screen until it reads the old ones, so its status does not come late."],
      ]}
    >
      <img src={viewerGrid} alt="The Grid tab with 4 replays of Run records" class={SHOT} />
      <div class={BLOCKS2}>
        <Block label="🧩 One cell">
          <Terms
            rows={[
              ["Screen", "the game of the Run; dim when it waits for the model, when it writes its memory or when the Run ended"],
              ["Kind", "live or replay"],
              ["State", "plays, waits for the model, writes its memory, in battle, or ended with its Run result"],
              ["Facts", "in a Grid of 9: the name, the names of the character, the Bot, the model (and its Coach: `claude-haiku-5-5 + coach claude-opus-5-5`), the game time, the last Milestone, the cost or the tokens. In a Grid of 2 or 4: a band with the Run id, the trainer, the starter and the Whiteout limit. Then the player and the Coach on two lines, the facts and the party. In the two Grids, the time of a Run with a Time limit also gives the time left"],
              ["Click", "shows the Run in the Lab tab, with a bar “← Grid” to go back"],
            ]}
          />
        </Block>
        <Block label="📥 Fill the Grid">
          <Terms
            numbered
            rows={[
              ["Size", "choose 2, 4 or 9 cells"],
              ["Bots", "the form “Bots” of the bar starts N Runs of a Bot with one action"],
              ["Live Runs", "they fill the free cells: first those that play, then those that ended"],
              ["Run records", "an empty cell lists them, and the button “Record” replaces what a cell holds"],
              ["Replay", "a Run that ended can replay its record in its cell"],
            ]}
          />
        </Block>
      </div>
      <Block label="⏱️ One cursor for the replays" sub="All the replays start at frame 0 together, so they race on their game time.">
        <div class={GRID3}>
          <DocCard icon={SlidersHorizontal} title="Controls" lines={["play and pause for all the replays", "×1, ×4 or ×20, and one slider"]} />
          <DocCard icon={MonitorPlay} title="A later replay" lines={["it goes to the frame of the cursor", "it replays in a worker, with no sound"]} />
          <DocCard icon={Play} title="A live Run" lines={["it has no shared cursor: its cell shows its own last frame", "it stops while its game waits for a Model call"]} />
        </div>
      </Block>
    </Page>
  );
}

export function RacePage() {
  return (
    <Page
      lead="Many Run records on a map of Kanto, with no emulator. Each Run is a Ghost, and all the Ghosts start at frame 0."
      details={[
        ["Race file", "the track and the State track of each Run on one game time, with its names and its character (“Normal trainer” for a Run with no readable character), its battles, its trainers, its Milestones, its faints, its money, its cost or its tokens, its Run result and its whiteouts, each with the last faint, the foe that knocked out the last Pokémon and the last 3 answers of the model. A Run that ends with a whiteout stops at the cell where it lost, with no warp to the Pokémon Center and no heal; a Run that plays on after a whiteout keeps them. A Race file of an older version does not open: make it again."],
        ["Choice of records", "a record is a file name, or the start of one file name (`00012`). A record of an Evolution is its path in `runs/`: `evolutions/<name>/<file>`. With no record named, the command takes all the records of the model bots and of the Genetic bot in `runs/`. A record of another Bot or below format 3 is refused. A record with no Run id at the start of its name or with an empty track stays out."],
        ["Continued Run", "the Run record of a Continued Run holds all the play of its parent. So a Run that another Run of the Race continues has no Ghost. The command names the records that stay out."],
        ["Rank", "at this frame, the most Milestones first, then the first to reach them, then the highest sum of levels, then the lowest number. The crown goes to the first Run that still plays; when no Run plays, the last Run to end keeps it."],
        ["Sprite", "a hash of the number of the Ghost on 5 digits: the Run id, or the Genome id for a Run of the Genetic bot (see Races of an Evolution). It chooses a head and a body among 55 sprites of the ROM, and its colours in 8 families. The Race, the rank and the Bot do not change it, so a Run has the same face in every Race, and more Runs give more faces. The model does not change it either: a dot shows the model."],
        ["Dot of the model", "a round dot of 8 px, the same size at every zoom, above the number or in its place when the number does not show: blue for DeepSeek, orange for Claude, light grey for GPT, black for Grok, purple for a Run of the Genetic bot. It comes from the model id alone, or from the Bot for the Genetic bot; in a Run with a Coach, from the model of the Run and not from the Coach. A Run record of an older date holds an alias of the claude command (“haiku”): the Race shows its full id. A Ghost that ended keeps its dot. A Ghost of another model has no dot, and a group and a count at a door have none, because they can mix models."],
        ["World", "the maps and the tiles come from the ROM, with no emulator. The ROM has no connections for the real Saffron City, so the map uses the place of its stand-in. Viridian Forest, the Safari Zone and the three floors of Mt Moon are islands on the map: the Ghosts walk on them, with no count at a door."],
        ["Hover on a door", "the first 3 interiors, each with its count of Ghosts."],
        ["Hover on Ghosts", "the Run id, its state, the dot and the full id of its model (and of its Coach: `model + coach coach`), its names and its character, its map and its team with the level, the health, the status and the moves of each Pokémon. In a battle, also the trainer, its Pokémon and the foe. For a group, the Run ids and their teams."],
        ["Hover on a row", "the same card, and the battles, the trainers beaten, the faints, the money and the Model calls. A Run with no change of its money shows a dash."],
        ["Icons of the map", "the eye button of the bar hides the numbers, the dots, the crown, the battle and result icons, the gyms, the counts at the doors and the names of the places, so only the Ghosts that walk stay. Ghosts inside a building do not show then. A hover or a click on a Ghost still works, and the ring of the selected Ghost and an open building stay."],
        ["Counts", "in a wide window, the bar gives the Ghosts, those in battle, those inside and those that ended."],
        ["Keyboard", "it does not play in this tab. The Race draws only while its tab shows."],
      ]}
    >
      <img src={viewerRace} alt="The Race tab: Ghosts with their own faces on the map of Kanto, and a Leaderboard with their teams and their badges" class={SHOT} />
      <div class={BLOCKS2}>
        <Block label="🏁 Make a Race">
          <Terms
            numbered
            rows={[
              ["`bun run migrate`", "once: it adds the track and the State track to the old Run records"],
              ["`bun run race <name> [records…]`", "it writes `races/<name>.json.gz`"],
              ["Race tab", "choose the Race in the list of the bar"],
            ]}
          />
        </Block>
        <Block label="👻 A Ghost">
          <Terms
            rows={[
              ["Sprite", "its own face, from its Run id, with the number of its Run"],
              ["Dot", "the colour of its model, above its number or in its place"],
              ["Crown", "on the leader of the Race"],
              ["Battle", "an icon next to its number while it fights"],
              ["End", "see-through, with an icon of its result next to its number"],
              ["Click", "selects it: a ring around it, and its name. In a follow, the camera moves to it"],
            ]}
          />
        </Block>
      </div>
      <Block label="🗺️ On the map">
        <div class={GRID3}>
          <DocCard icon={Gauge} title="Time" lines={["play and pause, ×1 to ×200", "a slider of game time"]} />
          <DocCard icon={Camera} title="Camera" lines={["it frames the Ghosts that still play, until a wheel or a drag", "a click on a row follows one Ghost, and a second click ends it; a wheel zooms and the follow continues; a warp of the Ghost far away cuts the camera to it", "a followed Ghost in a building or a cave: its floor opens above the door, and the camera frames it", "the button “Frame the Ghosts” gives it back"]} />
          <DocCard icon={DoorOpen} title="Doors" lines={["a count tells how many Ghosts are inside", "a hover shows the interiors, a click opens the building on the map"]} />
          <DocCard icon={Trophy} title="Leaderboard" lines={["the first tab of the panel at the right", "rank, sprite, Run id, model with no prefix (and its Coach: `model + coach coach`), state, cost or tokens, team and badges of each Run"]} />
          <DocCard icon={PanelRightOpen} title="Interiors in play" lines={["the second tab of the panel: only the interiors where a Run still plays", "the interiors with the most Ghosts come first"]} />
          <DocCard icon={Trophy} title="Gyms" lines={["each gym shows its badge"]} />
          <DocCard
            icon={Skull}
            title="Graveyard"
            lines={["the skull button: a tombstone drops at each whiteout, with its killer and the last words of the model", "the Deaths tab of the panel: the map turns grey, with the places that kill; “All ends” adds a dark end stone at the end of each Run that did not end with a whiteout", "a row of a death under the pointer: the camera moves to its tombstone", "Tour: the whiteouts one by one, and the end stones with “All ends”, for a video; N, P, Space, Esc"]}
          />
        </div>
      </Block>
    </Page>
  );
}
