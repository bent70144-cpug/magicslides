# MagicSlides alternative: tech stack

This document describes what magicslides.app does, what to build first, and which technologies to use. Facts about MagicSlides come from its landing page, pricing section, API docs, clone-slides page and llms.txt, read on 30 Nov 2026. Anything I inferred is marked as an inference.

This version is written for your setup. The front ends are Vite and Astro, the API is Fastify, hosting is Cloudflare plus Render, payments run on Dodo Payments, and the slides product lives in one monorepo next to your other SaaS products.

## 1. What MagicSlides does

MagicSlides is an AI presentation maker. A user gives it a topic, text or a file, and it returns a finished, designed deck that can be edited in a web editor and exported. The core loop has three steps: input, AI generation, edit and export.

### Inputs it accepts

- Topic or a prompt
- Pasted text or a summary
- Website URL
- PDF, DOCX, Excel, Markdown
- Images, audio, video
- YouTube link
- An existing PowerPoint, used as a template
- Decks from Gamma and Tome, converted into its own format

### Outputs

- Editable deck in the MagicSlides web editor
- PPTX, PDF and Google Slides on all paid plans
- PNG, JPG and HTML on the top plan
- MP4 from a deck, through a separate converter tool
- Password-protected share link with view analytics

### Features around generation

| Feature | What it does |
| --- | --- |
| Slide types | Pros and cons, timeline, SWOT, metrics, list, three column, bullets with image |
| Templates and design presets | Hundreds of templates plus design system presets, shown as full multi-slide decks |
| Languages | Content generation in 136+ languages |
| Images | Google image search, Wikipedia data, and AI image generation as an add-on |
| Model choice | On the top plan the user picks the LLM and the image model |
| Magic Write and Ask AI | Rewrite or edit the text of a selected element inside the editor |
| AskPPT | Chat with a presentation |
| Clone slide | Upload a screenshot, get the same slide rebuilt as real text, shapes and colors |
| Credits | Each deck and each clone uses one monthly presentation credit |

### Where it is available

Web app, iOS, Android, Google Slides add-on, PowerPoint add-in, Chrome extension, Figma plugin, ChatGPT GPT, Telegram bot, Zapier, a REST API with a CLI, and an MCP server that Claude, ChatGPT, Cursor and others can call.

### Business model

Three monthly plans at $8, $16 and $29. Limits are presentations per month and slides per deck. A fixed-price "done by us" designer service sits on top. The API has per-hour rate limits by plan.

### Side products you should not copy

QR code generator, quiz maker, certificate maker, printable calendar, coloring pages, LinkedIn post generator, Magic Sheets, Magic Docs, Magic Talks and Magic Canvas. They are separate products sharing one login. None of them helps a presentation tool win.

### What the site shows about its implementation

These are inferences from URLs and API responses, not confirmed facts.

- The web app is Next.js, because image URLs use the `/_next/image` path.
- Assets sit on Cloudflare Images and Cloudflare R2.
- Billing runs on Stripe.
- Templates are HTML. The template previews are webp screenshots of HTML slides.
- The API response includes `tokenUsed` and `openAICallTime`, so at least one OpenAI model sits behind it.
- The MCP tool list includes `create_presentation_from_slots`, which suggests the AI fills named slots in a fixed layout and does not draw free-form slides.
- The MCP server uses Streamable HTTP with OAuth 2.1.

## 2. Scope for your version

Build in this order. Do not start phase 2 before phase 1 produces decks people would actually present.

| Phase | Build | Skip for now |
| --- | --- | --- |
| 1, MVP | Topic and pasted text to deck. 8 layouts, 3 themes. Web editor with text edit, reorder, delete, theme switch. PPTX and PDF export. Login, credits | Everything below |
| 2 | PDF, DOCX, URL and YouTube input. Stock and AI images. Slide-level regenerate and Magic Write. Google Slides export. Dodo Payments billing. Public API with keys | Mobile apps, add-ons |
| 3 | Clone slide from screenshot. Import a PPTX as a template. AskPPT. MCP server. Chrome extension. Free PPTX to PDF tool page | Collaboration |
| 4 | Real-time collaboration. Share links with analytics. Google Slides, PowerPoint and Figma add-ons. Mobile apps | Side products |

Audio and video input are not in any phase. MagicSlides offers them, but they add speech to text cost and long jobs for little value in a first product.

