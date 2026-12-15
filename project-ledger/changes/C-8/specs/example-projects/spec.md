## ADDED Requirements

### Requirement: Examples are public and de-identified
`examples/` SHALL be tracked and public, and everything in an example SHALL be de-identified: no owner's name, no host, channel or account ids or handles, no employer names, no voice ids, no email addresses, no absolute paths, no real quotes of a person (except as the voice skill requirement allows), no unreleased real content, no run state (`.bungo/`) and no evidence of real runs. `tests/examples.test.ts` SHALL scan every file under `examples/` for identifying strings and fail on any it finds.

#### Scenario: identifying-string-fails-the-scan
- **GIVEN** a file under `examples/` that holds an email address, an absolute path, a channel id or one of the test's listed identifying terms
- **WHEN** `npm test` runs `tests/examples.test.ts`
- **THEN** the test for that file fails and names what it found

#### Scenario: no-run-state-in-an-example
- **GIVEN** an example under `examples/`
- **WHEN** `tests/examples.test.ts` copies it to a temp dir
- **THEN** the copy has no `.bungo` dir and has a `README.md`

### Requirement: Every example runs through bungo
Every example SHALL run: `bungo status` and `bungo lock --check` SHALL exit 0 on it, and so SHALL `bungo setup status`, and `bungo next` and `bungo story show` for each of its stories. Running them SHALL write nothing into the example. Its setup records and ledger SHALL be produced by bungo's own commands, with a stand-in agent where a round needs one, so that bungo accepts them.

#### Scenario: example-commands-exit-zero
- **GIVEN** a copy of an example in a temp dir, with an hc connection that always fails
- **WHEN** status, lock --check, setup status, and next and story show for each story are run on it
- **THEN** each exits 0, and no file of the copy has changed

### Requirement: A runnable example shows the whole model
`examples/indiehack-in` SHALL be a bungo project that runs with every layer (shared, brand, series, story), every skill axis (principles, style, persona, route), setup records, and a story with a draft round and a reaction. Its skills SHALL be written for the example, as short generic versions that keep the structure of the real ones and not their text, except the voice skill.

#### Scenario: example-holds-every-layer-and-a-round
- **GIVEN** `examples/indiehack-in` as released
- **WHEN** its rules and ledger are read
- **THEN** it has a shared, a brand, a series and a story layer, skills on the principles, style, persona and route axes, setup records, and a story whose ledger holds a draft round and a reaction

### Requirement: Words a person gives in an example are invented
Every goal, reaction, choice and other word an example attributes to a person SHALL be invented, including a voice confirmation and a sentence kept in the voice, and the example's README SHALL say so.

#### Scenario: readme-says-the-words-are-invented
- **GIVEN** `examples/indiehack-in`
- **WHEN** a reader opens its `README.md`
- **THEN** it states that every word in the example attributed to a person is invented

### Requirement: The example's voice skill is the released voice file
The example's style skill `ih/voice` SHALL be the channel's real voice file, at `story-rules/skills/ih-voice/voice.md`, registered with `"entry": "voice.md"` and given only the frontmatter bungo reads (name, description, `metadata.axis: style`). Its section 1, the voice, SHALL be word for word; its supporting quotes keep their text and date and SHALL carry no message ids, internal file names or paths, and the file SHALL name no host. These quotes SHALL be the only real quotes in `examples/`. The example MAY keep its brand id, its skill prefix and the real model ids in its routes.

#### Scenario: voice-skill-locks-and-composes
- **GIVEN** `examples/indiehack-in` with `ih/voice` registered with entry `voice.md` on the style axis
- **WHEN** `bungo lock --check` is run on it
- **THEN** it exits 0

#### Scenario: voice-file-is-scanned-like-the-rest
- **GIVEN** the voice file under `examples/`
- **WHEN** `tests/examples.test.ts` scans `examples/`
- **THEN** the voice file is scanned with the same terms as every other file and passes
