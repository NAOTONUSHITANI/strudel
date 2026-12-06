# Strudel AI Assistant

An AI chat assistant built into [Strudel](https://strudel.cc/), a browser-based live coding environment for music. I built it for my university research in 2025 to make it easier for beginners to get started.

This repo is a copy of Strudel with my changes on top. My work is the files listed below and the commits by NAOTONUSHITANI from July 2025 onward; everything else comes from the Strudel developers. The original README is in [docs/UPSTREAM_README.md](docs/UPSTREAM_README.md).

## Why

When I started live coding, I kept running into two problems: not knowing what to write, and small mistakes stopping the music. General chatbots didn't help much because they don't really know Strudel's syntax and often suggest functions that don't exist.

So the idea was not to have the AI write songs for you, but to give you code that actually runs, which you then change yourself and learn from.

## What it does

- **Chat that sees your code.** The assistant reads what's in the editor (or your selection) and suggests what to add or change. (`website/src/components/Chat.jsx`, `website/src/repl/components/ReplEditor.jsx`)
- **Strudel-specific prompt.** A long system prompt covering Strudel's syntax and functions. (`website/system_prompt.txt`)
- **Fine-tuned model.** gpt-4o-mini fine-tuned on pairs of broken and fixed Strudel code. (`website/netlify/functions/chat.js`)
- **Checks the code before inserting it.** Generated code is test-run with Strudel itself. If it throws an error, the error is sent back to the model for a fix (currently one retry). (`website/src/lib/validateCodeSafe.js`)
- **Edit / generate / question modes.** Detects what you're asking for, and shows a diff before applying edits. (`website/src/components/DiffPreview.jsx`, [notes](docs/ai-assistant/notes/AI_CHAT_INTENT_DETECTION.md))
- **Logging for evaluation.** Records prompts, outputs, errors and retries to compare models. (`website/src/utils/DatasetRecorder.js`)

## Results

I tested it on 50 prompts, from basic patterns to vague requests like "make it sadder". Plain gpt-4o-mini produced runnable code 4% of the time; this setup got 80%. The project won an award at my university's research presentation.

That number only measures whether the code runs. I haven't tested whether it actually helps people learn, and a lot of the working code was still pretty simple or added effects nobody asked for. The benchmark scripts aren't in this repo.

## Stack

Astro, React and CodeMirror (from Strudel), OpenAI API, Netlify Functions.

## Running it locally

```sh
pnpm install
echo "OPENAI_API_KEY=your-key" > .env   # repo root, not committed
pnpm dev
```

The fine-tuned model only works with my OpenAI account, so change the model name in `website/netlify/functions/chat.js` to something like `gpt-4o-mini` if you want to try it.

## Status

This is a snapshot from December 2025. I'm planning to rework the research, and the next step is testing it with actual beginners.

I used AI coding tools while building this.

## License

AGPL-3.0, same as Strudel.
