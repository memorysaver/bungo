# Examples

| Folder | What it is |
| --- | --- |
| [`video-prompt/`](video-prompt/) | What bungo 0.24.0 writes for Kling 4.5, text to video: three everyday-life themes, each with the prompt to paste and the sheet for the person |
| [`indiehack-in/`](indiehack-in/) | A bungo project you can run, with every layer and every skill axis in use. It has [its own README](indiehack-in/README.md) |

## Video prompts (Kling 4.5, text to video)

Each scenario started from one sentence. bungo turned it into one prompt that
asks for the whole video, shots and sound included, in one generation request.
The outputs are in Traditional Chinese, with bungo's English labels.

| Scenario | Theme, as given | Length | Draft | Final |
| --- | --- | --- | --- | --- |
| [`life-busy-dad`](video-prompt/life-busy-dad/) | 「忙著送小朋友上學的爸爸」 (a dad rushing to get his kid to school) | 40 s, 7 shots | 7,146 | 5,734 |
| [`life-typhoon-knock`](video-prompt/life-typhoon-knock/) | 「颱風夜停電，獨居的年輕人摸黑找蠟燭時，門外傳來敲門聲」 (a power cut on a typhoon night: a young person living alone is feeling around for a candle when someone knocks) | 30 s, 7 shots | 5,685 | 4,694 |
| [`life-grandma-video-call`](video-prompt/life-grandma-video-call/) | 「阿嬤第一次學用視訊電話打給在國外的孫子」 (a grandma's first video call to her grandson abroad) | 45 s, 8 shots | 6,940 | 5,756 |

Draft and Final are lengths in characters, not bytes.

### The files

| File here | bungo's own name | For |
| --- | --- | --- |
| `MODEL_PROMPT.md` | `final-prompt.md` | The video model. This is the one text to paste into Kling 4.5; set the duration there too |
| `ALIGNMENT.md` | `alignment.md` | The person. Never pasted |
| `MODEL_PROMPT-draft.md` | `video-prompt.md` | Comparison only: the prompt as bungo assembled it, before the final pass. Never pasted |

All nine files are exactly as bungo filed them; only the names changed.

### What to look at

- **Two texts, kept apart.** The model prompt holds only what the model can
  show or play. The alignment sheet holds what only a person needs: the
  duration to set, warnings, what the reviewer did not pass, and the punchline
  explained.
- **One shot list in time order.** Every shot is headed `Shot N (a–b s)`, with
  its camera, action, performance, sound and spoken lines under it. A later
  beat starts with `From 9.5 s:`. Every second counts from the start of the
  video.
- **The final pass.** The agent that drives bungo cuts what the draft says
  twice. It may only cut; bungo refuses a copy that adds, rewords or moves
  anything. To see the cuts, run this from the repository root:

  ```bash
  git diff --no-index --word-diff-regex=. examples/video-prompt/life-busy-dad/MODEL_PROMPT-draft.md examples/video-prompt/life-busy-dad/MODEL_PROMPT.md
  ```

What each scenario adds:

- `life-busy-dad`: a stylized 3D animated comedy with four spoken lines and
  music that stops for good at the turn. Its draft was over the 4,000 to 7,000
  characters bungo aims for, and the sheet says so; the final pass brought it
  back inside.
- `life-typhoon-knock`: live-action suspense with four spoken lines and no
  music. Its style caps each camera text at 120 characters, so the sheet lists
  every one that is longer, and one beat that is too crowded for its seconds.
- `life-grandma-video-call`: a live-action comedy with seven spoken lines and
  no music, at 45 seconds, the longest Kling 4.5 makes in one request.

### Known issues

- **`life-typhoon-knock/MODEL_PROMPT.md` has two empty beat labels**, in shots
  3 and 6: `From 8.75 s:` and `From 24 s:` have nothing after the colon. The
  final pass cut the action (「他朝門開口。」 and 「他對著門說話。」) because the
  spoken line under it already says it, and bungo accepted the cut but left the
  label. The performance and the line are still under each label. The file is
  published as produced; the draft has the full text.
- **The reviewer did not fully pass any of the three.** It marked the camera
  check and the video prompt check `partly` each time. Its reasons are under
  "To check" in each sheet. The final pass removed some of the problems, but
  cuts cannot mend the rest.
- **These are prompts, not proof of a video.** No generated video is included,
  and bungo calls no video model.

### Whose words these are

The theme sentence is the only thing recorded here that a person said. The
written task for each test run set the models, the round cap and a rough length,
asked for limits on the spoken lines, and for two of the three named the tone
(tense and realistic for `life-typhoon-knock`, warm and funny for
`life-grandma-video-call`). An agent decided the rest, and bungo's records show
that only in part:

- **Directions** (the exact length, the style, which lines may be spoken, which
  variant to use) are recorded as the agent's decisions.
- **Settings** (the look, the standing negatives, the 120-character camera
  limit) were written by the agent straight into the rules layers, where nothing
  marks them as the agent's. bungo takes settings to be the person's, so the
  `life-typhoon-knock` sheet says "the limit you set: 120" and "over the 120 you
  set". That means the agent's setting; no person set it.
- **Goals** are recorded as relayed, which bungo counts as the person's own
  words. The person was never asked those questions: the agent filled every
  answer with the theme sentence.

No person reacted to or accepted these pieces, so they show what bungo produces
before a person has had their say. In normal use you answer a round with
`bungo feel` and take a variant with `bungo accept` before the rewrite.

### How they were produced

With bungo 0.24.0, with these steps:

1. **Setup**: `init`, then the settings by hand (the routes, a style with
   `video_prompt` on, and the brand's look and standing negatives), a goal, a
   direction and `lock`.
2. **Draft**: one round of three variants, with an independent review.
3. **Rewrite**: the chosen variant becomes a timed script. A writer, a
   cinematographer and a reviewer work on it, each a different model.
4. **Video prompt**: bungo assembles the draft prompt and the alignment sheet.
5. **Final pass**: the agent cuts a copy of the draft; bungo checks and files
   it.

The commands below come from each run's log. Read-only commands and most dry
runs are left out, `--story` is filled in where the log leaves it out, and
`<...>` stands for a name, a text or a file that is not published.

**Do not copy the goal commands as they stand.** Giving the theme sentence as
every answer was a stand-in for these test runs. In real use, ask the person
and relay their actual answers, word for word.

<details>
<summary><code>life-busy-dad</code></summary>

```bash
bungo init --story life-dad-school --brand life-dad --topic "忙著送小朋友上學的爸爸" --max-rounds 2
# settings: story-rules/layers/shared.json and story-rules/layers/brand/life-dad.json
bungo lock
bungo goal --story life-dad-school --relayed-from "<where>" --audience "<the theme>" --desired-action "<the theme>" --takeaway "<the theme>"
bungo direction --story life-dad-school --decided-by <agent> --text-file <direction 1>
bungo draft --story life-dad-school --wait-timeout 3600
bungo direction --story life-dad-school --decided-by <agent> --text-file <direction 2>
bungo rewrite --story life-dad-school --style kling-short --from duck-clip
# the reviewer's notes became a third direction, and the same variant was rewritten again
bungo direction --story life-dad-school --decided-by <agent> --text-file <direction 3>
bungo rewrite --story life-dad-school --style kling-short --from duck-clip
bungo video-prompt --story life-dad-school --rewrite rewrite-r2-c96e0438
bungo video-prompt --story life-dad-school --final video-prompt-517243b7 --text-file <final copy> --dry-run   # refused once, then passed
bungo video-prompt --story life-dad-school --final video-prompt-517243b7 --text-file <final copy>
```

</details>

<details>
<summary><code>life-typhoon-knock</code></summary>

```bash
bungo init --story life-typhoon-knock --brand life-shorts --topic "颱風夜停電，獨居的年輕人摸黑找蠟燭時，門外傳來敲門聲" --max-rounds 2
# settings: story-rules/layers/shared.json and story-rules/layers/brand/life-shorts.json
bungo setup goal --relayed-from "<where>" --channel "<the theme>" --language "<the theme>" --audience "<the theme>" --desired-action "<the theme>" --takeaway "<the theme>"
bungo direction --story life-typhoon-knock --decided-by <agent> --text-file <direction 1>
bungo lock
bungo draft --story life-typhoon-knock
bungo direction --story life-typhoon-knock --decided-by <agent> --text-file <direction 2>
bungo rewrite --story life-typhoon-knock --style realist-short-film --from v2-turn-it
bungo video-prompt --story life-typhoon-knock --dry-run
bungo direction --story life-typhoon-knock --decided-by <agent> --text-file <direction 3>
# settings changed: max_camera_chars set to 120, and the light reworded in the brand's look
bungo rewrite --story life-typhoon-knock --style realist-short-film --from v2-turn-it
bungo video-prompt --story life-typhoon-knock --rewrite rewrite-r2-5c522ad9
bungo video-prompt --story life-typhoon-knock --final video-prompt-c20ed92c --text-file <final copy> --dry-run   # refused twice, then passed
bungo video-prompt --story life-typhoon-knock --final video-prompt-c20ed92c --text-file <final copy>
```

</details>

<details>
<summary><code>life-grandma-video-call</code></summary>

```bash
bungo init --story life-grandma-video --brand warm-life-comedy --topic "阿嬤第一次學用視訊電話打給在國外的孫子" --max-rounds 2
# settings: story-rules/layers/shared.json and story-rules/layers/brand/warm-life-comedy.json
bungo direction --story life-grandma-video --decided-by <agent> --text-file <direction 1>
bungo goal --story life-grandma-video --relayed-from "<where>" --audience "<the theme>" --desired-action "<the theme>" --takeaway "<the theme>"
bungo lock
bungo draft --story life-grandma-video
bungo direction --story life-grandma-video --decided-by <agent> --text-file <direction 2>
bungo rewrite --story life-grandma-video --style single-shot-video --from v1-hold-still
bungo video-prompt --story life-grandma-video --rewrite rewrite-r1-88976671
bungo video-prompt --story life-grandma-video --final video-prompt-1c25832c --text-file <final copy> --dry-run   # refused once, then passed
bungo video-prompt --story life-grandma-video --final video-prompt-1c25832c --text-file <final copy>
```

</details>

The settings are in [`video-prompt/story-rules/`](video-prompt/story-rules/), and
[its README](video-prompt/README.md) says which belong to which scenario. For the
procedure, run `bungo --skill video-prompt`.
