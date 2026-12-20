# SamAI — self-hosted personal assistant

Install, open, create an account, and talk to it. **No API keys, no cloud AI service, no npm dependencies.**

## Run
```bash
node server.js            # needs Node 18+ ; open http://localhost:3000
# or
docker compose up -d --build
```
Env: `PORT` (3000), `DATA_DIR` (./data), `SECURE_COOKIES=1` behind HTTPS (put Caddy/nginx in front for TLS).

## What it does
Type or speak (Chrome/Edge/Safari mic button, or hands-free "Hey Sam, ...").

| Area | Examples |
|---|---|
| Briefing | "summarize today" (calendar, tasks, reminders, email, messages, missed calls, next steps), "brief me for tomorrow" |
| Tasks | "add task finish report by friday 5pm high priority", "mark finish report done" |
| Reminders / calendar | "remind me to call mom at 6pm", "schedule meeting with Priya tomorrow 3pm for 1 hour" (conflict check) |
| Email | "check my emails", "summarize my emails", "draft an email to Raj about the invoice saying thanks", "reply to Priya saying ...", "make it more casual", "send it" |
| Messages / calls | "message Priya: running late", "call Raj", "missed calls" |
| Memory | "remember that ...", "what do you remember", "forget ..." (refuses passwords/cards) |
| Automation | "open youtube", "create file x.txt with ...", "summarize https://...", "create routine wrapup: show my tasks; summarize tomorrow", "run wrapup routine" |
| Knowledge | built-in encyclopedia (~60 topics), calculator, unit conversion, your own documents (Knowledge page), optional Wikipedia lookup |

Multi-step: "add task buy milk and remind me at 8pm to take out trash" is planned into steps, each executed, verified and reported (see the "steps" disclosure under each reply). Failed steps retry once, then fall back or report honestly.