## 3. Architecture

```
Cloudflare
  slides-site   Astro        marketing, pricing, free tool pages, docs
  slides-app    Vite, React  editor and dashboard, static files
  R2                         uploads, slide images, exported files
      |
      |  HTTPS, Clerk session token
      v
Render, one private network
  slides-api      Fastify web service      decks, jobs, webhooks, SSE
  slides-worker   Node background worker   BullMQ jobs, LLM calls, Playwright, PptxGenJS
  slides-py       FastAPI private service  PDF, DOCX and web parsing, PPTX reading, OCR
  gotenberg       Docker private service   PPTX to PDF with LibreOffice
  Redis           Render Key Value, for BullMQ and progress events
      |
      +--> Neon Postgres, Clerk, Dodo Payments, LLM providers, image providers
```

The browser calls slides-api. The API checks credits, writes a job row, adds the job to the queue and returns the job id. slides-worker runs the job. When it needs a document read or a PPTX converted, it calls slides-py or gotenberg over the private network. The worker saves files to R2 and publishes progress to Redis. slides-api streams that progress to the browser over server-sent events.

The two front ends are static files, so deploying or restarting the API never takes them down.

## 4. Stack by layer

| Layer | Choice | Reason | Alternative |
| --- | --- | --- | --- |
| Languages | TypeScript for web, API and worker. Python for document tools | TypeScript shares the slide schema everywhere. Python has the best parsers | None |
| Monorepo | pnpm workspaces, Turborepo | Shared packages across SaaS products, cached builds, small Docker images with `turbo prune` | Nx |
| Editor app | Vite, React, TanStack Router, TanStack Query | The editor sits behind login, so it needs no server rendering | None |
| Marketing site | Astro, Starlight for the docs | Fast static pages for SEO, React islands for live demos | Next.js |
| API | Fastify, fastify-type-provider-zod, @fastify/swagger | Zod schemas validate requests and generate the OpenAPI file | Hono |
| API client | openapi-typescript with openapi-fetch | Typed client generated from the API, no hand-written types | ts-rest |
| Editor state | Zustand with Immer patches | Patches give undo and redo for free | Redux Toolkit |
| Slide rendering | HTML and CSS stage, 1920 by 1080 | The same markup drives the editor, PDF, PNG and thumbnails | Konva canvas |
| Element transform | react-moveable | Drag, resize, rotate, snap guides | Custom handles |
| Text editing | Tiptap | JSON document that maps to PPTX text runs | Lexical |
| Charts | Recharts for display, PptxGenJS native charts for export | Exported charts stay editable in PowerPoint | Chart.js |
| Database | Postgres on Neon | JSONB fits decks, relational fits credits and billing. A branch gives each pull request its own database | Render Postgres |
| ORM | Drizzle | Types follow the schema, plain SQL migrations | Prisma |
| Queue | BullMQ on Render Key Value | Retries, concurrency limits, progress events. Set the eviction policy to noeviction, BullMQ needs it | Temporal |
| Python service | FastAPI, managed with uv | Typed endpoints and an OpenAPI file for a generated TypeScript client | Flask |
| PDF text | pypdfium2 or Docling | Permissive licenses. PyMuPDF is fast but AGPL | PyMuPDF with a commercial license |
| Web page text | trafilatura, Firecrawl as a hosted option | Strong article extraction | Mozilla Readability |
| OCR | Vision LLM first, PaddleOCR later | No heavy model to host at the start | Google Document AI |
| PPTX read | python-pptx | Mature library for opening templates and masters | Aspose.Slides |
| PPTX write | PptxGenJS | Writes native text, shapes, images and charts | python-pptx |
| PPTX to PDF | Gotenberg, which runs LibreOffice | Free, one container, simple HTTP API | Aspose.Slides, Microsoft Graph |
| HTML to PDF and PNG | Playwright in the worker | Prints the same HTML the editor shows | Cloudflare Browser Run |
| Image processing | sharp | Fast and reliable for crops, resizes and color sampling | None |
| Object storage | Cloudflare R2 with presigned uploads | Browsers upload straight to R2, so the API never carries file bytes | S3 |
| Auth | Clerk, with @clerk/fastify on the API and Clerk's React SDK in the Vite app | Hosted sign in, sessions and user management, with no auth code to maintain | None |
| Payments | Dodo Payments with its TypeScript SDK | Merchant of record, so tax and invoices are handled | None |
| LLM access | Vercel AI SDK in packages/llm | One interface for every provider, schema-checked JSON | LiteLLM |
| Images | Unsplash, Pexels, fal.ai for AI images | Clear licenses, pay per AI image | Brave Image Search |
| Email | Resend | Simple API | Postmark |
| Monitoring | Sentry, PostHog, Langfuse | Errors, product analytics, LLM cost per deck | OpenTelemetry |
| Hosting | Cloudflare for static files and R2. Render for containers | See section 6 | Azure Container Apps in place of Render |

