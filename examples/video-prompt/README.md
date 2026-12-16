# video-prompt: three prompts for Kling 4.5, and their settings

The scenarios, what to look at, the known issues and the commands are in
[the examples README](../README.md#video-prompts-kling-45-text-to-video).

This folder is also a small bungo project that holds the settings behind the
prompts. Each run was a project of its own; here their shared layers are merged
into one. Each run keeps its own style word, and its brand layer is unchanged.

| Scenario | Style word in `layers/shared.json` | Genre | Brand layer |
| --- | --- | --- | --- |
| `life-busy-dad` | `kling-short` | `fiction-short` | `life-dad` |
| `life-typhoon-knock` | `realist-short-film` | `short-film` | `life-shorts` |
| `life-grandma-video-call` | `single-shot-video` | none | `warm-life-comedy` |

A style word with `video_prompt` in its entry turns the mode on. The brand
layer holds the look (`art_direction`) and what no piece may show
(`negatives`); bungo puts both in the prompt word for word. An agent wrote
these settings for the runs; the models and the round cap were given to it.

`shared.json` sets no default `genre`, because the runs differed. To use one,
add `"genre": "<id>"` to a layer.

There is no story, ledger or run state here. From the repository root:

```bash
node dist/cli.mjs status --project examples/video-prompt
node dist/cli.mjs lock --check --project examples/video-prompt
```
