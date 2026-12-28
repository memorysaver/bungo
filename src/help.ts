/**
 * What `bungo --help` and `bungo <command> --help` print. It is written for
 * the agent that drives bungo: a map of the commands by stage with one line
 * each, the exact arguments of one command on request, and where the longer
 * guidance is (`bungo --skill`). There is no tutorial here.
 */
import { PROCEDURES, REFERENCES } from "./skill/index.ts";

export interface CommandHelp {
  /** The first word after `bungo`. */
  name: string;
  /** One line: what it does. */
  summary: string;
  /** Every form of the command, with its exact arguments. */
  usage: string[];
  /** Short lines on what it prints, when it refuses, and what is whose. */
  notes: string[];
  /** The procedure that says more, when there is one. */
  skill?: string;
}

export interface CommandGroup {
  title: string;
  commands: CommandHelp[];
}

const RELAY = '--relayed-from "<where>"';

export const COMMAND_GROUPS: readonly CommandGroup[] = [
  {
    title: "Start here",
    commands: [
      {
        name: "next",
        summary: "where a piece stands and which command comes next; starts nothing",
        usage: ["bungo next [--story <id>]"],
        notes: [
          "Without --story it takes the project's only story (`story_from` in --json is only-story, else option). With several it exits 2 and lists them (error.details.stories). Where no project is laid out it says how to lay one out (bungo init --brand <brand>; `project` is null), and in a project with no story how to add one; both exit 0, with `story` null and the command in `recommended` and `next_action.command`.",
          "A round is recommended only when bungo draft would write it. While a round is what comes next and something it needs is missing, `draft.runnable` is false and `draft.blockers` lists every such thing, in the order bungo init prints them and in its words: goal (neither the piece nor the project has one), routes (a route a round needs is missing or still a placeholder), round_cap (no review_loop.max_rounds), fill_cap, topic (neither a topic nor material), or other (what bungo draft --dry-run refuses for: a lock that drifted, an unknown agent), each with the code draft refuses with and, where a command gives it, `command`. `recommended` is then the first one's command (bungo setup goal, bungo story topic), or null where it is written into a rules layer; the text ends that list with `Next:`.",
          "Reads the ledger only. `draft.next` in --json is one of draft, feel, cap, accepted; `recommended` is the command it recommends: null for a piece the person accepted (a variant or their own text, also before any round: their words reopen it; text accepted before any round can also be drafted from with `bungo draft`); the handoff command when an accepted rewrite is the latest of the story's rounds, reactions, rewrites and acceptances and has not been handed off yet, null once it has. Where it would be null and a workflow is on record (bungo workflow), it is the next stage of the recorded process instead (`workflow.recommends` is true), unless that stage names a rewrite, handoff or build the piece does not have: then it stays null and `workflow.next.missing` says which.",
          "With a workflow on record for the story's series (else the project), `workflow` in --json says where the piece stands in the process, the next stage with the past pieces that went through it, and `passed_without`: stages the piece went on past without, that the person did not skip, each also a warning naming the stage and how many past pieces went through it. Warnings only; nothing is blocked. Without one, `workflow.recorded` is false and next names `bungo workflow derive` where it recommends nothing.",
          "Also reports the staged path and the skills its next step applies, only where every role of that stage has a route. Where one has none, a step that would dispatch or ask for the stage's goal is not offered: next says the staged path is not set up there, names the missing routes (`staged` in --json), asks for nothing on it, and marks `next_action` with `runnable: false`. A run already in flight is still shown to collect, adopt or approve. `next_action` is the staged path's derived step, not a recommendation: follow `recommended`.",
          "A goal is asked for only when neither the story nor the project (bungo setup goal) has one, and the project's is asked for first: `recommended` and `next_action.command` are both bungo setup goal, and `next_action.alternative` is the command for this piece alone (bungo goal --story <id> --stage copy). The project's goal confirms the staged path's goal gate (goal-confirmed) too, for a piece that has no goal of its own; a piece's own goal still takes its place.",
          "Also names pending principle convergence (`principles_convergence` in --json): the person's words no principles update answered yet, where the latest proposal stands, and the one command that moves it on (bungo setup converge, which bungo accept does by itself). Only the person's keep changes a principle. The keep/drop list is offered between pieces (no round yet, or the piece accepted); inside a piece it is only announced, unless the proposal was made from this story's direction marked --house-rule. compounding.offer_on_iterate: false in a rules layer switches the offer off.",
        ],
      },
      {
        name: "status",
        summary: "the runs bungo knows about; does not contact hc",
        usage: ["bungo status [--story <id>] [--run <id>]"],
        notes: [],
      },
    ],
  },
  {
    title: "Set up a project",
    commands: [
      {
        name: "init",
        summary: "lay out a project and a first story; routes are placeholders to fill in",
        usage: [
          "bungo init [--story <id>] [--brand <id>] [--topic <text>] [--material <path>]... [--kind <word>] [--genre <id>] [--genre-kind <word>] [--max-rounds <n>]",
        ],
        notes: [
          "Names no model and sets no cap unless given one. Prints what is still to fill in, in the order bungo next names it: the project's goal (bungo setup goal), the two routes, the round cap, the topic or material; then what is optional (skills, genres); then the round.",
          "A new project gets story-rules/skills-lock.json too, as bungo lock writes it for the skills on disk: none yet. A project that exists keeps its own.",
          "--brand attaches a brand; a fresh project gets a stub layer. In an existing project the brand layer must exist.",
        ],
        skill: "setup",
      },
      {
        name: "lock",
        summary: "write the skills lock from the skills on disk, or compare the two",
        usage: ["bungo lock", "bungo lock --check"],
        notes: [
          "Writes story-rules/skills-lock.json from everything on disk. bungo init writes the first one, for a project with no skills yet; bungo setup principles and setup converge update only the entry of a principle skill they wrote themselves.",
        ],
      },
      {
        name: "setup",
        summary: "project setup: its state, an agent's proposals, and the person's choices",
        usage: [
          "bungo setup status [--skill <id>]",
          "bungo setup lint [--skill <id>]",
          "bungo setup assist <task> [--skill <id>] [--story <id>] [--dry-run]",
          "    tasks: samples, samples-review, voice-check, voice-log, standard, standard-review, principles, principles-review, principles-audit",
          "bungo setup converge",
          "bungo setup goal",
          `bungo setup goal ${RELAY} --channel "<their words>" --language "<their words>" --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>"`,
          `bungo setup goal ${RELAY} --verbatim-file <answers.json>`,
          "bungo setup voice [--skill <id>]",
          `bungo setup voice [--skill <id>] ${RELAY} --verbatim "<their words>"`,
          "bungo setup keep --sentence <sha256 prefix> [--skill <id>]",
          `bungo setup keep --sentence <sha256 prefix> [--skill <id>] ${RELAY} --verbatim "<their words>"`,
          "bungo setup choose",
          `bungo setup choose ${RELAY} --pick-text "<the line's text>"... --verbatim "<their words>"`,
          `bungo setup choose ${RELAY} --pick-none --verbatim "<their words>"`,
          "bungo setup log",
          `bungo setup log ${RELAY} [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<their direction>"]... --verbatim "<their words>"`,
          `bungo setup log ${RELAY} --no-entries --verbatim "<their words>"`,
          "bungo setup decide --flag <id prefix>",
          `bungo setup decide --flag <id prefix> ${RELAY} --verbatim "<their words>"`,
          `bungo setup decide --flag <id prefix> --supersede ${RELAY} --verbatim "<their words>"`,
          `bungo setup decide --flag <id prefix> --agree ${RELAY} --verbatim "<their words>"`,
          "bungo setup standard",
          `bungo setup standard ${RELAY} --pick-text "<the standard's title>" [--keep-text "<bar text>"]... [--drop-text "<bar text>"]... [--edit-text "<bar text>=<their pass criterion>"]... --verbatim "<their words>"`,
          `bungo setup standard ${RELAY} --pick-none --verbatim "<their words>"`,
          "bungo setup principles",
          `bungo setup principles ${RELAY} [--keep-text "<the edit's text>"]... [--edit-text "<the edit's text>=<their wording>"]... --verbatim "<their words>"`,
          `bungo setup principles ${RELAY} --no-entries --verbatim "<their words>"`,
        ],
        notes: [
          "status, lint and assist are an agent's to run; an assist run is collected with `bungo collect --run <id>` and is a proposal.",
          "lint checks a style (voice) skill; other axes warn and flag nothing. An id not in skill-sources.json is refused, with the closest registered ids.",
          "goal, voice, keep, choose, log, decide, standard and principles record the person's own choices, typed at a terminal or relayed: the person's exact words, never a summary. None needs a terminal.",
          "--verbatim-file <path> takes long words; for setup goal it holds the five answers as JSON (channel, language, audience, desired-action, takeaway), all of them.",
          "setup goal: --language takes a locale code or the language's name, for example en-US, zh-TW, English, 繁體中文; the words are kept as given. When an answer is missing and the project has no goal to keep it from, the goal is not recorded (goal_incomplete, exit 2), and the answers that were given are kept word for word in story-rules/setup/goal-partial.json; the refusal names what is missing (error.details.missing, .kept) and the form that relays only that. The rest completes the goal and the file goes; setup status shows it while it waits. An answer said again replaces the kept one; contributions keeps each relay's source, digest, timestamp and applicable answer keys.",
          "setup goal ends with what comes next for the project's only story: bungo draft when nothing a round needs is missing, else what is missing, as bungo next lists it (`next` in --json: story, blockers, recommended).",
          "choose, log, standard and principles without a terminal and without a relay print what the person decides on, numbered, each item with its full text (--json: error.details.items), and the relayed form; nothing is recorded. Show it to them, then relay what they picked and their reply.",
          "A relayed pick names each item by its text, word for word as shown; spacing may differ, nothing else. It is matched against the latest reviewed proposal and recorded only if every pick names exactly one item; otherwise nothing is recorded and the items now proposed are listed (pick_mismatch, pick_ambiguous). Numbers and ids are not taken.",
          "What is not named is not chosen: a pair not picked is set aside, an entry or edit not kept is not filed or made (--pick-none, --no-entries for none). Every bar of the chosen standard is named once: kept, dropped or given their own pass criterion.",
          "decide refuses a contradiction already decided (flag_decided) and names the decision on record; --supersede records the person's new words as the current decision, and the earlier one stays on record as superseded. A flag whose sentence was reworded or removed can still be decided or revised by its id.",
          "decide also takes a principle conflict (a passage on record that a reviewed edit contradicts, narrows, widens or rescopes) and a finding of the principles audit, each by its id from setup status, each in its own decisions file. A declared duplicate is noted, needs no decision, and decide refuses it. --agree is only for an audit finding that a principle rests on no words of the person's: the principle stays, and their words become its basis.",
          "principles: the review gives a verdict per edit; only edits that pass are shown, and the held-back ones are listed with the findings. While a declared conflict has no decision of the person's, the list is not shown (conflicts_undecided). --edit-text rewords an edit in the person's words; an edit that declares a conflict, is linked to another or removes a passage can only be kept or dropped (edit_locked), and linked edits are named together or not at all (linked_edits_split). A proposal whose principle skills changed since (principles_changed), or some of whose words of the person's were removed or revised since (principles_inputs_changed), is refused by its review and here; a new proposal is offered.",
          "converge takes the person's words that no principles update answered to a reviewed proposal, in the foreground, and prints what the person keeps or drops: what bungo accept does by itself. It goes on where an earlier one stopped (a run under way, a proposal not reviewed), makes at most one proposal and one review, and makes none while one waits for the person's answer. What it needs and does not have (routes, a lock) is named all at once, exit 3, before any agent is started; a project with no principles file gets an empty one laid out, registered and locked. Without a setup.writer route the reviewer's proposes (setup.reviewer, reviewer, copy.reviewer), in a run apart from the review; the output says which model did each.",
          "An edit the person keeps is written into its skill file, and that skill's entry in the skills lock is updated when the file was as locked before; else bungo lock is named. An edit they dropped is given to later proposals and reviews as dropped, and is not shown again unless words of theirs it quotes, looked up, ask for it now.",
          "assist principles takes the person's reactions, confirmed points, their directions (direction --decided-by person), what they said on accepting a piece and their decisions on audit findings; every edit declares its conflicts and scope, and bungo looks each quoted passage up. assist principles-audit gives every section of every principle skill one verdict, checked by bungo; it writes nothing. status says when the last audit ran and whether the principles changed since; bungo schedules no audit.",
          "Of these a first round needs only a goal: the project's (setup goal) or the story's own (`bungo goal`).",
        ],
        skill: "setup",
      },
    ],
  },
  {
    title: "Material",
    commands: [
      {
        name: "story",
        summary:
          "a story, its brand, its topic, what it is written from, and its round cap and agent timeouts",
        usage: [
          "bungo story add --story <id> [--topic <text>] [--material <path>]... [--kind <word>] [--brand <id>] [--series <id>]",
          "bungo story add-material --story <id> <path>... [--kind <word>]",
          "bungo story remove-material --story <id> <name|sha256>...",
          "bungo story topic --story <id> <text>",
          "bungo story brand --story <id> --brand <id>",
          "bungo story show --story <id>",
          `bungo story limits --story <id> [--max-rounds <n>] [--start-timeout <seconds>] [--wait-timeout <seconds>] --decided-by person ${RELAY} --verbatim "<their words>"`,
          `bungo story limits --story <id> [--max-rounds <n>] [--start-timeout <seconds>] [--wait-timeout <seconds>] --decided-by <agent name> ${RELAY} --verbatim "<the person's words that left it to the agent>"`,
          "bungo story limits --story <id> [--max-rounds <n>] [--start-timeout <seconds>] [--wait-timeout <seconds>] --decided-by person   (the person, at a terminal)",
        ],
        notes: [
          "Material is copied and hashed into the story's evidence; the writer works from it.",
          "The kind `fetched` is for what the fill step attaches and is refused here.",
          "The kind `prior-draft` marks an earlier version of the piece: the writer is told not to copy it and the brief does not cite it as evidence.",
          "The kind `verbatim` marks the person's own text, word for word (a reflection, a closing line they wrote). Their stance in it, like their stance in a direction they gave, is kept as theirs: the brief lists it as a stance, never a gap, and the writer keeps it without a source. A fact, a number or an event in it still needs a source. A file attached again, byte for byte, under another kind is refused when either kind is verbatim or direction, also when --kind is left out (material_kind_differs, nothing attached): take it out with story remove-material, then attach it again with the kind it should have.",
          "The kind `base-draft` marks the version of the piece the person wants rewritten: the writer starts from it, keeps every passage the person did not ask to change and lists per variant what it removed or rewrote and why; the reviewer flags a drop without a reason; the brief does not cite it as evidence. One per story (`base_draft_twice`), and never together with a `prior-draft` (`draft_kinds_mixed`): both exit 2 and attach nothing.",
          "A file whose name or kind holds the word `draft` (any case) attached under another kind is warned about: ask the person whether it is a `prior-draft` or a `base-draft`.",
          "remove-material takes files out by name or sha256 (or an unambiguous start of one) with a new revision; the removed entries stay on the ledger and their copies in the evidence. Earlier rounds keep citing them; later rounds are not given them. Removing one again changes nothing. Needs no terminal.",
          "story brand takes flags only and needs no terminal; story-rules/layers/brand/<id>.json must already exist.",
          "story add --series <id> names a rules layer, story-rules/layers/series/<id>.json, which must already exist (series_layer_missing, exit 2; nothing is created). It is not a series bible: bibles are records on the story's ledger (bungo series, rewrite --series <series id>), with ids such as series-s1-<hex>.",
          'story limits writes this story\'s own rules layer, story-rules/layers/story/<id>.json: --max-rounds sets "review_loop": {"max_rounds": <n>}, --start-timeout and --wait-timeout set "timeouts": {"start_seconds", "wait_seconds"}, in seconds; at least one, each a whole number of at least 1. The file is made when it is missing and every other key in it stays. It is how a story gets another round at round_cap_reached.',
          "story limits records who decided on the story's ledger, as direction does: --decided-by person with the person's exact words, never a summary (relayed, or typed at a terminal), or --decided-by <agent name> only with the person's words that left it to the agent, relayed (limits_need_delegation); --verbatim-file reads the words from a file instead of --verbatim. story show lists what was set and by whom.",
        ],
        skill: "material",
      },
    ],
  },
  {
    title: "The draft loop",
    commands: [
      {
        name: "goal",
        summary:
          "the person's goal for one piece: who it is for, what they do, what they take away",
        usage: [
          `bungo goal --story <id> [--stage <stage>] ${RELAY} --audience "<their words>" --desired-action "<their words>" --takeaway "<their words>" [--effect <name>]...`,
          `bungo goal --story <id> [--stage <stage>] ${RELAY} --verbatim-file <answers.json> [--effect <name>]...`,
          `bungo goal --story <id> ${RELAY} --effect <name>...   (the effect alone; the answers are kept)`,
          "bungo goal --story <id> [--stage <stage>]   (the person, at a terminal)",
        ],
        notes: [
          "This is how a goal is recorded without a terminal. Relayed words are the person's exact words, never a summary. An answer left out keeps this story's earlier answer, or the project's default goal when the story has none.",
          'There is no --verbatim for a goal: each answer goes word for word in its own flag, or all three in a JSON file: {"audience": "<their words>", "desired-action": "<their words>", "takeaway": "<their words>"}. A file must hold all three.',
          "A longer note of theirs about the piece is material: bungo story add-material --story <id> <file> --kind direction.",
          "--effect names an effect the person wants the piece to have (bungo technique list shows them), exactly as listed; a person at a terminal gives it on their own command line, and without a terminal it is relayed like an answer; an unknown name is refused and nothing is recorded (effect_unknown). Effects left out keep this story's earlier ones. With an effect the technique principles that help it are suggested at once; nothing is applied until the person picks (bungo technique pick).",
        ],
        skill: "setup",
      },
      {
        name: "technique",
        summary:
          "technique principles for the effect a piece should have: list, suggest, and the person's pick",
        usage: [
          "bungo technique list [--story <id>] [--effect <name>]...",
          "bungo technique suggest --story <id> [--effect <name>]...",
          `bungo technique pick --story <id> [--effect <name>]... ${RELAY} --pick-text "<the title, as shown>"... [--skip-text "<the title, as shown>"]... --verbatim "<their words>"`,
          `bungo technique pick --story <id> ${RELAY} --pick-none --verbatim "<their words>"`,
          "bungo technique pick --story <id>   (the person, at a terminal)",
        ],
        notes: [
          "list and suggest read only and record nothing: run them without asking. suggest uses the effects of the story's goal unless --effect is given.",
          "A suggestion lists, for each technique, the effects it helps, when it fits and when it does not, its evidence and source, why it stands where it stands, and conflicts with the person's own words. A technique that needs something from the material is withheld while the story has none.",
          "The order comes from the person's own earlier picks, set-asides and acceptances in stories of the same brand; with none, it is the order the rules layers list them, and it says so.",
          "pick records the person's choice, typed or relayed: the person's exact words, never a summary. Each technique is named by its title, word for word as shown; a title that names none or two is refused and nothing is recorded (pick_mismatch, pick_ambiguous). What is not named is not chosen. --pick-none clears an earlier pick.",
          "Only a pick changes a round: the writer and the reviewer of later rounds are given the picked skills. Without a pick nothing changes.",
          "--verbatim-file <path> takes their words when they do not fit a flag.",
        ],
        skill: "technique",
      },
      {
        name: "draft",
        summary: "write one round, unattended: brief, fill, write, review; prints it",
        usage: [
          "bungo draft --story <id> [--start-timeout <seconds>] [--wait-timeout <seconds>] [--dry-run]",
        ],
        notes: [
          "Foreground; progress on stderr, the round on stdout. Safe to run again: finished steps are kept.",
          "fill and recheck run only with the fill module on and a gap in the brief.",
          "The brief lists the person's own stance (from a direction they gave, or their text attached as verbatim) as theirs: never a gap, kept in every variant. Facts, numbers, events and what others said still need a source.",
          "From the second round on, the brief, the writer and the reviewer are given everything the person said about this piece before the words the round answers, and what they took and passed over, each with the text it was about. It is history: what they said last outranks it.",
          "The round prints what the writer was not sure about (nothing waits for an answer), and under one of the reviewer's directions, when it found one, what every variant does that nobody asked for, with the words that show it, looked up by bungo.",
          "Refuses (exit 3) while the last round has no reaction, and at the round cap (round_cap_reached), which names the command that gives this story another round: bungo story limits --story <id> --max-rounds <n>.",
          'An agent that does not start (nothing within the start timeout, or an error while booting, also one that ends soon after its boot screen changed) is started once more, and both starts are kept on the run; only once its first terminal is ended and has left nothing, else the step stops and names the terminal to end; when the second fails too, the step stops (agent_not_started) and says what happened each time and what was waited. The start timeout (default 180 seconds) and the wait for one step (default 30 minutes) come from --start-timeout and --wait-timeout for this run, else "timeouts" in the rules layers (bungo story limits for one story), else .bungo/config.json, else the default; the assembly shows them and where they come from.',
          "--dry-run shows what would be assembled and how the fill agent would be started; starts nothing.",
          "Starts agents through hc 0.1.23 or later (`hc --version`; `hc update`). An older hc is not refused: each step warns and records it on the run.",
        ],
        skill: "draft",
      },
      {
        name: "rewrite",
        summary:
          "rewrite the accepted copy (or a variant) into a full script in another style, aligned to a named voice",
        usage: [
          "bungo rewrite --story <id> --style <word> [--align-to <person>] [--from <variant>] [--fresh] [--start-timeout <seconds>] [--wait-timeout <seconds>] [--dry-run]",
          "bungo rewrite --story <id> --style <word> --from-rewrite <rewrite id> [--align-to <person>] [--fresh] [--dry-run]",
          "bungo rewrite --story <id> --style <word> --series <series id> --episode <n> [--align-to <person>] [--fresh] [--dry-run]",
        ],
        notes: [
          "Foreground; progress on stderr, the script and its alignment on stdout. Safe to run again: until the rewrite is on record, the same command goes on with the same rewrite id, uses the finished steps again where what they are given has not changed, and tells the step that was rejected why. --fresh starts a new rewrite instead and uses none of them.",
          "Once the rewrite is on record, the same request is refused (rewrite_waiting_for_reaction, exit 3) until something the person said, or material added, is on record since: relay how it reads first (bungo feel --story <id> --rewrite <rewrite id>), then --from-rewrite answers it. --fresh writes it once more without their words.",
          "The style is a word for the target genre (screenplay, storyboard-script, narration-script): it is a parameter, never a fixed list.",
          "--align-to names the person whose writing voice the rewrite aligns to (a writer, a director, a performer). The alignment step checks the script reads in that voice first — concrete markers, with the exact span each rests on — then the goal, the facts, and the visuals second. With no voice skill for that person composed, the markers stay unconfirmed, never passed.",
          "The base is the accepted variant; --from names another variant of any round, and with no acceptance the latest round's v1. The base text is read from the round's own evidence, never from a file handed in now. When the person accepted their own text (accept --text-file), that text is the base: the host's copy of it, checked against its digest.",
          "Its steps are also given what the person said about the piece on the way there, and what they took and passed over, each with the text it was about: history, not a list of changes.",
          "--from-rewrite names a previous rewrite instead: the next rewrite starts from that script, and answers the person's open reaction to it. It refuses when no reaction to that rewrite is on record; record one first: bungo feel --story <id> --rewrite <rewrite id>. --from and --from-rewrite together are refused.",
          "--series names the accepted bible the rewrite is an episode of, and --episode which episode: both together, or neither. It refuses a bible that is not accepted, naming bungo series accept. A rewrite --from-rewrite of an episode is that episode again: it carries the bible it was written against and the previous episode and records the binding; it is never moved to a newer bible on its own: the rewrite warns, naming the newer bible and the rebind command. --series and --episode with --from-rewrite are taken only for the same episode, another is refused (series_with_from_rewrite). The previous episode is read under any bible of the story when none is written against this one, labelled with its bible. The align step checks continuity after the facts and before the visuals, against the bible and the previous episode's script when one exists, and a break is reported like a fact failure. Each episode records the bible digest it used.",
          "When a rules layer's script_types entry for this style names a cinematographer, the rewrite is shot as well as written: the writer writes copy and picture intent, a cinematographer step (its own model, reading the entry's reference images) designs each scene's shot size, camera move and motivation, lens, focus, transitions, effect and light without changing any copy, and the reviewer checks copy, picture and camera. The three roles must be three different models. Effects may only be the entry's vfx_techniques, each serving the detail it explains. A style with no cinematographer configured rewrites as before.",
          'With video_prompt in the entry ({} or { "label": "<free text>" }), the rewrite writes a single-shot video prompt for Kling 4.5 text to video (D-67, D-83): the writer fills a whole-piece section (total seconds, art direction, cards, performance, sound, negatives, an optional dialogue lock, the punchline) and splits every scene into beats; the writer, the cinematographer and the reviewer are handed the craft references camera-moves, performance, punchline and negatives. The host checks that beats add up to their scene\'s seconds and scenes to the total, that every spoken line is inside the dialogue lock and nothing is narrated under no_narration; the reviewer adds a video_prompt section. voiceover is optional in every script: null when nothing is narrated.',
          "With a shot_book in the entry (lock_cards naming a person's bungo-lock-cards/v1 file, optional transition_kinds), the cinematographer instead hands back a v2 script — per-scene colour, sound on the script and every scene, and one seam per adjacent pair — plus frames.json, a start and end frame per scene citing lock cards by id with no figure in any frame. The host files a frame-sheet.json in the rewrite's evidence: each frame as ordered text parts with the anchor and card words resolved byte-identical, ready to join into image prompt text. The reviewer gives one verdict per seam and checks colour, sound and frames. Without a shot_book, the rewrite is exactly as before.",
          "The writer never reviews its own rewrite, and the cinematographer never reviews their own shot design: the alignment step is the reviewer's role, in a run of its own. A rewrite is final only when a person says so; bungo records it on the ledger.",
          "--dry-run shows what would be assembled and how the first agent would be started; starts nothing.",
          "--start-timeout and --wait-timeout set the agent timeouts for this run, in seconds, as for bungo draft; an agent that does not start is started once more.",
          "Starts agents through hc 0.1.23 or later (`hc --version`; `hc update`). An older hc is not refused: each step warns and records it on the run.",
        ],
        skill: "rewrite",
      },
      {
        name: "series",
        summary: "a series bible: draft it, say how it reads, accept it, show it with its episodes",
        usage: [
          "bungo series draft --story <id> [--fresh] [--dry-run]",
          `bungo series feel --story <id> --series <series id> ${RELAY} --verbatim "<their words>" [--direction "<their words>"]`,
          `bungo series accept --story <id> --series <series id> ${RELAY} --verbatim "<their words>"`,
          "bungo series accept --story <id> --series <series id>   (the person, at a terminal)",
          "bungo series show --story <id> [--series <series id>]",
        ],
        notes: [
          "A bible is the arc of a series, drafted from the accepted copy: a logline, one episode per concept with its hook and the details it owns, the continuous space the episodes share, the handoffs between them, and the shared fact lock by reference to the material — never a second copy of the facts.",
          "The bible is drafted by a writer step and checked by a reviewer step in a run of its own; the writer never reviews its own bible. It is final only when a person accepts it, and accepting records its digest on the record. An episode is written against it with bungo rewrite --series <series id> --episode <n>.",
          "Relayed words are the person's exact words, never a summary; --verbatim-file reads them from a file instead of --verbatim. A reaction to a bible takes only the person's words, and the next draft answers them; the draft loop is not moved.",
          "draft writes a new bible and does not take --series. Until that bible is on record, running draft again goes on with it and keeps its finished steps; --fresh starts another. show lists every episode with the digest it was written against and marks the ones that no longer match the accepted bible as stale; nothing is rewritten for them, and staleness never blocks a rewrite.",
        ],
        skill: "series",
      },
      {
        name: "round",
        summary:
          "print the latest round again: reader card, what was fetched, gaps, variants, notes",
        usage: ["bungo round --story <id>"],
        notes: ["Reads the record only. --json carries the same keys as draft."],
        skill: "draft",
      },
      {
        name: "feel",
        summary: "how the round reads, in the person's words; then what the words come down to",
        usage: [
          `bungo feel --story <id> ${RELAY} --verbatim "<their words>" [--direction "<number, id or their words>"]`,
          `bungo feel --story <id> ${RELAY} --verbatim-file <path> [--direction ...]`,
          `bungo feel --story <id> ${RELAY} --verbatim "<their answer>" [--keep-text "<the entry's text>"]... [--edit-text "<the entry's text>=<their words>"]... [--add "<field>=<their words>"]... [--needs-source-quote]`,
          `bungo feel --story <id> ${RELAY} --verbatim "<their answer>" --no-entries`,
          `bungo feel --story <id> ${RELAY} --verbatim "<their answer>" --replayed-words mine|not-mine [--keep-text ...]`,
          `bungo feel --story <id> --run <run id> ${RELAY} --verbatim "<their answer>" [--keep-text ...]... [--edit-text ...]... [--add ...]... | --no-entries`,
          `bungo feel --story <id> --run <run id> --drop ${RELAY} --verbatim "<the words in which they said so>"`,
          `bungo feel --story <id> --rewrite <rewrite id> ${RELAY} --verbatim "<their words>" [--direction "<their words>"]`,
          "bungo feel --story <id>                 (the person, at a terminal)",
          'bungo feel --story <id> --replay <file> --replay-source "<where>"   (legacy: words nobody confirmed)',
        ],
        notes: [
          'Only the person\'s own words go in feel: how the piece reads to them, as they said it. An instruction for the piece, or anything an agent decided for them (also when they said "you decide"), goes in direction via bungo direction --decided-by, never in feel.',
          "Relayed words are the person's exact words, never a summary; they count the same as typed words.",
          "The first form records the words. With an extractor routed it then prints numbered entries to read back.",
          "--rewrite records the person's reaction to a rewrite, not a round: the words are the direction for the next rewrite from that rewrite, and no extractor runs for them. It takes no entry-deciding flags and no --replay.",
          "After the words are recorded, feel names pending principle convergence: the person's words no principles update answered, which bungo accept takes to a reviewed proposal by itself; bungo setup converge does it now. Nothing changes until the person keeps an edit.",
          "The --keep-text/--edit-text/--add form records what the person decided; an entry that is not named is dropped.",
          "--keep-text and --edit-text name an entry by its text as it was read back, word for word (spacing may differ); a text that names no entry of the latest proposal, or two, is refused and the entries are listed again.",
          "--run <run id> decides the proposal of one held run of feel (shown by `no_entries_to_decide` and `bungo status --story <id>`), also after the piece is accepted; --drop sets it aside with no entry. Neither records a reaction or reopens the piece; kept entries count for later pieces.",
          "After new words are recorded, a project that routes a reframer of its own (feel.reframer or reframer; the extractor's route does not start it) has it propose 2 to 4 named terms for how the piece should feel, or say there is nothing to reframe. The words are on record first and are never changed. Terms are decided with bungo reframe before the next bungo draft; once the next round is written they are refused (no_open_reaction). --run, --drop and --replay start no reframer.",
        ],
        skill: "feel",
      },
      {
        name: "direction",
        summary:
          "an instruction for the piece, or what an agent decided for the person; never a reaction",
        usage: [
          `bungo direction --story <id> --decided-by person ${RELAY} --verbatim "<their instruction>"`,
          `bungo direction --story <id> --decided-by <agent name> --text "<the direction>" [${RELAY} --verbatim "<the person's words that left it to the agent>"]`,
          "bungo direction --story <id> --decided-by <agent name> --text-file <path> [...]",
          "bungo direction --story <id> --decided-by person   (the person, at a terminal)",
          `bungo direction --story <id> --decided-by person --house-rule ${RELAY} --verbatim "<their words that ask for the rule to change>"`,
        ],
        notes: [
          'Feel holds only how the person says a piece reads, in their own words. An instruction they gave, or what an agent decided because the person left it to it ("you decide"), goes here, never in feel.',
          "--decided-by person: the direction is the person's exact words, never a summary, relayed with --verbatim or --verbatim-file (no --text). --decided-by <agent name>: the direction is that agent's, in --text or --text-file; when the person left the decision to it, relay the words in which they did.",
          "It is recorded as material of kind direction with who decided it (decided_by), copied and hashed like other material: later rounds and rewrites are given it, labelled with who decided it. It moves no draft loop and starts no extractor. A direction an agent decided is never read as the person's words: bungo reframe --from direction refuses it (direction_not_person).",
          "A direction of the person's is also an input of the next principles proposal, and bungo names pending principle convergence after it, as after feel. --house-rule marks it as their request for the rule itself to change, not only this piece: only with --decided-by person, relayed only together with their own words that ask for it. A proposal made from it after the mark is offered inside this story's piece; no other story's, and no proposal drafted before the mark. Given again with the mark, the mark is added to the direction on record, and a direction a principles update already answered is pending again.",
        ],
        skill: "feel",
      },
      {
        name: "reframe",
        summary:
          "named terms from craft, rhetoric or visual design for how the person wants it to feel; they confirm each",
        usage: [
          "bungo reframe --story <id> [--from feel|goal|direction] [--material <name>]",
          `bungo reframe --story <id> [--from ...] ${RELAY} --verbatim "<their answer>" [--keep-text "<the term, as shown>"]... [--edit-text "<the term, as shown>=<their words for what it means>"]... [--add "<a bank term>=<the words of theirs it names>"]...`,
          `bungo reframe --story <id> [--from ...] ${RELAY} --verbatim "<their answer>" --no-terms`,
          "bungo reframe terms                      (the term bank; needs no project)",
        ],
        notes: [
          "Reads the person's words from the record only: the reaction the next round answers (--from feel, the default while there is one; no_open_reaction once a later round is written or the piece is accepted), the goal (--from goal), or a note attached as material of kind direction (--from direction; --material names it when there are several). It works before the first round. A replay counts once the person confirmed it.",
          "Without a relay it has the reframer propose and prints the numbered terms, each with the person's words it names; at a terminal the person goes through them. A term outside the bank is marked NEW everywhere. Nothing to reframe is not kept: asked again, the reframer reads the words again.",
          "The relayed form records what the person decided: the person's exact words, never a summary. Each term is named by its text as shown, word for word (pick_mismatch, pick_ambiguous); a term not named is dropped, and nothing is kept by default. --add takes only a bank term the person named in their reply, with the span of their words it names, at most 4; with no term proposal waiting (none made, or nothing to reframe) --add alone adds the terms they named to those already kept for the same words.",
          "It never changes the person's words, the goal's effects or a technique pick. Kept terms go to the writer and the reviewer of later rounds, each next to its words; the reviewer notes answered, partly or not per variant.",
          "--verbatim-file <path> takes their words when they do not fit a flag.",
          "Route: feel.reframer, then reframer, then the extractor's (feel.extractor, extractor); with none it stops with no_route naming them. bungo picks no model.",
        ],
        skill: "reframe",
      },
      {
        name: "accept",
        summary:
          "the person takes the piece: a variant, their own text, or a rewrite; publishes nothing",
        usage: [
          `bungo accept --story <id> --variant <id> ${RELAY} --verbatim "<their words>"`,
          `bungo accept --story <id> --text-file <path> ${RELAY} --verbatim "<their words>"`,
          `bungo accept --story <id> --rewrite <rewrite id> ${RELAY} --verbatim "<their words>"`,
          "bungo accept --story <id> [--variant <id> | --text-file <path> | --rewrite <rewrite id>]   (the person, at a terminal)",
        ],
        notes: [
          "Relayed words are the person's exact words, never a summary. The piece is the one they named, by its flag; it is never chosen for them and never read out of their words.",
          "Then, by itself: the person's words that no principles update answered, these included, go to a principles proposal and its independent review (bungo setup converge), and what the person keeps or drops is printed (`principles_convergence` in --json). It needs no setup: without a setup.writer route the reviewer's proposes, and a project with no principles file gets an empty one. It takes minutes; the acceptance is on record before it starts and stands whatever comes of it, with exit 0. Cut off or failed: bungo setup converge goes on; do not accept again. compounding.propose_on_accept: false in a rules layer switches it off.",
          "One piece per acceptance: --variant, --text-file and --rewrite exclude each other (accept_one_piece).",
          "--text-file is for text the person wrote or settled themself (two variants joined, a line of their own): save it in a file exactly as they settled it. It is recorded as their own text, not a variant, with its sha256; the host keeps a copy, and later rewrites and bibles start from that copy. A missing file (text_file_missing), an empty one (text_empty), one that is not UTF-8 text (text_not_utf8) or one over 5 MiB (text_too_large) is refused. When the loop is reopened (bungo feel), the next round's brief, writer and reviewer are given the host's copy as the input own-text, and so is a first round drafted after text accepted before any round (bungo draft).",
          "--rewrite takes a rewrite's script as the piece, read from the host's own evidence with its digest; accepted/script.json holds the script. It does not move the draft loop; iterate a rewrite with rewrite --from-rewrite. An unknown id is refused (rewrite_missing).",
          "--verbatim-file <path> takes their words when they do not fit a flag.",
          "The accepted text is written to story-roadmap/stories/<id>/accepted/copy.md. Only the latest acceptance's output (and script_output) are current: a variant or own-text acceptance removes an earlier rewrite's accepted/script.json.",
        ],
        skill: "accept",
      },
    ],
  },
  {
    title: "After copy: the recorded process, production records",
    commands: [
      {
        name: "video-prompt",
        summary:
          "from a rewrite, write the draft prompt for Kling 4.5 (text to video, one request) and a sheet for the person, then file the final-pass copy that is pasted; calls no video model",
        usage: [
          'bungo video-prompt --story <id> [--rewrite <rewrite id>] [--label "<free text>"] [--dry-run]',
          "bungo video-prompt --story <id> --final <video-prompt id> --text-file <path> [--dry-run]",
        ],
        notes: [
          "Assembles the rewrite's script (the story's latest rewrite without --rewrite) and the rules layers' video_prompt anchor and cards into two texts. video-prompt.md is the assembled draft of the model prompt, in the format of Kling's own prompt guide: [Overall Settings] (length and shots, the look, the performance's tone, the cards, what stays the same), [Sequence of Events] with one line of prose a shot, opened by its whole seconds (5–10 s：), in which each beat of a shot with more than one says its own (5–7 s，, 9–10.5 s，), a beat's move the seconds it runs, after the action that starts it, and a line the second it is said at (8 s，), [Audio], and one last line of negatives, every one of the piece's once. alignment.md is for the person, never for the model: length, shots, label, warnings, the punchline explained, what was left out, where the draft likely says a thing more than once, and the reasons the script gives. Every sentence is a field's own text. A field is left out only when the same words already stand in the same role over the same time.",
          "The final pass is required, and its copy is the only text to paste: copy video-prompt.md to a file of your own, cut there what is said twice and what the model cannot use, and give it with --final and --text-file. bungo checks that it only cuts, and only whole sentences (never a word out of one that stays, never a header or a shot's line down to nothing, and never the opening sentence, a spoken line, text on screen, the anchor, a card, the rule on what is spoken or a standing negative), counts its characters, lists every cut and writes final-prompt.md beside the draft, with a video-prompt-final record. A copy that adds, rewords or moves anything exits 1 (final_pass_invalid) and nothing is written. A later copy is final-prompt-2.md, and so on, and the latest is the one to paste; a copy past what Kling 4.5 takes is filed and said not to be pasted yet. The check is of structure and words, not of meaning. bungo next names the pass until a copy is filed.",
          "The target is Kling 4.5, text to video; no other model is supported. It warns, never refuses, when the piece runs over 45 s or under 3 s, when the model prompt is over Kling 4.5's limit (English characters / 52,000 + other characters / 22,000 is at most 1), and when the prompt is outside the 4,000 to 7,000 characters aimed for (a guide, told whatever a style's max_chars is; past it, the final pass comes first, then bungo feel and bungo rewrite --from-rewrite). --label (else the style's video_prompt label, else Kling 4.5) is shown to the person only.",
          "It checks the script in the mode: every scene's timing_seconds is a whole number, a scene marks at most one beat as its keyframe, beats add up to each scene's seconds, scenes to piece.total_seconds, spoken lines stay inside the dialogue lock, nothing is narrated under no_narration, every card id is in the layers, and the whole-piece fields and a camera per scene are there. Any problem exits 1 (video_prompt_invalid), lists every problem, and writes and records nothing.",
          "Writes video-prompt.md, alignment.md and video-prompt.json (bungo-video-prompt/v1: every field with where it came from, and the model prompt's structure) under story-roadmap/stories/<id>/evidence/video-prompts/<video-prompt id>/ and a video-prompt record on the ledger. --dry-run checks and prints, and writes nothing. Pasting the final-pass copy is the person's step; bungo calls no generation API.",
          "It warns, never refuses: when the rewrite's reviewer did not pass a check, when a spoken line cannot be said in its seconds or a beat under a second is crowded (feasibility), when a camera text is longer than the style's max_camera_chars or the prompt than its max_chars, and when the punchline ends early. The warnings, the prompt's length and its longest camera text stand on the sheet, never in the model prompt. What goes against Kling's format because a field says it so (words that are not Chinese, a second with a decimal written into a field, a camera move told twice, an expression's name bungo could not read as its face) is a warning for the agent only, in warnings and above the sheet.",
        ],
        skill: "video-prompt",
      },
      {
        name: "workflow",
        summary:
          "the process a series' pieces went through, derived from the ledger; the person edits it in their words",
        usage: [
          "bungo workflow derive [--series <id>]",
          "bungo workflow show [--series <id>] [--story <id>]",
          `bungo workflow edit [--series <id>] --skip <stage> [--story <id>] ${RELAY} --verbatim "<their words>"`,
          `bungo workflow edit [--series <id>] --restore <stage> [--story <id>] ${RELAY} --verbatim "<their words>"`,
          `bungo workflow edit [--series <id>] --add <stage> --after <stage> | --before <stage> ${RELAY} --verbatim "<their words>"`,
          "bungo workflow edit ... --skip|--restore|--add ...   (the person, at a terminal)",
        ],
        notes: [
          "derive reads the records of every piece (story) of the series (the series a story names; without --series, every story of the project) and writes the stages they went through, in order, with the pieces each was seen in: copy (an accepted copy), series-bible, rewrite:<style>, cinematography, frame-sheet, video-prompt, rewrite-accepted, production-handoff, production-build, production-release. Every stage seen in a piece is in it, with its count; bungo sets no threshold. It writes story-ledger/workflows/series/<id>.json (story-ledger/workflows/project.json without --series) and nothing else, and keeps every edit.",
          "edit records one change the person asked for, named by its flag, with their words beside it: the person's exact words, never a summary, typed or relayed. bungo reads no change out of the words. --skip leaves a stage out (with --story for that piece only), --restore takes a skip back, --add puts a stage in after or before another; a stage bungo has no record of (narration) is a step outside bungo, named in their word. --verbatim-file <path> takes their words when they do not fit a flag.",
          "A derive keeps every edit and applies them again in order: an added stage goes where it was put (to the end, marked, when the stage it was put beside is gone), a skip of a stage that is not in the process waits, dormant, until it is back.",
          "show prints the process, the edits and whether the pieces' records changed since the derive; with --story, where that piece stands, as next says it. Without --series, --story selects the record next reads for it.",
          "bungo next reads it for what the piece has now (the copy or rewrite the person accepted and did not reopen, the rewrites of it and the current rewrite's handoff and build): where the draft loop has nothing to run, `recommended` is the next stage, the one most past pieces went on to from there, a stage the person added before it first (an open reaction to the current rewrite, not handed off, first of all: --from-rewrite); a stage that names a rewrite, handoff or build the piece does not have has no command, and the line says what is missing; a stage a piece went on past without, that the person did not skip, is a warning that names the stage and how many past pieces went through it. Nothing is ever blocked. derive moves a record it cannot read aside and writes a fresh one.",
        ],
      },
      {
        name: "production",
        summary:
          "record a handoff, a build, a person's reaction to it and its release; builds and publishes nothing",
        usage: [
          'bungo production handoff --story <id> --rewrite <rewrite id> --design-tokens-sha256 <sha256> --producer "<who or what>"',
          'bungo production build --story <id> --handoff <handoff id> --artifact-sha256 <sha256> --source-ref "<ref>" --producer "<who or what>" --mode production|exploration',
          `bungo production reaction --story <id> --build <build id> ${RELAY} --verbatim "<their words>"`,
          "bungo production reaction --story <id> --build <build id>   (the person, at a terminal)",
          "bungo production release --story <id> --build <build id> --url <url> --visibility private|public|unlisted",
          "bungo production list --story <id>",
        ],
        notes: [
          "Production happens outside bungo, with whatever producer the project uses. These commands only record decisions and bindings on the story's ledger, as hashes and references: bungo runs no build, fetches no artifact and publishes nothing.",
          "The chain is checked: a handoff names a rewrite on the ledger, a build names its handoff, and a reaction and a release name their build. A reference that is not on the ledger is refused and nothing is recorded.",
          "--design-tokens-sha256 and --artifact-sha256 take a sha256 digest (64 hex characters); --source-ref is the producer's own reference to the build source (a commit, a path, a job id), recorded as given and never fetched.",
          "A build is --mode production or --mode exploration. An exploration build can never be released: release refuses it (exploration_not_releasable), and refuses a build whose handoff or rewrite is not on the ledger.",
          "reaction records how a build reads, in the person's exact words, never a summary, typed or relayed. It is its own record, apart from feel: it answers the build, moves no draft loop and runs no extractor. --verbatim-file <path> takes their words when they do not fit a flag.",
          "release records where a production build was put and how visible it is there; putting it there, and changing it, stays the person's and the producer's work.",
        ],
        skill: "production",
      },
    ],
  },
  {
    title: "The staged path (optional modules, one stage at a time)",
    commands: [
      {
        name: "run",
        summary: "build the next role's work packet and hand it to hc",
        usage: [
          "bungo run <stage> --story <id> [--role <role>] [--with <axis>=<skill>]... [--dry-run]",
        ],
        notes: [
          "Stages: topic, outline, copy, script, social, ready, published, learned.",
          "Returns once the agent is seen at work; exit 3 means in progress.",
        ],
      },
      {
        name: "collect",
        summary: "pick a run up again: check what the agent wrote, hold it if valid",
        usage: ["bungo collect --run <id> [--offline]", "bungo resume --run <id> [--offline]"],
        notes: [],
      },
      {
        name: "resume",
        summary: "the same as collect",
        usage: ["bungo resume --run <id> [--offline]"],
        notes: [],
      },
      {
        name: "adopt",
        summary: "write a held result to the ledger, if its gates hold now",
        usage: ["bungo adopt --run <id> --expect <revision>"],
        notes: [],
      },
      {
        name: "approve",
        summary: "the person's decision for a gate of the staged path",
        usage: [
          `bungo approve --story <id> --gate <gate> ${RELAY} --verbatim "<their words>"`,
          `bungo approve --story <id> --gate <gate> ${RELAY} --verbatim-file <path>`,
          "bungo approve --story <id> --gate <gate>   (the person, at a terminal)",
        ],
        notes: [
          "Relayed words are the person's exact words, never a summary. The approval is bound to the stage as it stands now.",
        ],
      },
    ],
  },
];