## 5. Monorepo layout and sharing rules

```
repo/
  render.yaml             Render blueprint for every container service
  turbo.json
  pnpm-workspace.yaml
  apps/
    slides-site/          Astro
    slides-app/           Vite, React
    slides-api/           Fastify
    slides-worker/        Node worker
    slides-py/            FastAPI, managed with uv
    otherapp-app/         your other SaaS products follow the same pattern
    otherapp-api/
  packages/
    auth/                 Clerk helpers, webhook handler, user sync
    billing/              Dodo Payments wrapper, webhook handler, credit ledger
    db/                   Drizzle client, shared core tables, migration runner
    llm/                  model config, retries, cost logging
    queue/                BullMQ helpers, job types
    storage/              R2 client, presigned upload helpers
    ui/                   shared React components, Tailwind preset
    config/               tsconfig, eslint, env schema
    slides-schema/        Zod slide schema
    slides-layouts/       layout components and themes
    slides-exporters/     PPTX and PDF code
    slides-prompts/       versioned prompts and eval cases
    slides-py-client/     TypeScript client generated from the slides-py OpenAPI file
```

### Rules

- Apps import packages. Packages never import apps.
- A product never imports another product's packages. If two products need the same code, move it into a package with no product name.
- Shared packages have plain names such as auth and billing. Product packages start with the product name.
- Every deployable has its own Dockerfile or wrangler config and its own environment variables.
- Do not read `process.env` inside packages. Each app parses its env once with the schema from `packages/config` and passes values in.

### Deploying from one repo

- `turbo prune slides-api --docker` produces a build context with only that app and the packages it uses. Images stay small and builds stay fast.
- Set a root directory and build filters on each Render service, so a commit that only touches another SaaS product does not redeploy slides. A change in a shared package should redeploy every service that uses it.
- Cloudflare builds each front end from its own app folder with its own wrangler config.
- slides-py is a uv project. Give it a small `package.json` with scripts that call uv, so Turborepo can still cache and filter it.
- Generate `slides-py-client` from the FastAPI OpenAPI file in CI, so the worker calls Python with real types.

### Database and login across products

Use one Neon project with one schema per product, plus a `core` schema for things every product shares. That gives your customers one login and one billing relationship across your SaaS products, and it keeps the credit ledger in one place. The cost is a shared blast radius. If you would rather keep products fully isolated, use one Neon project per product and keep Clerk as the shared login. Choose before launch, because changing later hurts.

Clerk handles sign in. Use one Clerk application for all your products, so a customer has one account. Products on subdomains of one root domain can share the session. Products on different root domains need Clerk's satellite domains, so check that feature and its plan before you choose domains. In Fastify, register `clerkPlugin` and read the user with `getAuth`. Configure CORS to allow credentials from your app origins only.

### Syncing Clerk users

Clerk stays the source of truth for users. Keep a `core.users` table keyed by the Clerk user id, so your credits, decks and jobs can join to it. Fill it from Clerk webhooks, which Clerk delivers through Svix. `@clerk/fastify/webhooks` has a `verifyWebhook` helper for the signature check. Make the handler idempotent. Webhooks can arrive late, so if a request comes from a signed-in user with no row yet, create the row on the spot.

## 6. Hosting

| Part | Where | Why |
| --- | --- | --- |
| slides-site, Astro | Cloudflare | Static pages on a global CDN. Use the Cloudflare adapter only for pages that need server rendering, such as public share links with social previews |
| slides-app, Vite | Cloudflare | Static assets, nothing to run |
| R2 | Cloudflare | Uploads, images and exports with no egress fees |
| slides-api, Fastify | Render web service | Fastify is built for long-running Node servers |
| slides-worker | Render background worker | Long jobs and Chromium |
| slides-py | Render private service | Python needs a normal container, and it should have no public URL |
| gotenberg | Render private service | Run the official Docker image |
| Redis | Render Key Value | Same private network as the API and worker |
| Postgres | Neon | Managed Postgres with branching |

