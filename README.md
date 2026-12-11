# readcode starter

A fresh dark coding workspace with a Next.js UI and a separate async Python API. The API already supports tenant-scoped project records, saved conversations, OpenAI-compatible chat, Postgres persistence, Redis rate limiting, readiness checks, and versioned database migrations.

## Run locally

1. Start the Python API (PowerShell):

   ```powershell
   cd backend
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   Copy-Item .env.example .env
   # Add your model-provider key to backend/.env
   uvicorn app.main:app --reload
   ```

2. In a second terminal, start the UI from the repository root:

   ```powershell
   npm run dev
   ```

3. Open `http://localhost:3000`. The API docs are at `http://localhost:8000/docs`.

For an API-only local run, SQLite is created in `backend/data/readcode.db`. Set `OPENAI_API_KEY` in `backend/.env` to enable assistant replies.

## Postgres and Redis

Run `docker compose up --build` from the repository root. This starts Postgres, Redis, and the API. Then run `npm run dev` in another terminal for the UI. Set `OPENAI_API_KEY` in the shell before starting Compose to enable chat:

```powershell
$env:OPENAI_API_KEY = "your-key"
docker compose up --build
```

## Scheduled agent tasks

Scheduled tasks use PostgreSQL queue rows and a separate `worker` container in `docker-compose.yml`. Run the API, worker, database, and shared workspace volume on an always-on VPS to keep tasks running when a browser or laptop is closed. Run `alembic upgrade head` before starting the worker. Keep the worker and API on the same persistent `WORKSPACE_DIR`, and give both the same model configuration and `CUSTOM_AGENT_ENCRYPTION_KEY`. The worker creates a new thread and `readcode/<thread-id>` branch for each occurrence, saves a checkpoint, and leaves changes for review; it does not push or merge.

The scheduler supports one-time, daily, weekly, and monthly local-time recurrence and stores started, completed, and failed notifications. A PostgreSQL lease lets another worker recover an interrupted run. The existing agent file tools are reused. Private GitHub cloning, dependency installation, and arbitrary terminal/test commands require a dedicated credential flow and an isolated command sandbox; these are not enabled for scheduled tasks. Do not claim unattended private-repository builds until those services are configured and tested on the VPS.

## API surface

- `GET /health/live` and `GET /health/ready`
- `POST /v1/auth/sign-up`, `POST /v1/auth/sign-in`, `GET /v1/auth/session`, and `POST /v1/auth/sign-out`
- `GET /v1/projects` and `POST /v1/projects`
- `POST /v1/chat` creates or continues a saved conversation

## Test the workspace

1. Install Git on the API host. For a local Python setup, install `backend/requirements.txt` again after updating. For Compose, rebuild the API image.
2. Start FastAPI and Next.js, then sign in and open `/workspace`. Add a project and create a thread. Set `OPENAI_API_KEY` in the backend environment to test assistant replies.
3. To test Git, add a GitHub or GitLab repository from the project source picker, clone it, and open a thread worktree. Connect a Git host account first for a private repository. Each thread starts on its own `readcode/<thread-id>` branch. The Files, Changes, Checkpoints, and Branches views share that worktree. Restoring a checkpoint requires a clean worktree and leaves the restored content staged for review.

Connect GitHub or GitLab in the project source picker or Repository panel with a personal access token. Readcode validates the account and encrypts the token with `CUSTOM_AGENT_ENCRYPTION_KEY`; the browser never receives it again. For GitHub fine-grained tokens, grant repository Contents (read/write) and Pull requests (read/write); private discovery also needs repository metadata. For GitLab, use a token with `api` scope for repository discovery and merge requests, plus repository read/write access. Disconnect removes the saved credential. Public Git URL cloning still works without an account.

Use Changes to stage or unstage individual paths, then commit staged files in Checkpoints. The existing checkpoint action still commits all changes. Branches creates isolated thread branches from a remote branch, switches among that thread's branches, and pulls fast-forward updates into a clean worktree. Push uses the connected account or a one-turn token and never force-pushes. Pull Requests lists GitHub PRs and GitLab MRs, supports create, edit, close, reopen, merge, and the existing file review/comment/CI tools. Merging checks the reviewed head SHA again. AI can suggest commit messages and request descriptions from local changes and recent commits. The agent can inspect/edit files, checkpoint, and push when requested. Git credentials are kept out of model messages.

