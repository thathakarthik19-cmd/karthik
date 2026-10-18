# MARK

MARK is a Flask chat app that connects to Ollama and Bing Search. Web search is on by default; questions are sent to Bing to retrieve current results, which MARK uses to form answers and display source links. Turn off **Web search** in the composer to keep a question out of the search provider. Choose a local model to run inference on your computer, or an Ollama Cloud model to use cloud inference. Messages sent to a cloud model are processed by Ollama's cloud service.

## Requirements

- Python 3.10 or newer
- [Ollama for Windows](https://ollama.com/download)
- The `deepseek-v4.1-flash:cloud` Ollama model (the default), or another installed model

## Run locally on Windows

Ensure Ollama is running. If you need to sign in for cloud models, do that once:

```powershell
ollama signin
```

To install or start the default model, run this in a separate PowerShell window:

```powershell
ollama run deepseek-v4.1-flash:cloud
```

Leave Ollama running. In another PowerShell window, from this project folder, run:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Open [http://localhost:5000](http://localhost:5000). The model menu lists models installed in Ollama. The app defaults to `deepseek-v4.1-flash:cloud`, or the first installed model if that model is not present. Ollama Cloud models require an active Ollama sign-in.

Web search is enabled by default in the chat composer. MARK searches Bing, gives the result snippets to the selected Ollama model, and displays clickable source links with the answer. Turn off **Web search** to send a prompt directly to Ollama without searching. Search queries go to Bing; when an Ollama Cloud model is selected, prompts and search context are also sent to Ollama Cloud.

Use the microphone button to dictate a message, then review and send the transcript. Browser microphone permission is required; speech recognition support depends on the browser and may use its online speech service. Select **Read aloud** under a MARK response to hear it, or select it again to stop. Speech playback uses your browser's built-in speech synthesis.

Set `OLLAMA_MODEL` to change the preferred default model, or `OLLAMA_BASE_URL` to use a different Ollama API address.

Without Supabase settings, MARK saves up to 50 conversations in the current browser's local storage. Gemini is available only when `GEMINI_API_KEY` is set in the backend environment; the key is never sent to the browser.

## Answer incoming phone calls

MARK can answer an incoming call through a Twilio phone number. Callers can ask a spoken question and hear MARK's answer, then ask another question. Each question is answered independently; phone-call transcripts are not saved by MARK. Twilio transcribes the caller's speech, and MARK sends the transcript to the configured AI provider.

1. Create a Twilio account, buy or connect a voice-capable phone number, and configure MARK on a publicly reachable HTTPS deployment. Localhost alone cannot receive Twilio webhooks; for local testing, use an HTTPS tunnel and its current public URL.
2. Set `TWILIO_AUTH_TOKEN` to the account auth token in the server environment. Set `MARK_PUBLIC_URL` to the public app origin, without a trailing slash (for example, `https://your-mark-domain.example`). Never expose the auth token to the browser or commit it.
3. In the Twilio phone-number settings, set **A call comes in** to `https://your-mark-domain.example/api/voice/incoming` using **HTTP POST**.
4. Restart or redeploy MARK, then call the Twilio number to test. The webhook verifies Twilio's request signature before handling a call.

For Vercel, configure `TWILIO_AUTH_TOKEN`, `MARK_PUBLIC_URL`, and an AI provider that the function can reach. `GEMINI_API_KEY` is suitable for a hosted deployment; an Ollama instance on your personal computer is not reachable from Vercel unless you separately provide a secure, publicly reachable Ollama endpoint. Twilio number charges, call usage, and AI-provider usage may apply.

## Supabase cloud history and accounts

1. Create a Supabase project.
2. In its SQL editor, run [`supabase/schema.sql`](./supabase/schema.sql). The schema enables row-level security and limits each account to its own conversations.
3. Set `SUPABASE_URL` and the project's publishable/anon key as environment variables. Do not use a service-role key.
4. In Supabase Authentication settings, set the site URL to your local or deployed MARK address and enable email/password sign-in.
5. Restart MARK. The app will require sign-in and will sync conversation history privately to the signed-in account.

For local development, use the variables in `.env.example` as a checklist and set them in your PowerShell environment before starting the app. For example: `$env:SUPABASE_URL="https://your-project.supabase.co"` and `$env:SUPABASE_ANON_KEY="your-publishable-key"`. Restart the app after changing environment variables; never commit secrets.

## Vercel deployment and Gemini

Connect this project to a Vercel project and deploy from the project root. `vercel.json` routes requests to the Flask Python function in [`api/index.py`](./api/index.py) and includes the templates and static assets. Add the desired variables in **Vercel Project → Settings → Environment Variables**, then redeploy:

- `SUPABASE_URL` and `SUPABASE_ANON_KEY` for sign-in and cloud history.
- `GEMINI_API_KEY` to enable Gemini. The default model is `gemini-2.5-flash`; override with `GEMINI_MODEL`.
- `OLLAMA_BASE_URL` only if the Vercel function can securely reach an Ollama API; a function cannot reach Ollama on your personal computer via `127.0.0.1`.

The UI exposes Gemini only after its server-side key is configured. For a cloud deployment, Gemini is the straightforward provider; do not expose provider keys in browser code. Configure the Vercel URL in Supabase Authentication's site URL/redirect URL settings. Vercel project credentials and a Gemini API key are required to complete a live deployment; these must be added to the hosting/provider dashboards and should not be pasted into source files or chat.