### Why not everything on Cloudflare Workers

Fastify targets Node servers, and Workers is a different runtime. Hono is the framework made for it. Generation jobs also run for tens of seconds, and Chromium, LibreOffice and Python parsers need real containers. So the API and workers belong on a container host.

Cloudflare does run headless Chrome as a service. Playwright support is generally available, and a PDF endpoint exists. You can move PNG and PDF export there later to remove Chromium from your worker. Test that your fonts load before you switch.

### Azure

Use Azure only if you have credits or a customer requires it. Then replace the Render parts with Azure Container Apps, Azure Database for PostgreSQL and Azure Cache for Redis. Keep Cloudflare for the static sites and R2 either way. Do not split the API, worker and database across two clouds, because private networking and data transfer costs get ugly.

### Render notes

- Use always-on paid instances for the API and worker. Instances that sleep break server-sent events and queued jobs.
- Give the worker at least 2 GB of memory for Chromium, and check the instance sizes on the current Render plans.
- Keep slides-py and gotenberg as private services. Authenticate calls to slides-py with a shared secret header.
- Define everything in `render.yaml`, so a new environment takes minutes.

### Neon notes

- Create the Neon project in the region closest to your Render region. The API talks to the database on almost every request, so a distant region adds delay to every call.
- Use the pooled connection string, the one with `-pooler` in the host, in slides-api and slides-worker. Use the direct string only for migrations.
- The API runs on a long-lived Node server, so the plain `pg` driver with Drizzle is enough. Neon's serverless driver is meant for edge runtimes such as Workers, and you do not need it here.
- Compute can scale to zero when idle, and the first query after a pause is slower. Check which plans let you turn this off, and turn it off for production.
- Make a Neon branch for each pull request and run migrations there first. A failed migration then never touches production data.

## 7. Billing with Dodo Payments

Dodo Payments is a merchant of record. It sells to the customer as the legal seller and handles payment, tax and invoices, so you do not need Stripe or Razorpay for the first version. Read its merchant of record page to see what stays with you. It supports subscriptions, usage-based billing, credit-based billing and seat-based billing.

### Design

1. `packages/billing` wraps the Dodo TypeScript SDK and exports `createCheckout`, `handleWebhook` and `getEntitlements`. Every SaaS product in the repo uses it.
2. A config file maps your own plan keys, such as `slides_pro_monthly`, to Dodo product ids for test and live. Each product registers its own products in the same Dodo account.
3. The webhook route in Fastify needs the raw request body, because the signature check runs on the exact bytes. Add `fastify-raw-body`. Verify with the SDK's webhook helper, then insert the event id into `webhook_events` with a unique constraint. If the insert fails, you already handled that event, so return 200 and stop.
4. Respond to webhooks quickly. Put heavy work on the queue.
5. Pass the Clerk user id as metadata when you create the checkout, so a webhook can find the user.
6. Read the event names in the Dodo docs and map them to your own states. Do not guess them.

### Credits

Dodo can hold credit balances itself. For slides, keep the deck-credit ledger in your own Postgres anyway. A job must reserve credits before it starts and refund them if it fails, inside one database transaction. Dodo's webhook for a successful payment or renewal inserts a positive row. Pick one source of truth and do not run both.

### API billing

If you sell the public API per call, use Dodo's usage-based billing. After each successful API call, send a usage event with a stable event id, so a retry never double charges.

### Frontend

Dodo publishes a free open-source Billing SDK with React components, including pricing tables and subscription management. Use it in the Vite app. Send the customer to Dodo's hosted checkout and handle the return on a route in slides-app.

### Testing

Use Dodo's test environment and its CLI webhook listener while building. Dodo also publishes a demo repo showing a credit pack, a subscription and a usage-based flow, which is a good reference for your first integration.

## 8. Core design decisions

These five choices decide whether the product feels polished or broken. Settle them before writing UI.

### 8.1 One slide format for everything

Every deck is stored as JSON. The editor, the exporters, the clone feature and the API all read and write this one format.