`WORKSPACE_DIR` selects the server directory for clones and worktrees. Compose keeps it on a named volume. Use a versioned database migration with `alembic upgrade head` for databases managed by Alembic. A local development API also creates any new tables on startup.

Threads retain their messages, task status, and model selection. Configure OpenAI, Anthropic, Google Gemini, Groq, or xAI Grok using the keys and model lists in `backend/.env.example`. For Docker Compose, set the same variables in the shell or the root Compose environment file. Server-funded models require an active Plus or Pro account plan; users can add personal API keys on any plan. To add a custom endpoint, set `WORKSPACE_AGENTS` to a JSON object mapping a short ID to `label`, `model`, `base_url`, and `api_key`. Set `protocol` to `anthropic` for a Claude Messages endpoint. Different threads can request replies at the same time.
Users can also add their own agent from the profile panel at the bottom of the workspace sidebar. Its API key is encrypted before storage and is never returned by the API. In production, set `CUSTOM_AGENT_ENCRYPTION_KEY` to a persistent Fernet key shared by every API replica; development creates a local key in the configured workspace directory. Keep that key across restarts to retain access to saved agents. Custom endpoints use HTTPS, with HTTP allowed only for localhost.

The workspace sidebar shows provider-reported tokens and estimated USD costs for your account. Readcode records successful chat and action-suggestion completions after the usage feature is installed. Set `MODEL_PRICES` in the API environment to map model IDs to `input` and `output` USD rates per million tokens. Estimates use the rates in effect when each request is recorded and use flat rates for cached tokens. Set `DAILY_TOKEN_BUDGET`, `WEEKLY_TOKEN_BUDGET`, `DAILY_COST_BUDGET_USD`, or `WEEKLY_COST_BUDGET_USD` to display informational budgets for each account. They reset at midnight UTC daily or Monday at midnight UTC, respectively. Provider quotas apply to the API keys shared by the deployment.

Open **Workspace actions** in the workspace header to open the repository website or GitHub Issues, list the selected worktree's files, or inspect Git status and recent commits. With an available model, **Suggest action** proposes one of those actions for you to review. Approve it to run, then optionally add text output to your draft.

### Workspace shortcuts and credentials

Open the shortcuts panel and choose a row or press its letter while the list is focused. **Browser** and **Device** preview a running localhost app or deployed HTTPS URL; they do not start the project's server. Sites that forbid framing must be opened in a new tab. **Terminal**, **Files**, and **Diff** use the selected thread's worktree. **Pull Requests** uses the connected Git account for private repositories and can link a request to a thread under **Linked Pull Requests**. **Side Chat** saves a separate conversation for the selected thread and uses its model selection.

- Set `OPENAI_API_KEY` in `backend/.env` for the default model and Side Chat. You can also set the key and model ID for Anthropic, Gemini, Groq, or xAI using [the environment example](backend/.env.example), then pick that model in the workspace.
- Browser previews, Git worktree tools, and public pull requests need no API key. Model pricing and token budgets use the optional settings above.
- Google or GitHub sign-in uses the corresponding OAuth credentials below. For local development with Compose, run `docker compose --env-file backend/.env up --build` to load your backend settings.

Open `/sign-up` to make an email and password account, or `/sign-in` to resume a session. The Next.js server calls FastAPI at `http://127.0.0.1:8000` by default and keeps the session token in an HTTP-only cookie. Set `READCODE_API_URL` on the Next.js server if FastAPI runs elsewhere. Set `READCODE_APP_ORIGIN` to the public HTTPS origin when running behind a reverse proxy.

API clients can send the token from sign-in or sign-up as `Authorization: Bearer <token>`. Projects and conversations are scoped to the account. Development API clients can still use a temporary `X-User-ID` for existing local data. Use HTTPS and set `REDIS_URL` for production account-attempt limits.

### Google and GitHub sign-in

