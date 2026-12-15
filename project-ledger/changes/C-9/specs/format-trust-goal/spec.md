## ADDED Requirements

### Requirement: A copy format is a series layer with route skills
A copy format SHALL be rules and not code: nothing in `src/` knows a page, a cover or a card. In `examples/indiehack-in` the carousel of teaching cards SHALL be the series layer `social-carousel`, which removes the copy stage's route skills the format does not use, each with a reason, adds `ih/carousel-cards` for the writer and `ih/carousel-cards` and `ih/carousel-review-axes` for the reviewer on `stages.copy.roles`, and names the genre `social-carousel`. A story SHALL pick it with `bungo story add --series social-carousel`; the brand layer is not touched and other stories keep the routes the shared layer composes.

#### Scenario: carousel-story-composes-carousel-routes
- **GIVEN** the example story `password-out-of-chat`, added with the `social-carousel` series
- **WHEN** the copy stage's skills are composed for the writer and the reviewer
- **THEN** the writer has `ih/carousel-cards` and not `ih/carousel-review-axes`, the reviewer has both, neither has `ih/question-title` or `ih/youtube-ops`, and the story's genre resolves to `social-carousel`

#### Scenario: other-story-keeps-its-routes
- **GIVEN** the example story `newsletter-handoff`, which does not use the series
- **WHEN** the copy stage's skills are composed for the writer and the reviewer
- **THEN** both keep `ih/question-title` and `ih/youtube-ops` and neither has a carousel route skill

### Requirement: The page contract is advice and bars, not a host check
The writer's route skill SHALL hold the page contract: a cover, 3 to 8 teaching pages and an ending; per page the lines `Page n / role`, a headline of at most 14 characters, a body of at most 40 and an image line that says what the image shows; pages separated by one blank line, so a reviewer names a page as it names a paragraph. The reviewer's bars SHALL be in the second route skill. The host SHALL NOT count pages or characters.

#### Scenario: page-named-like-a-paragraph
- **GIVEN** a carousel variant whose pages are separated by one blank line
- **WHEN** a reviewer names a page in a note
- **THEN** the host looks the named page up as it looks up a cited paragraph, with no page-specific code

### Requirement: The confirmed voice is composed project-wide
Because `bungo setup voice` confirms one voice for the project, `examples/indiehack-in` SHALL compose `ih/voice` on the style axis in its shared layer for `copy`, `script` and `social`, not only in its brand layer.

#### Scenario: story-without-brand-has-the-voice
- **GIVEN** an example story with no brand and no series
- **WHEN** the copy stage's skills are composed for the writer and the reviewer
- **THEN** both include `ih/voice`, so no `voice_not_composed` warning is given

### Requirement: The host answers a declared folder-trust dialog only in its own run dir
The claude and agy adapters SHALL declare their CLI's folder-trust dialog (its text, the trust option `Yes, I trust this folder`, its cursor and the keys that move and choose). The host SHALL answer that dialog only in a terminal labelled with this run's id, which it started in a run dir it made: it moves the cursor and looks again until the trust option is shown selected, and only then presses enter, so no key is pressed blind. The codex adapter declares no dialog.

#### Scenario: cursor-moved-before-choosing
- **GIVEN** a claude step whose terminal shows the folder-trust dialog with the cursor on another option
- **WHEN** the host checks that the agent started
- **THEN** it presses down and looks again, and presses enter only once the cursor is on `Yes, I trust this folder`

#### Scenario: dialog-in-another-terminal-not-answered
- **GIVEN** a folder-trust dialog in a terminal that does not carry this run's label
- **WHEN** the host checks that the agent started
- **THEN** it presses no key and ends the start check with the dialog's text as the prompt

### Requirement: A dialog with no safe answer ends the run at once
A known folder-trust or permission dialog that the host has no safe answer for, one that stays open after it was answered, or one whose cursor does not reach the trust option, SHALL end the run at once instead of after the start timeout, with the code `agent_trust_prompt` (exit 1). The message and `error.details` SHALL carry the agent kind, the dialog's text and the screen (`agent`, `prompt`, `screen`); the run record SHALL keep the dialog's text as `start_prompt`; `bungo run` and `bungo setup assist` SHALL report it as `failure: "agent_trust_prompt"`.

#### Scenario: unknown-dialog-ends-the-run
- **GIVEN** an agent whose screen shows a permission dialog its adapter does not declare
- **WHEN** the host checks that the agent started
- **THEN** the step fails at once with `agent_trust_prompt`, exit 1, and `error.details` holds `agent`, `prompt` and `screen`

#### Scenario: dialog-stays-open-after-confirming
- **GIVEN** a declared folder-trust dialog that is still open after the host chose the trust option
- **WHEN** the host has confirmed it as many times as it allows
- **THEN** the run ends with `agent_trust_prompt` and the run record keeps the dialog's text as `start_prompt`

### Requirement: A goal given again keeps the story's earlier answers
`bungo goal` given again with only some answers SHALL keep this story's earlier answers for the others; only a question the story never answered SHALL take the project's default goal. The goal record SHALL name what it kept: `kept_story_goal` (the earlier goal's id and the questions) and `kept_project_default`. At a terminal, Enter SHALL offer this piece's earlier answer the same way.

#### Scenario: relayed-goal-keeps-earlier-answers
- **GIVEN** a story with a goal that answered every question
- **WHEN** `bungo goal` is relayed again with an answer to only one question
- **THEN** the new goal keeps the earlier answers to the other questions, and its record names the earlier goal's id and those questions in `kept_story_goal`

#### Scenario: never-answered-question-takes-project-default
- **GIVEN** a story that never answered a question, and a project default goal that answers it
- **WHEN** `bungo goal` is relayed without an answer to that question
- **THEN** the goal takes the project default's answer and the record lists the question in `kept_project_default`