```json
{
  "id": "pres_01",
  "version": 1,
  "title": "Why remote teams ship slower",
  "language": "en",
  "themeId": "midnight",
  "slides": [
    {
      "id": "s_01",
      "layout": "bullets-image",
      "slots": {
        "title": "Meetings fragment the day",
        "bullets": ["Average of 4 syncs per engineer", "Focus blocks shrink to 45 minutes"],
        "image": { "query": "empty meeting room", "assetId": null }
      },
      "overrides": {},
      "notes": ""
    }
  ]
}
```

A slide has a layout id and a set of named slots. The theme supplies fonts, colors and spacing. `overrides` holds per-element changes the user made by hand, such as a moved box or a changed color. Keeping slots separate from overrides lets you switch theme or layout later without losing the user's text.

Add a `version` field now. You will change this schema many times.

### 8.2 The AI fills slots and never draws

The LLM returns text for named slots. It does not return coordinates or colors. A layout is a React component with fixed positions, font sizes and limits, for example "title up to 60 characters, 3 to 5 bullets of up to 90 characters". This is the reason decks from a template system look consistent.

Start with these layouts: title, section header, bullets, bullets with image, two column, three column, big number, timeline, pros and cons, SWOT, quote, closing.

### 8.3 Fit text before export

Overflow is the most common defect in generated decks. Handle it in two places.

- The Zod schema rejects a slot that exceeds its character limit, and the generator retries that slide once with a shorter-text instruction.
- After rendering, the worker measures each text box in Chromium. If text overflows, it shrinks the font in 2 pt steps down to a minimum size, then trims the last bullet.

### 8.4 Map HTML elements to PowerPoint objects

Export does not screenshot the slide. It walks the slide JSON and emits one PptxGenJS call per element.

- The stage is 1920 by 1080 pixels. PowerPoint's 16:9 page is 13.333 by 7.5 inches, so 1 inch equals 144 pixels. Convert every position and size with that factor.
- Text uses the Tiptap JSON runs, so bold, italic and links survive.
- Charts become native PowerPoint charts.
- Gradients and complex shapes become a PNG fallback, flagged in the element so the editor can warn the user.

### 8.5 Fonts

Google Fonts do not travel inside a PPTX file. On a machine without the font, PowerPoint substitutes something else and the layout shifts. Two rules help.

- Offer a short font list per theme, and map each to an installed-everywhere fallback in the exporter, such as Arial, Calibri or Georgia.
- For the PDF export, embed the real fonts, because Chromium does this automatically.

Languages need font coverage too. Use Noto Sans families for Devanagari, Arabic, CJK and Thai, and support right-to-left layout for Arabic, Hebrew and Urdu from the first version. MagicSlides advertises 136+ languages, and font and direction bugs are where most of that claim breaks.

## 9. Generation pipeline

```
input
  -> ingest (to clean text)
  -> condense if over the token limit
  -> outline call (one LLM call)
  -> slide calls (parallel, one per slide)
  -> image fetch (parallel)
  -> validate, fit text
  -> save, stream to browser
```

1. Ingest converts any input to plain text plus a source title. See section 10.
2. Condense. If the text is longer than about 30k tokens, split it into chunks, summarize each, and join the summaries. Do not send a 100-page PDF in one call.
3. Outline. One call returns the deck title, a list of slide titles, the layout for each slide, and a one-line intent per slide. The user's slide count, language, tone and audience go into this call.
4. Slide calls. One call per slide, run in parallel, each returning only that slide's slots as validated JSON. Parallel calls make a 10-slide deck finish in the time of one slide, and a failure retries one slide and not the deck.
5. Images. Each slide returns an image search query. Fetch from the stock provider first. Use AI generation only when the user asks for it, because it costs money and takes 5 to 20 seconds per image.
6. Validate and fit text, then save.
7. Stream. Send each finished slide to the browser over server-sent events so the user sees the deck build.

Model use. Run the outline on a cheaper model and the slide content on a stronger one. Put the model name in config, not in code, so you can swap providers when prices change. Log tokens and dollar cost per deck from day one. As a rough estimate, a 10-slide deck is about 4k to 8k output tokens across all calls. Check that number in your own logs.

## 10. Input ingestion

