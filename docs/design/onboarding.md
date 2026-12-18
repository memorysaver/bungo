# A new project, from nothing to a first round (D-102)

Status: accepted and implemented for 0.24.2, not released. Decision D-102,
change C-63, story S-32; from issue 83, a test of 0.24.1 on a new repository.

## What was found

Someone starts a project with `bungo init --brand <brand>`, records the
project's goal, asks `bungo next` what comes next and runs `bungo draft
--dry-run`. In 0.24.1 the four commands did not agree.

| Step                                    | 0.24.1                                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bungo next` before or right after init | Exit 2, `--story is required`, also with one story or none                                                                                       |
| The order of setup                      | `init` printed routes, cap, skills, genres, then the goal; `next` asked for the goal first                                                       |
| Which goal                              | `next` offered `bungo goal --story` first and `bungo setup goal` second; `recommended` and `next_action.command` named two forms of the first    |
| After `bungo setup goal`                | It and `next` both said `bungo draft`, which then refused for a placeholder route                                                                |
| `next --json` after `bungo setup goal`  | `draft.goal` was `project-default` and `recommended` a draft, while `goal-confirmed` was unsatisfied and `next_action` asked the three questions |
| `bungo setup goal` with four of five    | Exit 2 and nothing kept; the question on the language did not say what a language is                                                             |
| `story-rules/skills-lock.json`          | Not there until `bungo lock`                                                                                                                     |

## What is decided

**One order.** A first round needs four things, and they are filled in in
one order: the goal, the routes, the round cap, the topic or material. The
goal is first because it is the one thing only the person can give and the
one a command records; `init` already asked for it first where a person
sits at the terminal. `bungo init` prints its steps in that order, then
what is optional (skills and `bungo lock`, genres), then the round. Each of
the four is worded once in the code (`ROUND_NEEDS`), so `bungo next` and
`bungo setup goal` name what is still missing in the words `init` printed.

`bungo draft` refuses in an order of its own, as before (routes, cap, goal,
topic): it stops at the first, `next` lists all, and nobody who follows
`next` meets a refusal.

**A round is recommended only when it can be written.** When a round is
what comes next, `next` asks what `bungo draft` would refuse for. The four
above are looked up one by one, so all that are missing are listed at once;
with none missing, the round is assembled as `draft --dry-run` assembles
it, and what that refuses for (a lock that drifted, an agent with no
adapter) is the one blocker, in draft's own words. In `--json` this is
`draft.runnable` and `draft.blockers`, each with an id (`goal`, `routes`,
`round_cap`, `fill_cap`, `topic`, `other`), the code `draft` refuses with,
its message and, where a command gives it, the command. `recommended` is
the first blocker's command, or null where the thing is written into a
rules layer: there is no command for a route or a cap, because bungo names
no model and no number. The text lists them numbered, then `Then: bungo
draft …`, then `Next:` with the first. `bungo setup goal` ends the same way
for the project's only story; with several stories it names `bungo next
--story <id>`.

**The project's goal first, and it is a goal.** Where neither the piece nor
the project has a goal, `next` asks for the project's: `recommended` and
`next_action.command` are both `bungo setup goal`, the text says the same,
and the command for this piece alone is the second line and
`next_action.alternative`. And the project's goal confirms the staged
path's `goal-confirmed` gate for a piece that has no goal of its own, as a
draft round already takes it. A piece's own goal still takes its
place, and work built on the other goal is then stale, as with any change
of goal.

This corrects D-58 (review 1), which kept that gate asking each piece for
its own goal and only stopped `next` from printing the ask where the staged
path was not set up. That left one fact told two ways in one answer of
`next --json`. The gate is now read in one place (`goalOf` in
`src/core/next.ts`) by `next`, `run`, `collect`, `adopt` and `approve`
alike.

**`next` without a story.** With one story it takes it and says so
(`story_from: only-story`). With several it exits 2 as before and lists
them. Where no project is laid out, or the project has no story, it exits 0
and names the command that starts one: asking where things stand is how one
starts, and is no error.

**A goal's answers are kept.** `bungo setup goal` relayed with an answer
missing still records no goal (`goal_incomplete`, exit 2): a goal with a
hole is none. But what was given is kept word for word in
`story-rules/setup/goal-partial.json`, the refusal names every missing
answer and the form that relays only those, and `bungo setup status` shows
it waiting. The rest completes the goal (`kept_partial` on the record says
which answers came from the earlier relay, with its source), and the file
goes. An answer said again replaces the kept one. Nothing reads the partial
file as a goal. The question on the language says what one is: a locale
code or the language's name (`en-US`, `zh-TW`, `English`, `繁體中文`). It is
a guide: the words are kept as given and none is refused.

**The lock from the start.** `bungo init` writes
`story-rules/skills-lock.json` for a new project, through the code `bungo
lock` uses, for the skills on disk: none. `bungo lock` is still the only
command that changes it.

## What this costs

- `recommended` is null in one more case: a round that waits for a route or
  a cap. A reader that took null for "nothing to do" has to read
  `draft.runnable`. The help and the skill say so.
- `next` assembles a dry run where a round comes next and nothing of the
  four is missing. It reads only; it takes as long as `draft --dry-run`.
- On a staged path that is set up, a project with a default goal no longer
  stops each piece at `goal-confirmed`. Who wants a piece to have its own
  goal records it with `bungo goal --story <id>`; nothing asks for it.
- A refusal now writes a file. It is the one refusal that does, it says so,
  and the file is no state anything else reads.
- `bungo draft` and `next` name what is missing in different orders, as
  said above.

## Scenarios

In change C-63 (`project-ledger/changes/C-63/specs/onboarding/spec.md`):
next-no-project, next-only-story, next-several-stories, next-no-story,
one-order, project-goal-first, goal-recorded-at-init, draft-not-recommended,
blockers-leave-one-by-one, other-blocker, project-goal-confirms-gate,
own-goal-takes-its-place, language-format, partial-kept, partial-completed,
partial-replaced, partial-at-terminal, lock-at-init, lock-kept.