1. Register a [Google web OAuth client](https://developers.google.com/identity/openid-connect/openid-connect) and a [GitHub OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app). For local development, register these callback URLs:

   | Provider | Callback URL |
   | --- | --- |
   | Google | `http://localhost:3000/api/account/oauth/google/callback` |
   | GitHub | `http://localhost:3000/api/account/oauth/github/callback` |

2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET` in `backend/.env`. Set `OAUTH_APP_ORIGIN` to the frontend origin, and register callbacks on that same origin. On a deployed frontend, set `READCODE_APP_ORIGIN` to match. Use HTTPS outside local development.
3. Run `alembic upgrade head` on a database already managed by Alembic. Restart FastAPI. For Compose, use `docker compose --env-file backend/.env up --build` to pass in the OAuth settings.

An account created with a provider signs in with that provider. If the email is already registered with another method, users are prompted to use their original method.

## Universal Notch desktop app

1. Start Next.js and FastAPI as above. Run `alembic upgrade head` on the backend database for the account-scoped activity feed and approval records.
2. On Windows or macOS 13+, run `npm ci --prefix desktop` and `npm run start --prefix desktop` from the repository root. macOS development requires Xcode Command Line Tools. The development shell opens `http://localhost:3000` by default. For another deployment, set `READCODE_DESKTOP_ORIGIN` to its HTTPS origin.
3. Sign in to Readcode in the desktop workspace. Click **Open Notch** in the top-right toolbar to hide the main window and open the notch with your current project and thread. Send a prompt there, or choose **Return to Readcode** to restore the window. The notch hides while the workspace is focused. Click the notch to expand it and press Escape to collapse it.

Windows creates a transparent floating window centered in the active workspace monitor's work area. The macOS geometry helper reads AppKit's screen safe area and the unobscured rectangles beside the camera housing. On a matching screen, a narrow, click-through window aligns to the camera housing and the controls sit flush against its lower edge. If macOS constrains the narrow window below the menu bar, the shell hides it and keeps the controls anchored to that edge. Without valid housing geometry, the shell uses the available work area for a floating fallback. [Apple AppKit screen geometry](https://developer.apple.com/documentation/appkit/nsscreen/visibleframe) · [Electron window bounds](https://www.electronjs.org/docs/latest/api/browser-window#winsetboundsbounds-animate)

The notch can start a workspace model request, show actual running and finished requests, change the model selected for a thread's next request, open a thread, approve or reject persisted workspace suggestions, and show public GitHub or GitLab pull request changes and published CI checks. Feed updates are polled. Model progress is indeterminate while the provider responds. Terminal activity covers the existing Git status and recent-commit action. The current backend lacks a resumable agent runtime and a personal GitHub notifications connection, so pause and resume and personal notifications require those integrations.

To build installers, set `READCODE_DESKTOP_ORIGIN` to the production HTTPS origin and run `npm run package --prefix desktop` on the target OS. Output goes to `desktop/dist`. Provide the release signing credentials to electron-builder for distribution, including Apple notarization credentials for macOS. The origin is embedded in the installer, so users only need to sign in. Email sign-in uses the existing desktop workspace flow. OAuth providers that require a system browser need a separate desktop sign-in handoff. [Electron distribution](https://www.electronjs.org/docs/latest/tutorial/application-distribution) · [Google OAuth browser policy](https://developers.google.com/identity/protocols/oauth2/policies)

Run `npm test --prefix desktop` for window placement tests. Release verification also needs a Windows multi-monitor setup and a physical notched MacBook to check focus, window layering, Spaces, and menu bar behavior.

## Scaling path

The API is stateless between requests, uses async I/O, bounded Postgres connection pools, shared Redis counters, and externalized conversation state. Run multiple API replicas behind a load balancer and size each replica's DB pool against the Postgres connection budget. The current pool is 20 connections plus 10 overflow per process. Keep model calls outside database transactions and move repository cloning/indexing into a durable worker queue before enabling it for users. A 1,000-user target needs load testing against the selected model provider, database, and deployment limits; this starter does not claim a measured capacity yet.

Before production, configure production secrets, run `alembic upgrade head` as a release step, add a durable job queue for indexing, and test capacity with realistic traffic. `APP_ENV=production` enables trusted-host checks and disables development identity.