| Input | Tool | Runs in |
| --- | --- | --- |
| Topic or pasted text | None | slides-worker |
| PDF with text | pypdfium2, Docling for layout-heavy files | slides-py |
| Scanned PDF or image | Vision LLM first, PaddleOCR when volume justifies it | slides-worker, slides-py |
| DOCX | Pandoc or mammoth | slides-py |
| Excel and CSV | pandas, or SheetJS in the worker | slides-py |
| Markdown | remark | slides-worker |
| Website URL | trafilatura, Playwright fallback for pages that need JavaScript | slides-py, slides-worker |
| YouTube | yt-dlp captions. If a video has none, return a clear error | slides-py |
| PPTX | python-pptx | slides-py |

The worker sends an R2 file key to slides-py and gets back JSON with the text, a title and page numbers. slides-py never touches the database and has no public URL.

Start without PaddleOCR and Docling. Both are heavy, with large images and a lot of RAM. A vision LLM handles scanned files well enough at first. Cap file size and length per plan.

## 11. Export

| Format | Method | Runs in | Phase |
| --- | --- | --- | --- |
| PDF | Playwright prints each slide at 1920 by 1080 and merges the pages | slides-worker | 1 |
| PPTX | PptxGenJS from slide JSON | slides-worker | 1 |
| PNG and JPG | Playwright screenshot per slide | slides-worker | 2 |
| Google Slides | Upload the PPTX to Drive with conversion, or build through the Slides API `batchUpdate` | slides-worker | 2 |
| PPTX to PDF for uploaded files | Gotenberg, which runs LibreOffice | gotenberg | 3 |
| HTML | Self-contained page with the slide stage and keyboard navigation | slides-worker | 3 |
| MP4 | PNG frames with ffmpeg, optional text to speech narration | slides-worker | 4 |

Your own decks go to PDF from the HTML renderer, so the PDF matches the editor exactly. A PPTX to PDF converter is only for files users upload, such as a free tool page or a template import. Install the fonts you use into the Gotenberg image, because LibreOffice substitutes missing fonts and the layout shifts. If users complain about fidelity, swap the call for Aspose.Slides or the Microsoft Graph conversion behind the same function.

Test PPTX output by opening it in real PowerPoint, Google Slides and Keynote. LibreOffice rendering hides problems that PowerPoint shows.

## 12. Clone slide from a screenshot

This is the hardest feature and the one that separates MagicSlides from simple generators. MagicSlides says it detects text, shapes, icons, colors and layout from an image, then rebuilds them as editable elements. Here is a pipeline that does the same.

1. Preprocess. Let the user crop to the slide. Auto-detect the slide rectangle and trim browser bars. Resize to 1920 pixels wide.
2. Text boxes. Run PaddleOCR or Tesseract in the Python service to get exact text and bounding boxes. LLMs are poor at pixel coordinates, so do not ask a vision model for positions of text.
3. Structure. Send the image and the OCR boxes to a vision LLM. Ask it for a list of elements with type (text, rectangle, rounded rectangle, line, icon, image), fill, border, corner radius, font weight, alignment and reading order. Give it the OCR boxes so it refers to them by id.
4. Colors. Sample real pixel colors with sharp at each element's bounds. Do not trust the model's hex values.
5. Images and icons. Crop the region with sharp and store it as an image element. Phase 3 can swap known icons for matching vector icons.
6. Fonts. Match to the nearest Google Font from a fixed list of about 30 families, using the model's guess for family style and the OCR height for size.
7. Assemble the slide JSON, render it in Chromium, and compare it to the original with SSIM. If the score is low, send both images back to the model once with the difference and ask for corrections.

Store the cloned result as normal slide JSON, so every editor feature works on it with no extra code.

## 13. Data model

```
core schema, shared by every product
users             id, clerk_user_id (unique), email, name, created_at
subscriptions     id, user_id, product, dodo_subscription_id, plan, status, period_end
credit_ledger     id, user_id, product, delta, reason, job_id, created_at
webhook_events    id, provider, event_id (unique), type, received_at, processed_at
api_keys          id, user_id, product, key_hash, label, last_used_at

slides schema, only slides-* apps touch it
presentations     id, user_id, title, language, theme_id, schema_version,
                  content jsonb, status, share_token, share_password_hash,
                  created_at, updated_at
assets            id, user_id, presentation_id, kind, storage_key, mime,
                  width, height, source, license
themes            id, name, tokens jsonb, fonts jsonb
layouts           id, name, slot_schema jsonb, component_key
templates         id, name, theme_id, slides jsonb, tags
jobs              id, user_id, type, input jsonb, status, progress,
                  result jsonb, error, cost_cents
share_views       id, presentation_id, viewer_id, viewed_at
```

