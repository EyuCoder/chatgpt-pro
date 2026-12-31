# OmniChat

Chat with any AI model from your browser, using your own API keys. Send one message to a single model, or to up to four at once and compare their answers side by side.

There is no server. Your browser talks directly to each provider.

## Features

- OpenAI, Anthropic, Google, OpenRouter, Groq, Mistral, DeepSeek, xAI, Together, Fireworks and Cohere
- Custom endpoints: Ollama, LM Studio, or any OpenAI-compatible server
- Live model lists with search, so new models appear without an update
- Change models mid-chat. A new model sees the whole conversation
- Compare answers, then choose one for every model to build on
- Stop, retry, edit and copy
- Chats saved on your device

## Start

```bash
npm install
```

```bash
npm run dev
```

Other commands: `npm test`, `npm run typecheck`, `npm run build`.

The build in `dist/` is a static site, so it can be hosted anywhere.

## Your keys

- Keys are stored in this browser's local storage, unencrypted. Turn off **Remember on this device** to keep a key only until the tab closes.
- A key is sent only to the provider it belongs to.
- The built page runs only its own scripts, loads no remote images and has no analytics. A browser extension that can read pages can still read your keys.
- Set a spending limit with each provider.

If you host it yourself, serve it over https.

## Local models

Ollama has to allow requests from the page. For the dev server:

```bash
OLLAMA_ORIGINS=http://localhost:5173 ollama serve
```

Then add a custom endpoint with the address `http://localhost:11434/v1`.

## Try it without a key

```bash
node tests/fake-provider.mjs
```

Then add a custom endpoint with the address `http://localhost:4141/v1`.

## How it works

| Path | What it does |
|---|---|
| `src/lib/presets.ts` | The provider list. Add OpenAI-compatible providers here |
| `src/lib/llm.ts` | Connects each provider to the Vercel AI SDK |
| `src/lib/engine.ts` | Sending, streaming, stopping, retrying and editing |
| `src/lib/history.ts` | Decides what each model sees of the conversation |
| `src/lib/db.ts` | Chat storage in IndexedDB |

## Support

[Buy me a coffee](https://www.buymeacoffee.com/eyuel)

## License

Apache License 2.0. See [LICENSE](./LICENSE).
