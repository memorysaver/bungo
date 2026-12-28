# Principle convergence after the person's words (D-59, accepted; released in 0.21.0)

## Problem

Feedback converges into principles today only when someone remembers
to run it. Compounding counts reactions since the last principles
update and, with `compounding.reactions_before_update` set, says an
update is due; `setup assist principles` then proposes edits and the
person confirms each one. In real use (GlitchonautTV, 2026-12-14/15)
four rounds of feedback — colloquial flow, no recap, role-not-name,
plain NASA wording — each landed as a per-episode direction, and the
next episode repeated the mistake, because nothing triggered
convergence at iterate time and nothing checked the new requirement
against the principles already on record. Worse, the root cause was
inside the principles file itself: a solar-series NASA-wording
section claiming channel-wide scope was instructing every writer to
produce the legal tone the person kept rejecting. A convergence step
that only adds principles would have layered new rules over a
contradicting old one.

The owner asked for three things (2026-12-15, relayed): convergence
triggered automatically on every iterate; a logical-conflict check
of the person's requirements before converging, with conflicts
discussed with the person first; and a one-by-one audit of the
project-level principles for coherence and consistency.

## Decision (accepted)

Status: accepted by the owner on 2026-12-15, together with the answers to
the three open questions (see "The owner's answers" below), and
released in 0.21.0. Where the answers changed the
proposal, the text below says so.

### 1. The steps that add the person's words offer convergence; nothing converges itself

The proposal offered convergence after every iterate: any step that
records the person's words about a piece or produces the next version
from them (`feel`, `direction --decided-by person`, `draft`, `rewrite
--from-rewrite`, `accept`). The owner narrowed that (answer 1): the offer
follows only the steps that add the person's words, `feel` (in every
form: a round, a rewrite, a series bible, a held run, relayed or typed)
and `direction --decided-by person`. `draft`, `rewrite` and `accept` add
none and print no offer; `draft` keeps its count line as before.
After `feel` or the person's `direction` completes, bungo checks whether
convergence is pending: person-words on record that no recorded principles update
has answered yet. That is the same rule compounding counts by today:
an entry stays counted until a principles update the person answered
in `setup principles` names it, and an update is recorded when they
answer, even when they keep no edit. A proposal that fails review,
or is never answered, answers nothing, so its words stay pending.

With per-edit review verdicts (section 2) the update answers less
than it does today. Today it answers every entry handed to the
proposal. Under this design it does not answer an entry that only
failed edits rest on, because the person never saw those edits, so
that entry stays pending. The entries behind the edits they answered,
and those the proposal named in no edit, are answered as today. The
failed edits and their findings go to the next `principles` task, the
way a proposal whose whole verdict is `fail` does today. That is new
work: today the host hands on only proposals that failed as a whole.

The person-words that count are the ones the `principles` task can
rest an edit on:

- the voice log's `reaction` entries and the rationale and rhetoric
  points a person confirmed from them, which `setup assist
  principles` takes today;
- the person's directions (`direction --decided-by person`, typed or
  relayed). This is new work. Today a direction is stored as story
  material of the kind `direction`, never enters the voice log, and
  is not handed to the `principles` task, which with no new reaction
  or point refuses with `no_reactions`. The case that prompted this
  design landed exactly that way. Under this design the `principles`
  task takes the person's directions as inputs, each with its own ref
  that an edit's `because` can name. The ref is the story id and the
  material name; the digest is kept with it as an integrity check.
  The ref is by name because a story can hold the person's direction
  and an agent's with the same text, and so the same digest. A
  recorded update answers directions as it answers reactions. An
  agent's direction is never an input (D-58);
- the person's recorded decisions on audit findings (section 3). This
  is new work, and each decision has its own ref.

The person's decisions on principle conflicts are not inputs: the
proposal that raised the conflict resumes after the decision, and its
edits keep their own `because` (section 2).