export const COMMANDS: readonly CommandHelp[] = COMMAND_GROUPS.flatMap((group) => group.commands);

export function commandHelp(name: string): CommandHelp | undefined {
  return COMMANDS.find((command) => command.name === name);
}

const OPTIONS = [
  ["--project <dir>", "project root (default: found from the current directory)"],
  ["--json", "print one JSON document on stdout"],
  ["-h, --help", "this map; after a command, its exact arguments"],
  ["-V, --version", "version"],
] as const;

const EXAMPLES = [
  "bungo next --story ep-12",
  "bungo draft --story ep-12",
  "bungo round --story ep-12 --json",
  'bungo feel --story ep-12 --relayed-from chat --verbatim "<their exact words>"',
  'bungo accept --story ep-12 --variant v2 --relayed-from chat --verbatim "<their exact words>"',
];

function column(left: string, right: string, width = 30): string {
  // A name as long as the column still gets one space before its text.
  return `  ${left.padEnd(width)}${left.length >= width ? " " : ""}${right}`;
}

/** The block every help text ends with: where an agent reads the rest. */
export function agentBlock(): string[] {
  return [
    "For coding agents:",
    column("bungo --skill", "Read the bundled SKILL.md and discover project procedures"),
    column(
      "bungo --skill <name>",
      `Read one procedure: ${PROCEDURES.map((doc) => doc.name).join(", ")}`,
    ),
    column(
      "bungo --skill --ref <name>",
      `Read a reference: ${REFERENCES.map((doc) => doc.name).join(", ")}`,
    ),
  ];
}

