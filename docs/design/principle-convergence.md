# Principle convergence on every iterate (D-59, proposed)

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

## Decision (proposed)

### 1. Every iterate offers convergence; nothing converges itself

An iterate is any step that records the person's words about a piece
or produces the next version from them: `feel`, `direction
--decided-by person`, `draft`, `rewrite --from-rewrite`, `accept`.
After such a step completes, bungo checks whether convergence is
pending: person-words on record (feel, person direction, voice-log
entries) not yet considered by a principles proposal. If any exist,
`next` and the step's own output name it — one line, with the
command — the way compounding already names a due update. The
trigger is the offer, never the write: convergence still runs
through `setup assist principles` (writer proposes edits resting on
named entries), `principles-review` (independent check), and
`setup principles` (the person keeps, rewords or drops each edit in
their own words). Rule 10 stands: agents never write `story-rules/`;
the host writes only confirmed edits. No threshold is added (rule
13): pending means "words exist that no proposal has considered",
not a count. A project may switch the offer off in its layers
(`compounding.offer_on_iterate: false`); the count and the manual
command remain.

Timing follows the house-rules boundary already decided for
viewpoints: a proposal may be drafted any time, but it is offered
for confirmation between pieces, not in the same breath as reacting
to a draft — except when the person themself raises the principle
in their feedback, which is exactly the iterate case: then the
offer names the conflict check below and waits for their word.

### 2. Conflict check before convergence, discussed first

The `principles` assist packet gains the full current text of every
principles-axis skill in scope (project, brand, genre, series
layers), not only the passages an edit would replace. Each proposed
edit must declare, in the proposal schema:

- `rests_on`: the named person-words entries (as today);
- `conflicts`: every existing principle passage the edit contradicts,
  narrows, widens or rescopes, quoted exactly, with the kind of
  conflict (`contradicts`, `narrows`, `widens`, `rescopes`,
  `duplicates`) — or an explicit empty list;
- `scope`: where the principle claims to hold (project, brand,
  genre, series, story), so a series-specific rule cannot silently
  claim project scope, the failure that caused the NASA-wording bug.

`principles-review` checks the declaration the way it checks
recurrence today: an edit whose real conflict is undeclared, or
whose quoted passage is not found verbatim in the skill, is
rejected and not offered. When a declared conflict exists, the
proposal is not presented as a keep/drop list; bungo presents the
conflict first — old passage, new requirement, the person's words
behind each — and convergence waits until the person decides which
stands, in their own words (the existing `setup decide` machinery
for contradictions, `--supersede` when the new words replace the
old). Only then are the edits offered. An agent never resolves a
conflict between two of the person's requirements by choosing.

### 3. Project principles audit, one by one

`bungo setup assist principles-audit` (new assist task) hands a
reviewer — never the writer of the last proposal — every
principles-axis skill in scope plus the goal and the layers that
compose them, and asks for a per-principle verdict: coherent as
scoped; scope too wide or too narrow; contradicts another named
principle (quoted); duplicates another; rests on no person-words on
record; or stale (the material it governs no longer exists). The
host checks coverage mechanically, as with fluency transitions and
camera seams: one verdict per principle section, every quote found
verbatim, or the audit is rejected. The audit is a proposal like
any other: findings become candidate edits only through the same
assist → review → person-confirm path, and the audit itself writes
nothing. `setup status` names when the last audit ran and whether
principles changed since; it does not schedule audits (no new
threshold, rule 13). The natural moments are after a convergence
that declared a conflict, and when a new series or genre layer
starts composing an old principles skill.

## Worked example (the case that prompted this)

GlitchonautTV, 2026-12-15. Iterate feedback: "觀眾記不記得
Mueller Bermudez 這些人是誰" and the plain NASA wording. Under
this design, the `feel` step would have named pending convergence;
the assist packet would have carried the existing NASA-wording
section; the plain-words edit would have declared `conflicts:
[{kind: rescopes, quote: "Any mention of NASA, in any episode, is
worded that way."}]`; the person would have been shown that
conflict before any keep/drop list; and an audit would have flagged
the colour-discipline section as scope-too-wide (solar series
content in a project file) in the same pass. All four were in fact
found by hand; the design makes the finding structural.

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

## Open questions for the owner

1. Offer on every iterate, or only on `feel` / person `direction`
   (the steps that add person-words)? Draft/rewrite add none, so
   they would only re-name an already-pending offer.
2. Should a declared `duplicates` conflict also block for
   discussion, or only `contradicts` / `rescopes`?
3. Audit verdict `rests on no person-words`: report only, or
   candidate for removal through the normal confirm path?