Store the deck as one JSONB document in `presentations.content` for the first version. It loads faster and versions more simply. Move to a `slides` table only when you need per-slide collaboration.

Use a credit ledger with signed rows, not a counter column. A ledger lets you refund a failed job and answer billing disputes. The `product` column lets one ledger serve every SaaS product in the repo.

## 14. Public API and MCP server

REST endpoints, mirroring what MagicSlides exposes.

```
POST /api/v1/presentations          body: topic | summary | url | youtubeUrl | pdfUrl | docxUrl,
                                    slideCount, language, template, imageForEachSlide
GET  /api/v1/presentations/:id      returns slide JSON and export links
POST /api/v1/presentations/:id/exports   body: format
GET  /api/v1/jobs/:id               status and progress
```

- Authenticate with an API key sent as a bearer token. Store only a hash of the key.
- Rate limit by plan with `@fastify/rate-limit` backed by Redis.
- Generate the OpenAPI document from the route schemas with `@fastify/swagger`, so docs never drift. Publish it on the Astro docs site built with Starlight.
- Support a webhook callback for long jobs. Polling alone wastes requests.

MCP server.

- Use the official `@modelcontextprotocol/sdk` with the Streamable HTTP transport.
- Tools: `list_templates`, `create_presentation`, `get_presentation`, `update_presentation`.
- Authenticate with OAuth 2.1. Clerk can act as the authorization server, and `@clerk/mcp-tools` has helpers for the protected resource metadata and the server side.
- Return the editor link and the export links in every result, so a chat client can show them.

## 15. Cost and infrastructure notes

- The biggest cost is LLM tokens, then AI images, then Chromium compute for exports. Track all three per deck.
- Cache stock image search results by query for a week. Many decks share queries.
- Cache generated PDFs and PPTX files by a hash of the deck JSON, so a second download costs nothing.
- Limit each Chromium worker to a few concurrent pages. One heavy export can use over 500 MB of RAM.
- Free tier. Give 1 or 2 watermarked decks with a low slide cap. MagicSlides gates by presentations per month, slides per deck and export formats, which are easy to enforce with the credit ledger.
- Put a hard daily spending cap on each LLM provider key before launch.

## 16. Risks

- Template and brand copying. Do not reuse MagicSlides templates, images, text or name. Design your own layouts and themes.
- Clone slide and copyright. Users can upload other people's designs. Add terms that make the user responsible, and use the feature as a layout starter, not for reproducing branded decks.
- Image licenses. Stock providers have attribution rules. Store the source and license in the `assets` table. Do not scrape Google Images for a paid product.
- YouTube and web scraping. Transcript extraction can break or conflict with the platform's terms. Keep it optional and replaceable.
- User data. Uploaded PDFs often hold private documents. Delete uploads after processing, say so in the privacy policy, and keep provider settings that disable training on your data.
- Prompt injection. A web page or PDF can contain instructions aimed at the model. Treat ingested text as data, validate all output against the schema, and never let model output run code or fetch URLs.
- Library licenses. Check each license before you add a dependency to a paid product. PyMuPDF is AGPL, so use pypdfium2 or Docling for PDF text unless you buy a commercial license.

## 17. First two weeks

1. Create the monorepo with pnpm and Turborepo. Add slides-api with one health route, slides-app, slides-site and `packages/slides-schema`. Deploy all three to Cloudflare and Render before writing features, to prove the pipeline.
2. Write the Zod slide schema and 4 layouts.
3. Render a hard-coded deck in slides-app at 1920 by 1080, scaled to fit.
4. Write the outline and slide-fill prompts, and run them from a script against 10 topics.
5. Export that deck to PPTX with PptxGenJS and open it in PowerPoint.
6. Add the Neon tables, Clerk sign in with the webhook sync, the job queue and the progress stream.
7. Build the editor with text edit, reorder and theme switch.
8. Add PDF export, the credit ledger, and Dodo checkout with the webhook handler in test mode.

Ship to ten real users after step 8 and watch what they change by hand. Those edits show which layouts and limits you got wrong.