/** `bungo --help`: the command map. */
export function renderHelp(version: string): string {
  const lines = [
    `bungo ${version} — writes copy with agents: one command drafts a round, the person says how it reads`,
    "",
    "Usage: bungo <command> [options]",
    "       bungo <command> --help    exact arguments of one command",
    "",
  ];
  for (const group of COMMAND_GROUPS) {
    lines.push(`${group.title}:`);
    for (const command of group.commands) lines.push(column(command.name, command.summary, 12));
    lines.push("");
  }
  lines.push("Options:");
  for (const [flag, what] of OPTIONS) lines.push(column(flag, what, 18));
  lines.push("", "Examples:");
  for (const example of EXAMPLES) lines.push(`  ${example}`);
  lines.push(
    "",
    "Exit codes: 0 ok · 1 a check failed · 2 bad arguments or settings · 3 waiting on a person, a run or evidence · 4 conflict",
    "",
    ...agentBlock(),
    "",
  );
  return lines.join("\n");
}

/** `bungo <command> --help`: the exact arguments of one command. */
export function renderCommandHelp(command: CommandHelp): string {
  const lines = [`bungo ${command.name} — ${command.summary}`, "", "Usage:"];
  for (const usage of command.usage) lines.push(`  ${usage}`);
  lines.push("", "Every form also takes --project <dir> and --json.");
  if (command.notes.length > 0) lines.push("", ...command.notes);
  const block = agentBlock();
  lines.push(
    "",
    block[0] as string,
    ...(command.skill !== undefined
      ? [column(`bungo --skill ${command.skill}`, "Read the procedure for this command")]
      : []),
    ...block.slice(1),
    "",
  );
  return lines.join("\n");
}

/** The main skill with nothing added: it lists its own procedures and references. */
export function listing(): string[] {
  return [
    "Procedures:",
    ...PROCEDURES.map((doc) => column(doc.name, doc.summary, 12)),
    "References:",
    ...REFERENCES.map((doc) => column(doc.name, doc.summary, 12)),
  ];
}