## Optional: pretrained local AI model (free, no API key)
SamAI works without a model. Adding one makes open-ended questions, writing help ("write / rewrite / translate / brainstorm"), summaries and email drafts much better. It runs on your own machine through [Ollama](https://ollama.com).

1. Install Ollama, then download a model once (about 2 GB, needs internet only for this step):
   ```bash
   ollama pull llama3.2:3b        # small and fast; use qwen2.5:7b or llama3.1:8b if you have 16 GB RAM
   ```
2. Start SamAI as usual (`node server.js`). Ollama listens on `http://127.0.0.1:11434` by default.
3. In SamAI open **Settings → Local AI model**, switch it on, and pick the model name.
4. Try: `what is the airspeed of a swallow`, `write a polite reminder to my landlord`, or force it with `ask ai: ...`.

Docker users: `docker compose up -d --build`, then `docker compose exec ollama ollama pull llama3.2:3b`.

Environment: `LLM_URL` (default `http://127.0.0.1:11434`, set by the server owner only), `LLM_MODEL` (default model), `LLM_PARALLEL` (max concurrent generations, default 2).

How it is wired (safety by design):
- **The model never performs actions.** Tasks, reminders, email sending, files, calls and permissions are handled by SamAI's rule engine with confirmations. The model cannot confirm a send or change settings.
- It is used only for: unknown/partial-match questions, your documents (retrieval-augmented answers), "write/rewrite/translate/brainstorm" requests, summaries, and polishing email drafts (a rewrite that loses the greeting or sign-off is rejected and the template is used).
- Exact built-in answers (maths, conversions, known topics) stay instant and do not call the model.
- Model answers are labelled "Answered by your local AI model", and failures (Ollama off, model not installed, timeout) fall back to the normal offline behaviour with a clear message.
- Small models can be wrong. Treat their answers like a helpful draft.

## Fine-tuning your own model (no Ollama needed)
`train/` contains a complete LoRA pipeline: a verified dataset generator (`tools/make_dataset.js`), trainer, evaluator, scorer
that uses the real router, and GGUF export for `llama.cpp`. A fine-tuned model lets SamAI understand free-form phrasing
(the rule engine alone gets only 12.4% of unseen phrasings) while the engine still does and checks every action.
Use any OpenAI-compatible local server with `LLM_API=openai LLM_URL=http://127.0.0.1:8080`. See `train/TRAINING.md`.
Training itself needs a GPU (free Colab T4 works); it was not run in the build environment.

## Honest limits (read this)
- **By default it is not an LLM.** The brain is a local rule-based language engine + retrieval; add the optional local model above for open-ended conversation. It handles the command patterns above very well, but it will not understand arbitrary phrasing or answer any question in the world. Unknown questions get an honest "I don't know" with a search link. Grow its knowledge by adding documents in *Knowledge*, or enable *web access* for Wikipedia summaries.
- **Email**: a local mailbox (import/paste received mail). Sending works for real once you add your own SMTP server in Settings; otherwise drafts open in your mail app. Reading a live inbox (IMAP/Gmail) is not built in.
- **Messages/calls**: SamAI drafts and logs; delivery opens WhatsApp/SMS/dialer on your device (`wa.me`, `sms:`, `tel:`). It cannot silently send or place calls.
- **Computer automation** is sandboxed to a per-user workspace folder plus opening links. It does not control your desktop.
- **Voice**: browser speech recognition; Chrome/Edge send audio to the browser vendor's speech service. Typing works everywhere offline.
- **Live data** (weather, prices, news) needs the internet; SamAI says so rather than guessing.

## Security
scrypt password hashing, HttpOnly + SameSite=Strict session cookies, custom-header CSRF check, rate limiting, strict CSP, per-user data isolation, SMTP passwords encrypted with AES-256-GCM (key in `data/secret.key`, back it up), SSRF-guarded fetch (blocks private/loopback addresses), path-traversal-proof workspace, confirmation before every send/delete, per-area permissions, audit log, JSON export and account deletion.
For production: serve over HTTPS, set `SECURE_COOKIES=1`, back up `DATA_DIR`.

## Tests
`npm test` (105 engine tests + 32 end-to-end API checks + backend test, using mock SMTP and mock model servers, so no real model is needed to run them).

## Extending
Add intents in `lib/agent.js` (`ROUTES` + a skill), knowledge in `lib/knowledge.js`. To plug in a local LLM later (e.g. Ollama), replace the `skillKnowledge` fallback and the router.


## Automatic web answers
Turn on **Web access** in Settings (or say "allow web access"). For a question the built-in knowledge, your documents and your local model can't answer, SamAI searches DuckDuckGo's public results page (no account or key), reads the top two pages through its SSRF-guarded fetcher, picks the passages that best match the question and replies with the sources. If a local model is enabled it writes the answer from those excerpts instead. Web access is off by default and every fetch is limited to public addresses.

## Checking that an email really exists
While creating an account SamAI checks, live as you type: the format, whether the address is already registered, whether the domain can receive mail, and then whether the mailbox exists by asking the address's own mail server (SMTP `RCPT TO`, nothing is sent). Many networks block outbound port 25, and some servers accept every address, so this last check is best effort: if it cannot tell, sign-up is allowed. Turn it off with `EMAIL_PROBE=0`.

For a guaranteed check, give the server a mail account and sign-up will require a 6-digit code emailed to the address:
```
SMTP_HOST=smtp.example.com  SMTP_PORT=587  SMTP_USER=you@example.com  SMTP_PASS=app-password  SMTP_FROM=you@example.com  SMTP_SECURE=starttls
```
(PowerShell: `$env:SMTP_HOST="..."` before `node server.js`.) Codes last 10 minutes, allow 5 tries and are rate limited.

## Feature audit

Every feature was exercised end to end (`test/audit.test.js`, 23 checks). Added: free/busy, next meeting, move/cancel events, next action, countdowns, recap, email search / mark-read / delete / drafts, note delete, save document, permission list / revoke all, offline translate phrasebook, prompt-injection guard. Fixed: time parsing ("tonight at 8"), message parsing, event titles, unit conversion, and a UI crash when asking from a non-chat screen.
Retrain the model after pulling this: `node tools/make_dataset.js` already regenerated `train/data/*.jsonl` with the new intents.

### Email checking at sign-up
- Always: format, domain/MX, and an SMTP mailbox probe. An address is **rejected** when its mail server says the mailbox does not exist.
- If the probe cannot complete (outbound port 25 is blocked on most home and cloud networks, or the server hides answers), sign-up shows a warning and is allowed. `EMAIL_STRICT=1` rejects those instead.
- The only real proof of ownership is a code emailed to the address. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (for Gmail: `smtp.gmail.com`, 587, an app password) and sign-up requires the 6-digit code.
- `EMAIL_PROBE=0` disables the probe.

### Answer labels
Open-question answers end with their source: **Answer from knowledge** (built-in knowledge base or your documents), **Answer from SamAI** (your local model), or **Answer from web** (automatic web search; source pages appear as buttons).

### Reading your real inbox (IMAP, read-only)
Settings → Advanced → **Read your inbox**: host (`imap.gmail.com`, port 993), username, app password (Gmail also needs IMAP enabled in Gmail settings). Then **Mail → Check for new mail**, or just ask "check my emails". SamAI fetches the newest 30 messages with `EXAMINE` + `BODY.PEEK`, so nothing is marked read, moved or deleted on your server. The password is stored encrypted. Synced mail appears in Inbox like any other and works with summaries, search and "reply to …".

### Continue with Google / Microsoft (optional, easiest sign-up)
Adds "Continue with Google/Microsoft" buttons to sign-up and sign-in. The provider confirms the email, so no mailbox password or emailed code is needed. SamAI only receives the verified email and name (scope `openid email profile`); it cannot read mail this way.

1. **Google:** console.cloud.google.com → APIs & Services → Credentials → Create OAuth client ID → *Web application*. Authorized redirect URI: `<PUBLIC_URL>/api/oauth/callback` (e.g. `http://localhost:3000/api/oauth/callback`). Copy the client id and secret.
2. **Microsoft:** portal.azure.com → App registrations → New (accounts in any directory and personal accounts) → Redirect URI (Web) `<PUBLIC_URL>/api/oauth/callback` → Certificates & secrets → New client secret.
3. Start the server with the values:
```
PUBLIC_URL=http://localhost:3000
GOOGLE_CLIENT_ID=...  GOOGLE_CLIENT_SECRET=...
MICROSOFT_CLIENT_ID=...  MICROSOFT_CLIENT_SECRET=...
```
A button appears only for a provider that is configured. Existing accounts with the same email sign in directly. Uses the authorization-code flow with PKCE, state and nonce.

Also supported the same way: **Yahoo** (`YAHOO_CLIENT_ID/SECRET`, developer.yahoo.com) and **GitHub** (`GITHUB_CLIENT_ID/SECRET`, Settings → Developer settings → OAuth Apps; uses the verified primary email).

### Local model default
The SamAI model is switched **on by default** for every account. If no model server is running, Sam quietly falls back to built-in knowledge and web answers. Turn it off any time in Settings → SamAI model.

## Up-to-date answers (news mode)
- With web access on ("allow web access"), news questions ("latest news about crypto and geopolitics", "news around the world") run a headlines search per topic and list titles, snippets and sources. Without it, SamAI says it needs web access instead of guessing.
- The local model can be wrong or out of date on facts; when web is on, factual questions use web search before the model.
- Reminders accept seconds ("remind me after 10 sec to drink water", "alarm for 10seconds") and common typos ("remained me").

## Email proof at sign-up
Sign-up requires proof that the address is yours: the mailbox password (checked once against the real mail server), Google/Microsoft/Yahoo/GitHub sign-in, or — only if the server has SMTP configured (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`) — a 6-digit emailed code. Without SMTP the "Use an emailed code" link is hidden. `ALLOW_UNVERIFIED_SIGNUP=1` disables the check (development only).

## Forgot password
"Forgot password?" on the sign-in page emails a 6-digit code (valid 10 minutes, 5 tries). It is sent through the server's SMTP (`SMTP_*` in `.env`) or, if the server has none, through the account's own saved SMTP settings. The reply is identical whether or not the account exists. A reset signs the account out everywhere. If no email sending is set up, stop the server and run `node tools/reset-password.js <email-or-username> <new-password>`.

### Sign-up modes
- **Private/local server (default when nothing is configured):** no SMTP, no Google/Microsoft/Yahoo/GitHub keys and no https `PUBLIC_URL` → sign-up offers "Skip the email check and continue". The address format and domain are still checked.
- **Verified:** as soon as you configure SMTP (emailed codes) or any sign-in provider, or set an https `PUBLIC_URL`, the skip link disappears and every sign-up must prove its email. Force with `ALLOW_UNVERIFIED_SIGNUP=1` (always open) or `=0` (always verified).

### Email not arriving?
Run `node tools/test-mail.js you@example.com` in the samai folder. It uses your `.env` and prints the mail server's exact answer (wrong password, blocked sign-in, accepted, ...). Check Spam/Junk first; school and company addresses often quarantine mail from a new sender.

## Understanding quality (rules alone, no model) – measured with the real router
Scored by `train/data/{valid,test}.jsonl` (user phrasing → expected command's skill):
| | before | now |
|---|---|---|
| validation, routed to correct skill | 50.0% | 90.7% |
| test (unseen phrasings), routed to correct skill | 31.5% | 45.8% |
| general questions left alone (test) | 45/56 | 56/56 |
The gain comes from ignoring politeness fillers ("hey sam, pls can you …") and from broader patterns (reminders, timers, list removal, "did anyone write/ring me", "let X know …"). The rest of the test gap is what the fine-tuned model is for; training needs a GPU (see train/TRAINING.md) and has not been run.

## Deploy to a server (public URL, nothing running on your PC)
1. Get an always-on Ubuntu/Debian server (e.g. Oracle Cloud Always Free ARM, or any VPS with 4 GB+ RAM) and point a domain's A record at it.
2. Upload and unzip `samai.zip`, put your `samai-model.gguf` in the folder, copy `.env.example` to `.env` and fill in `SMTP_*` (and any Google/Microsoft keys).
3. `sudo bash deploy/setup.sh your-domain.com samai-model.gguf` — installs Node, Caddy (HTTPS) and llama.cpp, starts the model privately on 127.0.0.1:8080 and SamAI behind HTTPS, both as services that restart on reboot.
4. Open `https://your-domain.com`. Back up `/opt/samai/data`.

## Uploading files, images and folders
Chat → 📎 (Files / Images / Folder) or drag files or a whole folder onto the chat; manage them under **Files**.
- Up to 5 MB per file, 300 files per upload, 100 MB / 500 files per user. Stored on disk in `data/uploads/<user>/` under random names.
- Text is read from text/code/CSV/JSON/Markdown/HTML, Word (.docx), PowerPoint (.pptx), Excel (.xlsx, text cells) and text-based PDFs, and added to the user's Knowledge so SamAI answers questions from them ("From your document …"). Scanned PDFs and photos need OCR / a vision model and are only stored.
- Images are recognised by content (PNG, JPEG, GIF, WebP) and shown as thumbnails. SVG/HTML are never rendered inline (served as downloads with a sandbox CSP).
- Deleting a file also removes the knowledge SamAI took from it; deleting the account deletes all uploads.

> Note: the Google/Microsoft/Yahoo/GitHub buttons and the separate "Files" page have been removed from the interface. Files are attached from the chat (📎 or drag and drop) and their text appears under Knowledge. The server's OAuth endpoints are still in the code but nothing in the UI uses them.

> Web answers are written as SamAI's own answers: labelled "Answer from SamAI", with no website names, links or buttons. With the local model they follow a fixed explainer layout (In short → Key details → Why it matters → What to watch next); repeated bullets and empty headings are removed. Without the model you get a shorter extractive summary, because a plain summary cannot explain *why* something matters.

## Voice input (microphone)

Tap the mic button and speak; your words appear in the box and are sent when you stop talking. "Hands-free" listens continuously and only acts on phrases that start with "Hey Sam".

- Voice input uses your browser's built-in speech recognition (Chrome, Edge and Safari). Firefox has none, so the mic button is hidden there.
- Browsers only allow the microphone on **https://** or **http://localhost**. If you open SamAI by a plain `http://192.168…` address the mic is refused, so use the HTTPS address from the deploy steps.
- Chrome and Edge send the audio to their own speech service, so voice needs an internet connection even though SamAI itself runs locally.
- SamAI now says exactly what went wrong: microphone blocked, no microphone found, another app using it, speech service unreachable, or nothing heard.

## Email codes on hosts that block SMTP (Render free plan)

Some hosts, including Render's free plan, block the normal email ports, so `SMTP_*` cannot send. SamAI can send the sign-up and password-reset codes through Brevo's HTTPS API instead (free plan: about 300 emails a day):

1. Create a free account at brevo.com, add your own email under **Senders**, and click the link they send you to verify it.
2. Open **SMTP & API**, then **API keys**, and generate a key.
3. Set `BREVO_API_KEY` (the key) and `BREVO_FROM` (the verified sender address). Remove `ALLOW_UNVERIFIED_SIGNUP` and the `SMTP_*` lines.
4. The log shows `Email codes: ON (api.brevo.com:443 ...)`. Sign-up now needs the 6-digit code that is emailed to the address.

Brevo only sends from an address you have verified, and mail from a free Gmail sender can land in spam, so tell new users to check there.

## Live answers on a cloud server (search, news, prices)

Search pages such as DuckDuckGo refuse requests from cloud servers (Render, etc.), so SamAI asks several sources at once and uses the first that answers:

- **Web search:** Bing and DuckDuckGo, sent with a normal browser identity.
- **News:** Google News and Bing News feeds. Set `NEWS_REGION` to a two-letter country code (default `IN`) for local headlines.
- **Prices:** gold and silver (spot, with the rupee value per 10 g), major crypto coins, and currency rates, from free sources that need no key.
- **Encyclopedia:** Wikipedia, used for "explain ..." questions.

To see which of these your server can reach, open `https://YOUR-SITE/api/web/check` (counts only, rate limited), or run `node tools/test-web.js "gold price today"` on your own computer.

## How a web answer is built

1. SamAI asks Bing and DuckDuckGo (plus the news feeds for headlines) and opens the top pages.
2. The page reader keeps only the article text: it drops menus, cookie banners, "related" boxes and footers, and uses the page's structured article text when it has one.
3. The best two-sentence passages are picked, with time words like "today" ignored when judging relevance and no single page allowed to dominate.
4. If the local model is on, it writes the answer from those passages, with any matching entry from the built-in knowledge as background notes. Without a model, SamAI writes a summary from the passages itself.
5. Site names and links are removed, and the reply is labelled "Answer from SamAI".

"Why ...", "how do ..." and "compare ..." questions follow the same order (knowledge, then model, then web) instead of needing the model.

## Search key (most reliable on cloud servers)

Scraping search pages from a cloud address can be blocked at any time. For dependable web and news answers, add one search-service key to the environment. SamAI then asks that service first and falls back to the free sources if it fails:

- `SERPER_API_KEY` (serper.dev), or
- `TAVILY_API_KEY` (tavily.com), or
- `BRAVE_API_KEY` (brave.com/search/api).

Each of these has a free tier at the time of writing (check their pricing pages). `/api/web/check` shows the commit that is running, which search key is set, and which sources answered.

## Better answers

- **Built-in code answers**: classic problems (two sum, palindrome, fibonacci, binary search, sorts, linked list, …) in Python, JavaScript, Java and C++ work with no model: "give the python code for two sum problem".
- **Cleaner web answers**: citation marks, dates and page furniture are removed; news shows complete sentences only; a live price is followed by what is moving it.
- **A real model on a cloud host** (Render has no local model): use any OpenAI-compatible hosted API. Data leaves your server, so check the provider's terms and free limits:
  `LLM_API=openai`, `LLM_URL=https://api.groq.com/openai` (or `https://openrouter.ai/api`), `LLM_MODEL=<model id from the provider>`, `LLM_API_KEY=<your key>`.

## Layout

Desktop: wide screens centre the chat and pages; mid-size screens (tablets) fold the sidebar to icons. Phone: a bottom bar with Assistant, Today, Tasks, Calendar and a More sheet (Mail, People, Notes, Knowledge, Automation, Settings, Sign out). Code in answers is shown in a scrollable block with a Copy button.

## ChatGPT-style answers (hosted model)

SamAI reads the web itself and, when a model is connected, writes the final answer from what it read (and from the last few messages of the chat). On a cloud host there is no local model, so connect a hosted one:

1. Create an API key with a provider (Groq and OpenRouter have free tiers; limits change, check their pages).
2. In Render → Environment add `LLM_PROVIDER=groq` (or `openrouter`, `openai`, `together`, `gemini`) and `LLM_API_KEY=<key>`. Optionally `LLM_MODEL=<model id>`.
3. Redeploy. Settings → Model shows "Hosted model connected".

Your questions and the web text SamAI gathered are sent to that provider. `LLM_CONTEXT` sets how many characters of web text go to the model (default 12000 hosted). Set `WEB_READER=jina` to read script-built pages through r.jina.ai (the page address is sent to that service).

## Comparisons and code

"differentiate between X and Y", "X vs Y" and "explain A and B" are answered side by side, from built-in knowledge (neural networks: ANN, CNN, RNN, LSTM, GRU and comparisons) or from the web. Capital-letter ANN/CNN/LSTM/GRU are expanded to their full names before searching. Code answers come in Python, JavaScript, Java, C and C++; for other languages SamAI says so and shows the closest one.

## Built-in knowledge and the question test

SamAI answers from about 190 built-in topics (computer science, databases, web, Python, machine learning, networking, security, maths, science, finance, general facts) before it uses a model or the web. Questions it has no entry for, or that need live data (news, prices, office holders), go to the web and the model. `node test/qa.test.js` asks 52 different questions and checks each answer; add your own lines to it.