The voice log's `choice` and `feedback` entries stay outside, as
today. If any person-words are pending, the step's own output names
them in one line with the command, the way `draft` and `feel`
already name a due update and `setup status` reports the count.
`next` names it too. That part is new: `next` prints no compounding
line today. The trigger is the offer, never the write: convergence
still runs through `setup assist principles` (the writer proposes
edits that rest on named entries), `principles-review` (an
independent check) and `setup principles`, where the person keeps or
drops each edit in their own words. Rewording an edit there is new
work: today `setup principles` refuses `--edit-text` with
`invalid_edit`, the terminal prompt is yes or no, and the
`--edit-text` that D-21 designs for this command is not built. Rule
10 stands: agents never write `story-rules/`, and the host writes
only confirmed edits. No threshold is added (rule 13): pending means
"words exist that no recorded principles update has answered", not a
count.

A project may switch the offer off in its layers
(`compounding.offer_on_iterate: false`); the count and the manual
command remain. This needs a schema change. Today a `compounding`
block must hold `reactions_before_update` and nothing else
(`invalid_layer`). The layer check changes so that either key may
stand alone or both together, and a project that sets no threshold
can still switch the offer off.

Timing builds on the house-rules boundary that accepted D-21 decided
for viewpoints. There a proposal may be drafted at any time, but it
is offered for confirmation only between pieces: right after
`accept`, or on a story with no round yet. Inside a piece, `next`
only says that a proposal is drafted. This design keeps two things
apart:

- the pending notice, which follows `feel` and the person's
  `direction` (answer 1), inside a piece too. It only says that
  convergence is pending and names the command;
- the request to confirm edits (the keep/drop list of `setup
  principles`). It is offered between pieces, as in D-21.

One departure from D-21 is stated openly here. It applies to feedback,
not to viewpoints, whose D-21 rule is unchanged, and only a marked
direction of the person's (below) triggers it. When the person
themself asks, in a direction, for the rule itself to change and not
only this piece, the request may come inside the piece. The proposal
it offers may also hold edits that rest on pending reactions, since
the `principles` task takes every pending entry. The offer first
names the conflict check below and waits for their word.

