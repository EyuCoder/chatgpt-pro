# OmniChat

Chat with any AI model from your browser, using your own API keys. Send one message to a single model, or to up to four at once and compare their answers side by side.

There is no server. Your browser talks directly to each provider.

**[Open OmniChat](https://omni.eyucoder.com)**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshot-dark.png" />
  <img src="docs/screenshot-light.png" alt="OmniChat showing GPT, Claude and Gemini answering the same travel question side by side" />
</picture>

<sub>Sample conversation.</sub>

## Features

- OpenAI, Anthropic, Google, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Fireworks and Cohere
- Custom endpoints: Ollama, LM Studio, or any OpenAI-compatible server
- Live model lists with search, so new models appear without an update
- Models that are being retired are flagged with their date, and hidden once it passes
- Change models mid-chat. A new model sees the whole conversation
- Compare answers, then choose one for every model to build on
- Attach pictures, PDFs and text files. Paste or drag them in
- Built-in tools, switched on per chat (see below)
- Stop, retry, edit and copy
- Chats saved on your device

## Start

This project uses [pnpm](https://pnpm.io/installation) and Node 22.13 or newer.

```bash
pnpm install
```

```bash
pnpm dev
```

Other commands: `pnpm test`, `pnpm typecheck`, `pnpm build`.

The build in `dist/` is a static site, so it can be hosted anywhere.

## Tools

These run on the provider's side, with your key. Providers may charge extra for them.

| Tool | OpenAI | Anthropic | Google |
|---|---|---|---|
| Web search | Yes | Yes | Yes |
| Read web pages | | Yes | Yes |
| Run code | Yes | Yes | Yes |
| Search your documents | Yes | | Yes |
| Create images | GPT-5.2 and newer | | Gemini image models |
| Google Maps | | | Yes |

They work with a key from that provider, not through OpenRouter. If a chosen model can't use a tool, the app says so and sends the message without it.

**Search your documents** copies the files to OpenAI or Google, because the search happens there. The copies are deleted when you remove the document, the chat or the key. OpenAI's search index also expires after 7 unused days. If deleting fails, it is tried again the next time the app opens.

## Your keys

- Keys are stored in this browser's local storage, unencrypted. Turn off **Remember on this device** to keep a key only until the tab closes.
- A key is sent only to the provider it belongs to.
- The built page runs only scripts from its own address and loads no remote images. omni.eyucoder.com counts visits with Vercel Web Analytics, without cookies, and never sends chats, keys or chat addresses. Copies hosted elsewhere have no analytics. A browser extension that can read pages can still read your keys.
- Set a spending limit with each provider.

If you host it yourself, serve it over https.

## Local models

Pick **Ollama** or **LM Studio** under **Keys and settings**. The address is already filled in and no key is needed.

Ollama allows pages on `localhost` by default. To use it from a site you host elsewhere, allow that site and restart Ollama:

```bash
OLLAMA_ORIGINS=https://chat.example.com ollama serve
```

## Try it without a key

```bash
node tests/fake-provider.mjs
```

Then add a custom endpoint with the address `http://localhost:4141/v1`.

## How it works

| Path | What it does |
|---|---|
| `src/lib/presets.ts` | The provider list. Add OpenAI-compatible providers here |
| `src/lib/retirements.ts` | Shutdown dates for Google, Groq and DeepSeek, which don't report them. Update by hand |
| `src/lib/llm.ts` | Connects each provider to the Vercel AI SDK |
| `src/lib/engine.ts` | Sending, streaming, stopping, retrying and editing |
| `src/lib/tools.ts` | Which tools each model can use, and in which combinations |
| `src/lib/library.ts` | Document copies on OpenAI and Google |
| `src/lib/files.ts` | Preparing and storing attachments |
| `src/lib/history.ts` | Decides what each model sees of the conversation |
| `src/lib/db.ts` | Chat storage in IndexedDB |

## Interface

Controls come from [UI SDK](https://ui-sdk.dev), wrapped with the app's styling in `src/components/ui.tsx`. It is in beta, so its version is pinned: read its release notes before updating.

In development, an AI or a script can read and drive the app from the console:

```js
agent.snapshot()
await agent.act({ steps: [{ ref: 'Message', action: 'setValue', args: ['Hello'] }] })
```

API keys are hidden from it, and deleting a chat or a key needs a person. It is left out of published builds.

To give a coding agent the UI SDK skill:

```bash
pnpm dlx skills@latest add vercel-labs/ui --skill ui-sdk
```

## Support

[Buy me a coffee](https://www.buymeacoffee.com/eyuel)

## License

Provider icons are from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT). The logos belong to their owners.

Apache License 2.0. See [LICENSE](./LICENSE).