The trigger has to be observable, and no agent judges that feedback
raises a principle. It is a mark recorded with the person's words,
which is new work. `direction --decided-by person` takes a
`--house-rule` mark; `feel` does not, because a request to change a
rule is an instruction, and instructions go in `direction` (D-58). At
a terminal the person sets the mark. Relayed, the agent gives it only
together with the person's own words that ask for the rule to change,
in `--verbatim`. Giving an already recorded direction again with the
mark adds the mark; today a repeated direction is answered "Nothing
new". Without the mark, the between-pieces rule holds. As today, the person can run `setup
principles` at any time.

### 2. Conflict check before convergence, discussed first

The `principles` assist packet already carries every locked
principles-axis skill in full, whatever layer composes it. What it
gains is the layer or genre that composes each skill (project,
brand, genre, series, story), which the `scope` check below needs.
Each proposed edit declares, in the proposal schema:

- `because`: the person-words entries it rests on (as today, with
  the person's directions added as inputs, section 1);
- `conflicts` (new): every existing principle passage the edit
  contradicts, narrows, widens or rescopes. Each entry gives the
  `skill` that holds the passage, the passage `quote`d exactly, and
  the `kind` of conflict (`contradicts`, `narrows`, `widens`,
  `rescopes`, `duplicates`). An edit with no conflict gives an
  explicit empty list. A `duplicates` conflict is settled without
  discussion (answer 2): it is noted beside the edit, which the person
  still keeps or drops in the normal list. The four other kinds all
  change what a passage asks, so they go to the person first. For a `contradicts`, `narrows`, `widens` or
  `rescopes` conflict, keeping the edit has to change the quoted
  passage. Either the edit
  is a `replace` or `remove` in the same `skill` whose `find` contains
  the quote, or the conflict names another edit of the proposal that
  does (`edit`), and the two are kept or dropped together. Linked
  edits also share the review's outcome: if either fails, neither is
  offered and both count as failed. Neither can be reworded in the
  resumed list. The host
  checks this at collection. Without it, both contradicting passages
  could stay in the files after the person chose the new one;
- `scope` (new): where the principle claims to hold (project, brand,
  genre, series, story), so a series-specific rule cannot silently
  claim project scope. That is the failure behind the NASA-wording
  bug.

The checks are split as rule 16 requires. The host looks up every
`conflicts[].quote` word for word in the skill it names, as it looks
up `find` today, and a quote it cannot find rejects the proposal
when it is collected, before any review. `principles-review` judges
what a lookup cannot: whether an edit has a real conflict it did not
declare, and whether a declared kind is right. That changes the
review in two ways, both new work:

- Today the review is told to check that an edit does not contradict
  another principle or the voice, and it fails the whole proposal
  when one does. Under this design a declared
  conflict no longer fails review, because it is what the person is
  asked about. An undeclared real conflict still fails.
- Today the review gives one verdict for the whole proposal, and on
  a fail `setup principles` shows none of the edits, only the review's
  findings. Here the review gives a
  verdict per edit. An edit that fails is not offered and its
  findings are shown; the edits that pass are still offered. Per-edit
  verdicts are chosen so that a single edit can be held back on its
  own while the rest of the proposal still reaches the person.

When a declared conflict other than a duplicate exists, the proposal
is not presented as a keep/drop list. bungo presents the conflict first: the old passage,
the new requirement and the person's words behind each. Convergence
waits until the person has discussed it and their words about it are
recorded. Their keep/drop pick on the resumed list then decides which
one stands.

`setup decide` cannot do that today. It decides only the flags of the
voice check, each a pair of a voice sentence and a sentence of
another skill, and its `--supersede` revises the person's earlier
decision about such a flag (D-25), not an old principle passage.
This design extends `setup decide` with a second kind of flag, a
principle conflict:

- Identity: the digest of the skill id, the quoted passage and the
  edit's new text (for a `remove`, which has no text: its change type
  and `find`), so the identity changes when either wording does, as a
  voice-check flag's does.
- Where it comes from: a collected proposal is frozen in its run, in
  the run store under the project's state dir, not under the setup
  dir. When the proposal's review is collected, the host copies the
  conflicts declared by the edits that passed review into a new record
  under the setup dir. A duplicate is copied too, marked as settled
  without discussion, so the list can show it beside its edit; it is
  never a question for `setup decide`. Until then the edits are shown to nobody, as
  today. (Voice-check flags are recorded at collection because the
  voice check is itself a review.) That record is what
  `setup decide` looks a conflict flag up in.
- Where the decision goes: a new decisions file beside
  `voice-check-decisions.json` and not inside it, with the person's
  words and source, typed or relayed (rule 4). The two must stay
  apart because the host reads every current decision in
  `voice-check-decisions.json` as voice-log material, and a conflict
  decision is not that.

`--supersede` keeps its D-25 meaning: it revises the person's earlier
decision on that flag.

What happens after the decision: the same frozen proposal resumes.
This path is chosen over a new proposal because the flag's identity
stays valid and no new kind of input is needed:

- `setup principles` holds back the proposal's keep/drop list until
  every conflict declared by an edit that passed review, other than a
  duplicate, has a current decision.
- Then the list is offered with each conflicted edit shown next to
  its conflict and the person's decision. The edits keep their
  original `because`.
- Keeping the edit means the new requirement replaces or rescopes the
  old passage, as declared. Dropping it means the old passage stands,
  and the edit is withdrawn.
- Which stands is the person's pick, by content, as every keep/drop
  is (rule 4, D-14). bungo does not read it out of the decision's
  words.
- A decided flag is not raised again (`flag_decided`, as in D-25).
- In the resumed list a conflicted edit can only be kept or dropped,
  not reworded (section 1), because a reworded text would be covered
  by neither the review nor the decision.
- If the person wants a third wording, their own feedback says so.
  It is an input like any other and leads to a new proposal. That
  proposal's conflict with the same passage is a new question,
  because its new text differs.

An agent never resolves a conflict between two of the person's
requirements by choosing.

### 3. Project principles audit, one by one

`bungo setup assist principles-audit` (new assist task) hands a
reviewer, never the writer of the last proposal, every
principles-axis skill in scope plus the goal and the layers that
compose them. It asks for a verdict on each principle:

- coherent as scoped;
- scope too wide or too narrow;
- contradicts another named principle (quoted);
- duplicates another;
- rests on no person-words on record;
- stale (the material it governs no longer exists).

A section rests on no person-words: the principle is kept, and it is
not a candidate for removal (answer 3). bungo asks the person about it
at the next cycle: the next convergence offer names it as a question.
If the person agrees with the principle as it stands, their agreement,
in their own words (typed, or relayed with `--relayed-from` and
`--verbatim`), is recorded as that principle's person-words basis, and
a later audit, which is shown that basis, no longer reports it. If they
do not agree, their words are a decision on the finding like any other.

The host checks coverage mechanically, as with fluency transitions
and camera seams: one verdict per principle section and every quote
found verbatim, or the audit is rejected. The audit is a proposal
like any other and itself writes nothing.

A finding becomes a candidate edit only through the same assist →
review → person-confirm path. A finding rests on no reaction, so
this path needs new work. Today every edit's `because` must name at
least one handed-out voice-log entry, and the `principles` task
refuses to start without a new reaction or point.

Under this design, the person's recorded decision on a finding
becomes the entry an edit rests on. bungo shows the finding, and the
person says in their own words what should happen to that principle.
That decision is recorded by the extended `setup decide` (section
2), as a third kind of flag, with its own record and decisions file
under the setup dir.

The flag's identity depends on wording, not on the run: the digest of the skill
id, the quoted section and the verdict kind, plus the other quoted
passage for a contradiction or a duplicate. A scope verdict also
includes the layers that compose the skill, so a new layer composing
it raises the finding again. The audit run that raised
it is kept as provenance, so the next audit does not raise a finding
the person already decided (`flag_decided`, and `--supersede` to
revise, as in D-25).

The decision is then handed to the `principles` task as an input with
its own ref (section 1), and the task may start when such a decision
is pending even if no new reaction is. A finding the person has not
decided on never reaches a proposal.

`setup status` names when the last audit ran and whether principles
changed since; it does not schedule audits (no new threshold, rule
13). The natural moments are after a convergence that declared a
conflict, and when a new series or genre layer starts composing an
old principles skill.

## Worked example (the case that prompted this)

GlitchonautTV, 2026-12-15. The iterate feedback, paraphrased here and
not quoted: viewers will not remember who the people named in the
episode are, and the NASA wording should be plain. Under this design,
the step that recorded it (`feel`, or `direction --decided-by
person`) would have named pending convergence. The assist packet
would have carried the existing NASA-wording section and the layer
that composes it. The plain-words edit, a `replace` whose `find`
holds that section's sentence, would have declared
`conflicts: [{skill: <the project's principle skill>, kind: rescopes,
quote: "[invented] NASA is always given its formal wording, in every
episode."}]`; that quote is an invented stand-in for the section's
real sentence. The host would have found the real quote in the
skill. The person would have been shown that conflict and given their
words on it before any keep/drop list, and the same proposal would then have
resumed. An audit would have flagged the colour-discipline section as
scope-too-wide (solar series content in a project file) in the same
pass. All four were in fact found by hand; the design makes the
finding structural.

## Amended by D-107 (2026-12-28)

Accepting a piece now takes the pending words to a reviewed proposal by
itself, and what the person says on accepting counts. This replaces answer 1
below where it says that `accept` prints no offer. What a person decides, and
that only their keep changes a principle, is as before. See
`converge-on-accept.md`.

## Non-goals

- No automatic writing of principles, ever. The trigger is an
  offer; confirmation stays the person's, in their words.
- No scoring of principles, no coherence metric, no threshold for
  when an audit is "due" beyond changed-since-last-audit.
- No new model routing: assist tasks use the existing setup routes;
  without a route, bungo reports pending convergence and dispatches
  nothing (rule 9).
- Feel and direction semantics unchanged (D-58): only the person's
  words rest a principle; an agent's direction may propose, never
  rest.

## The owner's answers (2026-12-15)

The three open questions of the proposal are decided. The owner's
answers, paraphrased:

1. Offer on every iterate, or only on `feel` and the person's
   `direction`? **Only after `feel` and the person's `direction`**, the
   steps that add the person's words. Not after `draft`, `rewrite` or
   `accept`. Section 1 says so.
2. Should a declared `duplicates` conflict also block for discussion?
   **No.** A duplicate is handled without discussion; contradictions
   and changes are discussed with the person before keep or drop.
   Reading used: `duplicates` is settled automatically, and
   `contradicts`, `narrows`, `widens` and `rescopes` all go to the
   person first, because narrowing, widening and rescoping are all
   changes of what a passage covers. "Settled automatically" is built
   as: the host records the duplicate with the conflicts, marked as
   settled without discussion; it is never a question for `setup
   decide` and never holds the list back; the edit that declares it is
   shown with the duplicate noted beside it, and the person still keeps
   or drops that edit. Nothing reaches `story-rules/` without the
   person's keep.
3. Audit verdict "rests on no person-words": report only, or a removal
   candidate? **Neither removal nor silence.** The principle is kept.
   The person is asked about it at the next cycle; if they agree, their
   agreement, in their own words through the normal relayed-words path,
   becomes that principle's person-words basis, so a later audit no
   longer reports it.

## As built (0.21.0)

- `compounding.offer_on_iterate` (true or false) in any rules layer;
  either key of `compounding` may stand alone (`offerOnIterate`,
  `src/core/compose.ts`).
- Pending words and the offer: `pendingConvergence`, `offerLines` in
  `src/core/convergence.ts`; printed by every form of `feel` and by
  `direction --decided-by person`, named by `next`
  (`principles_convergence` in `--json`) and `setup status`.
- `bungo direction --decided-by person --house-rule`: the mark is kept
  on the direction (`house_rule`, with the source of the words); given
  again with the mark, it is added to the direction on record, and a
  direction an update already answered is pending again; an agent's
  direction is refused (`house_rule_person_only`). The mark lifts the
  between-pieces boundary only on its own story and only for a proposal
  made from that direction after the mark.
- `bungo accept` prints no offer; `next` after it offers a waiting
  proposal, and the main skill says to run it.
- The keep/drop list is held back by the conflicts derived from the
  reviewed proposal itself; the copy in the setup dir is for the person
  and `setup decide`. A proposal whose principle skills or person-words
  changed since is stale (`principles_changed`,
  `principles_inputs_changed`) and a new one is offered; its conflicts
  are not raised. A proposal the person answered closes older ones. An
  update records when its proposal was made (`proposed_at`), so a
  house-rule mark added while that proposal waited stays pending.
- The `principles` task takes `person-directions.json` (ref
  `direction/<story>/<material name>`), `audit-decisions.json` (ref
  `audit/<decision id>`) and `principles-scope.json` (the layer or genre
  that composes each skill); every edit declares `conflicts` and
  `scope`, checked at collection (`validatePrinciplesProposal`).
- `principles-review` gives `edits: [{id, verdict}]`; linked edits share
  the outcome (`editOutcomes`, `linkedGroups`); held-back edits go to
  the next proposal with their findings, and an update records
  `held_back` and answers only the words the shown edits, or no edit,
  rested on.
- Conflict flags in `story-rules/setup/principle-conflicts.json`,
  decisions in `principle-conflict-decisions.json`; `setup principles`
  refuses with `conflicts_undecided` until each is decided; a conflicted
  or linked edit can only be kept or dropped (`edit_locked`,
  `linked_edits_split`).
- `setup principles --edit-text "<the edit's text>=<their wording>"`, and
  `[e]` at a terminal: the edit is stored with `edited` and
  `proposed_text`, and the person's wording is what the host writes.
- `bungo setup assist principles-audit`: findings in
  `principles-audit.json`, decisions in
  `principles-audit-decisions.json`; `setup decide --agree` records
  agreement with a principle that rests on no person-words as its
  basis.
- Tests: `tests/core/convergence.test.ts`,
  `tests/host/convergence.test.ts`, with the existing compounding,
  feedback and relayed-setup tests moved to the new schema.
