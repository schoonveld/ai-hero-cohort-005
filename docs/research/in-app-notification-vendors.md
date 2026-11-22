# In-app notification vendors for Cadence

Research for [#2](https://github.com/schoonveld/ai-hero-cohort-005/issues/2), under map [#1](https://github.com/schoonveld/ai-hero-cohort-005/issues/1).

**All pages fetched 2026-11-21** unless noted. Every claim below carries the URL it came from. Where a vendor's own page did not state something, this file says so rather than guessing — "not stated" is a finding, not a gap to fill with a blog post.

**No winner is picked here.** That is [#3](https://github.com/schoonveld/ai-hero-cohort-005/issues/3)'s job. This file is facts only.

> Convention note: the repo had no existing home for research notes (only `docs/adr/` and `docs/agents/`), so this went in a new `docs/research/`.

## Why these criteria

Ranked in the ticket's priority order:

1. **Prebuilt React inbox** — bell, feed, unread count, read/seen state, real-time, out of the box. Dominant criterion: it decides how much UI Cadence writes.
2. **Free-tier limits** — volume, recipients, feed retention, what paywalls.
3. **API ergonomics** for a React Router / Node server — notify call, lazy recipient upsert, typing, local dev.
4. **Self-host** — and whether it is a real escape hatch.

Plus, per the ticket: what recipient data is **required** vs merely **accepted**, and whether the feed is **queryable server-side** or React-component-only.

Two standing decisions from #1 bear on how to read this:

- **The vendor owns the store and read state.** No Drizzle table in v1 — so **feed retention is a product requirement, not an operational detail.** A short retention window silently deletes Cadence's only copy.
- **Recipients are upserted lazily at notify time**, keyed on the Cadence user id, minimum data. So "can I create a recipient inline in the trigger call?" is a hard gate, not a nice-to-have.
- **A local fallback must stand in for the vendor** so dev and tests never call it (mirroring `outboxTransport`). None of these vendors offer a local/offline mode, which means the fallback is Cadence's own code in every case — see [Local development](#local-development-is-cadences-problem-in-every-case).

---

## Comparison table

Ranked on criterion 1 first, then 2, 3, 4. **Ranking is on the criteria, not a recommendation.**

| | **Knock** | **Novu** | **SuprSend** | **Courier** | **MagicBell** |
|---|---|---|---|---|---|
| **1. Prebuilt React inbox** | `@knocklabs/react`. `NotificationFeedPopover`, `NotificationFeed`, `NotificationIconButton` (bell with unread/unseen count). Real-time; marks seen on popover open. Headless hooks available. **Prebuilt components `Yes` on Free.** | `@novu/react`. `<Inbox />` plus composable `Bell`, `Notifications`, `InboxContent`, `Preferences`. "automatically fetches user notifications and manages the real-time unread count displayed on the bell icon". Headless hooks. Free on all plans. | `@suprsend/react`. `<Inbox />` + `SuprSendProvider`; bell + unread badge, `markAsSeen`/`markAsRead`, feed socket. Headless `@suprsend/react-core`. "In-app components" **Included on Free**. | `@trycourier/courier-react` v9. `<CourierInbox />`, `<CourierInboxPopupMenu />`, `<CourierToast />`, `useCourier()`. Real-time socket, read/opened/archived sync across devices. **No bell component documented.** | `@magicbell/react`. `FloatingInbox`, `Inbox`, `InlineNotification`. Bell is the default `ButtonComponent` trigger. **No unread-count badge documented on the bell; no headless hooks found.** |
| **1b. Bell + unread count out of the box** | Yes, explicitly (`NotificationIconButton` "shows the current count of unread or unseen notifications") | Yes, explicitly | Yes (`bellComponent`, `badgeComponent`) | **Partial** — unread count is on the hook (`inbox.totalUnreadCount`) and in the inbox header; no bell component | **Partial** — bell trigger yes, count not documented |
| **2. Free tier volume** | 10,000 messages/mo | 10,000 workflow runs/mo | 10,000 notifications/mo | 10,000 sends/mo | **1,000 deliveries/mo** |
| **2b. Recipient cap** | None ("no limit on the number of recipients") | None stated; matrix says Subscribers "Unlimited" | None stated | Not stated | "Unlimited Users" |
| **2c. Feed retention (Free)** | **Unlimited** — "Feed retention … Unlimited" on all plans | **Not stated.** Pricing has an "Inbox feed retention" row but its Free value was unreadable in the flattened table. Activity-feed (admin log) retention is 24h on Free. **Verify at signup.** | **Not stated.** Only "Log retention: 30 days" (Free). | **1 year**, including archived | **Not stated on any page read** |
| **2d. Notable paywalls on Free** | Translations (i18n), remove-branding, per-tenant branding/prefs, SAML, audit logs. **Preferences are `Yes` on Free.** Log retention 30d. | **Remove-branding is paid.** 5 workflows, 2 environments, 3 team members. | **Branding shown on Free.** **Batching, digests, channel/category Preferences, Objects, multi-tenant are all `Not included` on Free *and* Essentials — Business ($250/mo) only.** | Inbox not named in the Free column at all (see caveat). Device Preview is a $20/mo add-on. | None marked; homepage claims "Access to all features" |
| **2e. Next tier** | Starter $250/mo, 50k msgs | Pro from $30/mo, 30k runs | Essentials $100/mo, 50k | Business $0.005/send from send #1 (50k ≈ $250) | Startup $249/mo, 50k |
| **3. Lazy recipient upsert at notify time** | **Yes, explicitly named.** "This enables lazy recipient creation within Knock" | **Yes, explicitly named** ("Just in time"). "Novu upserts subscriber details on every trigger" | **Yes.** "the recipient will be automatically created in the SuprSend database in the background" | **No for profiles.** "A send looks up an existing profile, it doesn't persist one from the `to` object." Inline values merge "for that message only". **Inbox is the exception — sign-in registers the user.** | **Yes.** Upsert documented, "You can do this in the request to create notifications" |
| **3b. Required recipient data** | **`id` only.** `email`/`phone_number` required only for those channels | **`subscriberId` only** | **`distinct_id` only** (`$inbox` is server-generated) | **None — the `user_id` *is* the address.** "Inbox \| none. The `user_id` is the address" | **`external_id` or `email`** — one of the two; `external_id` "cannot be changed or unset" once set |
| **3c. Node SDK** | `knock-node` (Node.js + TypeScript). `POST /v1/workflows/{key}/trigger`, max 1000 recipients, no bulk trigger | `@novu/api`, `new Novu({ secretKey })`, `novu.trigger({...})`. `POST /v1/events/trigger`, max 100 recipients | `@suprsend/node-sdk`, `new Suprsend(key, secret)`. `POST /trigger/`, max 100 recipients. **TS typing not stated in docs** | `@trycourier/courier` v7+, `client.send.message(...)`. `POST /send`. Idempotency-Key supported | `magicbell-js`, `client.broadcasts.createBroadcast(...)`. `POST /v2/broadcasts`, 1–1000 recipients |
| **3d. Local dev / offline mode** | **None found.** Hosted dev environment + `settings.sandbox_mode` (still an API call) | **None verified.** `novu dev` is a *tunnel* — `bridgeUrl` "Must be a publicly reachable https URL — private or localhost addresses are rejected". Keyless `<Inbox />` for testing (24h, not real subscribers) | **None documented.** Staging environment + 1-month Sandbox trial | **None.** Test environment with its own keys. Test-env sends **count against quota** | **None found** |
| **4. Self-host** | **No.** No self-host, no OSS server. Enterprise "Dedicated infrastructure" only | **Yes, genuinely** — but open-core. MIT core + commercial `/enterprise`. **Pricing puts self-host under Enterprise.** Self-hosted loses: >2 environments, env variables, translations, remove-branding, **snooze**, RBAC, SSO, social sign-in; **max team members: 1**; retention "Infrastructure dependent" | **Bait-shaped.** Enterprise-only, "private Kubernetes Helm chart, distributed behind a license token". Not open source | **No.** None found | **No.** None found |
| **5. Server-side feed query** | **Yes.** `GET /v1/users/{user_id}/feeds/{id}`, returns `unread_count`/`unseen_count`. Mark-read endpoints **not verified** | **Yes, read.** `GET /v1/messages?channel=in_app&subscriberId=…`, secret-key auth. **No server-side mark-read endpoint found** | **Yes, read *and* write.** `GET /v1/message/?channel=inbox&recipient_id[]=…` and `PATCH /v1/bulk/message/` with actions `seen/read/unread/archived/…` (max 1000) | **Weak.** `GET /messages?recipient=…&provider=inbox` is a **message log, not a feed** — does not return read/archived state as a field. No server-side mark-read found | **Endpoints listed** ("List all notifications", "Mark a notification read", "Count unread") but **bodies and auth unverified**; likely **User JWT**, not the server key |

---

## Per-vendor notes

### Knock — knock.app

- Pricing: <https://knock.app/pricing> (2026-11-21). Free "$0/month", "up to 10,000" messages. A message is "A single message delivered to a single user on a single channel."
- **Feed retention is `Unlimited` on every plan**, including Free: "Feed retention. The number of days a message stays in your users' feeds. No limit, but can be configured." Given #1's "vendor owns the store", this is the standout fact in the table.
- Free also gives "Unlimited stored profiles", "Unlimited workflows", "Unlimited team members", "Isolated environments: Unlimited", "Feeds per recipient: Unlimited", and **Preferences: `Yes`** — notable because #1 lists per-type preferences as the obvious v1 follow-up, and Knock does not paywall it.
- No hard cap: FAQ says "We don't hard cap your messages."
- Components: <https://docs.knock.app/in-app-ui/react/overview>, <https://docs.knock.app/in-app-ui/react/feed>. "a real-time feed component that you can drop into your application." Requires `KnockProvider` + `KnockFeedProvider`. "By default the feed will mark all items as seen when the feed popover opens." Marking *read* on open is opt-in via `onOpen` → `feedClient.markAsRead(unreadItems)`. Badge can be switched to unread with `badgeCountType="unread"`.
- Lazy upsert, quoted from <https://docs.knock.app/managing-recipients/identifying-recipients>: "When using inline identification, Knock guarantees that recipients are identified before executing any other action. This enables lazy recipient creation within Knock." Constraint: "Inline identification requires user objects (even if they only contain an `id` property), not ID strings."
- Required data: "your internal user identifier for the `id` value, which is the only required property." Reserved optional: `name`, `email`, `avatar`, `locale`, `phone_number`, `timezone`, `created_at`. Custom properties capped at 256 kB.
- Server feed read: <https://docs.knock.app/api-reference/users/feeds/list_items>. `mode=compact|rich`, `page_size` default 50, filters on `status`/`archived`/`tenant`.
- **Not confirmed:** mark-read/mark-seen REST endpoints; npm package name for the server SDK; whether branches are plan-gated.
- Deprecation to watch: `@knocklabs/react-notification-feed` is superseded by `@knocklabs/react`.

### Novu — novu.co

- Pricing: <https://novu.co/pricing/> (2026-11-21). Free "$0/month": "10,000 workflow runs / month", "Up to 5 workflows", "2 environments (Dev + Prod)", "Up to 3 team members", "Activity feed retention: 24 hours".
- **The retention question is unresolved and matters most here.** The pricing page has *two different rows*: "Activity feed retention" (the admin log — 24h on Free) under Platform & Scale, and a separate **"Inbox feed retention"** row under Components & End-User Features whose Free value could not be read from the flattened table. <https://docs.novu.co/platform/inbox/overview> does not state retention either: no mention of retention, expiry, or a cap on how many notifications the Inbox holds. **Secondary sources claim 30d Free / 90d paid; that is unverified and deliberately not recorded as fact here.** Resolve this at signup (#4) — it decides whether the vendor-owns-the-store decision survives on Novu's free tier.
- Components: <https://docs.novu.co/platform/inbox/overview>, <https://docs.novu.co/platform/inbox/setup-inbox.md>. `npm install @novu/react`. React 18+ only — **React 17 and below unsupported**. "It automatically fetches user notifications and manages the real-time unread count displayed on the bell icon."
- Client auth: `subscriberId` + public `applicationIdentifier`. HMAC is an opt-in toggle, but once on it is load-bearing: "If HMAC encryption is active in In-App provider settings and `subscriberHash` is not provided, the Inbox will not load" (<https://docs.novu.co/platform/inbox/prepare-for-production.md>). The hash is `HMAC-SHA256(secretKey, subscriberId)`, computed server-side — a small but real server-side chore for Cadence.
- Lazy upsert, quoted from <https://docs.novu.co/platform/concepts/subscribers>: "Novu allows you to create a subscriber automatically at the moment a notification is triggered. If the subscriber doesn't already exist, Novu uses the information provided in the workflow trigger to create the subscriber on the fly." And: "Novu upserts subscriber details on every trigger."
- Required: "`subscriberId` is required and must be unique in that environment." Duplicate emails across subscribers are allowed.
- Server feed read: `GET /v1/messages` with `channel` (`in_app`), `subscriberId`, `transactionId`, `page` (default 0), `limit` (default 10), auth `Authorization: ApiKey <novu_secret_key>` (<https://docs.novu.co/api-reference/messages/list-all-messages.md>). The message schema has a read flag but **no server-side mark-read endpoint was found**.
- Self-host, quoted from the GitHub README: "Novu is a commercial open source company, which means some parts of this open source repository require a commercial license… The concept is called 'Open Core,' where the core technology is fully open source, licensed under MIT license, and the enterprise code is covered under a commercial license." Enterprise-licensed scope is the `/enterprise` folder.
- **Self-host is a weak escape hatch, in Novu's own words.** <https://docs.novu.co/community/self-hosted-and-novu-cloud.md>: "the Community Self-Hosted is how you test and experiment with notifications infrastructure, and Novu Cloud is how you press the easy button." Self-hosted **max team members: 1**. Infra ask is not small: 3 VMs at 2 vCPU/4 GB plus 2 Redis clusters at 8 GB plus MongoDB "M20 or higher (MongoDB Atlas)".
- **Not verified:** local studio / offline mode; the exact Inbox-feed-retention value.

### SuprSend — suprsend.com

- Pricing: <https://www.suprsend.com/pricing> (2026-11-21). Free "$0/month", "10k Notifications/mo", "Unlimited Team Members", "Multiple Environments" included, uptime 99.9%. Essentials $100/mo (billed annually at $1,200) 50k. Business $250/mo 50k. The $100/mo vs "$1,200/yr" discrepancy seen in third-party round-ups is explained: $100/mo *is* the annual-billing rate.
- **The free tier is the most feature-stripped of the five, and the paywall line is drawn in an awkward place.** Batching, digests, channel preferences, category/sub-category preferences, and Objects are `Not included` on Free **and** on Essentials — they appear only on **Business at $250/mo**. Multi-tenant is an add-on even on Business. For Cadence this bites twice: #1 names per-type preferences as the first follow-up, and Cadence has four roles plus Team Admins (a multi-tenant shape).
- Branding: Free is "In-app notification feed (with SuprSend branding)"; removal starts at Essentials.
- Retention: the table's only retention row is **"Log retention"** — 30 days Free, 90 days Essentials/Business. **Inbox message retention is not separately stated.** Same open question as Novu; verify at signup.
- Components: <https://docs.suprsend.com/docs/inbox-react.md>, <https://docs.suprsend.com/docs/react-in-app-feed.md>. **Package churn:** "End of support for `@suprsend/react-inbox`. The current React SDK is `@suprsend/react`." Props include `bellComponent`, `badgeComponent`, `headerRightComponent`, `pageSize` (default 20, max 100). Feed socket states: `ONLINE`, `CONNECTING`, `DEGRADED`, `AUTH_ERROR`, `OFFLINE`, `UNKNOWN`. Headless: `@suprsend/react-core` with `useFeedClient`, `useFeedData`, `useFeed`, `NotificationCard`. Notification fields: `seen_on`, `read_on`, `interacted_on`, `archived`, `is_pinned`.
- Lazy upsert, quoted from <https://docs.suprsend.com/docs/node-trigger-workflow-from-api.md>: "Upon triggering the workflow, the recipient will be automatically created in the SuprSend database in the background" and "One of the benefits of using direct workflow trigger is that you can identify recipients inline." Opt out with `"$skip_create": true`; anonymous with `"is_transient": true`.
- Required: recipient schema requires `distinct_id` only. "`$inbox` is generated by SuprSend and is ignored if passed" — so in-app needs no contact detail at all.
- **Best server-side feed story of the five.** Read `GET https://hub.suprsend.com/v1/message/` with `channel=inbox`, `recipient_id[]`, `status[]`, cursors (<https://docs.suprsend.com/reference/list-messages.md>). **Write** `PATCH https://hub.suprsend.com/v1/bulk/message/` with actions `seen`, `clicked`, `dismissed`, `read`, `unread`, `archived`, `unarchived`, max 1000 per request (<https://docs.suprsend.com/reference/bulk-update-messages.md>). Note it filters by `recipient_id[]` rather than exposing a per-user feed path.
- Self-host: <https://www.suprsend.com/self-host>. Enterprise-licensed "private Kubernetes Helm chart, distributed behind a license token". **Not open source** — the page's "open source components" refers to Postgres/Redis/ClickHouse dependencies.
- **Not verified:** TypeScript typings on the Node SDK (not stated in the docs); inbox message retention.

### Courier — courier.com

- Pricing: <https://www.courier.com/pricing> (page front matter "published: Nov 20, 2026, 1:31 PM UTC", read 2026-11-21). Developer "Free", "up to 10k / mo." Business "$0.005 per send". Enterprise custom.
- Billing model is unusually clean for in-app: "One send is one template sent to one recipient. A template that delivers by email, SMS, push, Slack, and in-app still counts as one send." And "You pay per send, not per seat or per channel." But note the cliff: Business "charges $0.005 for every send, **including the first 10,000**", so 50k ≈ $250. And "Sends from Test and custom environments count the same as Production" — **dev traffic burns the free quota**, which is precisely why #1's local-fallback decision matters.
- **Retention is the best-documented of the five:** "Courier keeps inbox messages for 1 year, including archived ones" (<https://www.courier.com/docs/in-app/how-the-inbox-behaves.md>).
- **Caveat the human should weigh:** the pricing page lists "Courier Inbox" as a product but **does not name Inbox or in-app in the Developer (free) column's feature list**, which reads "Journeys & broadcasts, MCP server, CLI, & SDKs, SSO via Google, GitHub, Email & chat support". Nothing read says the inbox is paid-only, and nothing says it is free. **Unconfirmed either way** — `https://www.courier.com/docs/workspaces/billing` was not fetched. Settle this at signup before Courier is scored on criterion 1.
- Components: <https://www.courier.com/docs/sdk-libraries/courier-react-web.md>, <https://www.courier.com/docs/inbox/>. `npm install @trycourier/courier-react` (v9, React 18+); `@trycourier/courier-react-17` for React 17; `@trycourier/courier-ui-inbox` web components. **Deprecated:** `@trycourier/react-inbox`, `react-provider`, `components`.
- Real-time and cross-device read state are strong: "Once a user signs in, the inbox opens a realtime connection. New messages appear live" and "Read, opened, and archived states sync across every device where that user is signed in." Caveat: "The socket has no separate authentication." The custom-UI path requires `inbox.listenForUpdates()` ("Required for real-time"); whether `<CourierInbox />` calls it itself is not stated.
- **No bell component is documented.** Closest is `CourierInboxPopupMenu`; unread count is exposed as `inbox.totalUnreadCount` and shown in the inbox header. Cadence would likely write the bell.
- **This is the one vendor where lazy recipient upsert does not work as #1 assumes.** <https://www.courier.com/docs/platform/users/>: "Does sending to a new user_id create the profile?" → "A send looks up an existing profile, it doesn't persist one from the `to` object." Inline values are merged "for that message only". Profiles are upserted by a *separate* call, `POST /profiles/{user_id}`. **However**, for in-app specifically this may be moot: "Inbox | none. The `user_id` is the address", "The inbox has no direct form. The `user_id` is the address, because that is who the SDK signs in as", and "Authenticating a user registers them. The Inbox is the exception" to the no-create rule. **Whether an inbox-only send to a never-signed-in `user_id` is delivered is not stated** — a sharp question for #4, since Cadence's DevUI seeds users who may never have signed in.
- Client auth needs a JWT: `courier.shared.signIn({ userId, jwt })` — Cadence must mint these server-side.
- Server feed read: `GET /messages` with `recipient`, `provider` (e.g. `inbox`), `archived`, `tenant_id`, cursor (<https://www.courier.com/docs/api-reference/messages/list-messages>). "Returns previously sent messages, most recent first, each carrying its status, recipient, channel, and provider." **It is a delivery log, not a feed** — it does not return read/archived as a field. An archive operation exists per the OpenAPI tag description but the endpoint was not fetched; no server-side mark-read found.
- Also relevant to #1's seed/reset question: "Courier has no endpoint to list every `user_id`, export all profiles, or return a total user count."
- Self-host: none found. Hosted SaaS, with EU residency at `https://api.eu.courier.com`.

### MagicBell — magicbell.com

**Verified live, not defunct — but with one soft signal.** The ticket asked me to check rather than assume.

- Evidence for: homepage <https://www.magicbell.com/> live and selling, "Free to start", signup at `app.magicbell.com`. Pricing page live with Builder/Startup/Enterprise and working signup links. Status page <https://status.magicbell.com/> "All services are online. Last updated on Nov 21, 2026 at 8:01pm UTC", API and Dashboard "Operational" at "100% uptime" across 60/120/180-day windows, "In-App Delivery (via Ably)" Operational.
- **No shutdown, sunset, EOL, acquisition, or closed-signup notice was found anywhere on the first-party pages.**
- **Soft signal:** the newest blog post is "What is Transactional Email? Guide & Best Practices" dated **2026-05-13** — roughly six months stale — with the prior posts 2026-05-07 and 2026-04-15 (<https://www.magicbell.com/blog>). Draw your own conclusion; the product is operating.
- **Positioning has shifted away from the inbox.** The homepage headline is now "Push Notification Service for Web & Mobile Apps" with "Send notifications to email, mobile push, web push, Slack, and SMS through a single API". The inbox survives as one product in the nav (`/inbox`) and the footer tagline ("The Notification Inbox for web & mobile apps"), but it is no longer the pitch.
- **Free tier is 10× smaller than everyone else's:** Builder "$0/month" with "1,000 Deliveries/mo.", "1 Project", "Unlimited Team Members", "Unlimited Users". Counting is per channel: "To count deliveries, we add up all the channels a user receives a notification on." Startup is **$249/mo** for 50k — a steep step from 1,000. **Retention is not stated anywhere I read.**
- Components: <https://www.magicbell.com/docs/libraries/react>. `npm install @magicbell/react`; `Provider`, `FloatingInbox`, `Inbox`, `InlineNotification`, `UserPreferences`, `ToastContainer`, `SlackButton`, `WebPushButton`. `FloatingInbox`'s `ButtonComponent` is "The component used to trigger the inbox, typically a bell icon" (default `InboxButton`). Inbox "Supports pagination, read/unread states, and customizable rendering".
- **Weakest component story of the five:** no unread-count badge documented on the bell, **no headless hooks found**, and real-time is not stated on the React page (only inferable from "In-App Delivery (via Ably)" on the status page and an Ably `connection ID` field in the API reference).
- Requires a **User JWT** for the SDK: "You'll need a User JWT to use the SDK", signed with the project Secret Key using HS256, payload carrying `user_email` and/or `user_external_id`.
- Lazy upsert: yes. <https://www.magicbell.com/docs/primitive/user>: "MagicBell supports upsert operations… if a user with the same identifier already exists, the existing user will be updated with the new data. If a user doesn't exist, a new user will be created", and "You can do this in the request to create notifications."
- **Required recipient data is the strictest of the five:** "MagicBell accepts two types of unique identifiers: **emails** and **external IDs**" — so an id alone works, but note the trap: "once set for a user, `external_id` cannot be changed or unset." For Cadence's reseed problem (#1), an immutable external id keyed on a user id that gets recreated by `db:seed` is a real hazard.
- Server call: `client.broadcasts.createBroadcast(...)` → `POST https://api.magicbell.com/v2/broadcasts` with a Project JWT; `recipients` required, 1–1000 items.
- Server feed query: endpoints are **listed by name only** in the reference nav — "List all notifications", "Mark a notification read", "Mark all notifications read", "Mark a notification seen", "Count unread notifications". **Bodies and auth were not verified**; every channel-token and preference endpoint in the reference is labelled "User JWT", so the feed endpoints are *probably* User-JWT-scoped rather than server-key-scoped. **Unverified** — `/docs/rest-api/reference` redirects to a third-party Postman collection, which was not followed as it is not first-party.
- Self-host: none found.

---

## Cross-cutting findings

### Local development is Cadence's problem in every case

**None of the five offers a local or offline mode.** Every one of them expects a hosted dev/test environment reached over the network with a different API key:

- Knock: hosted development environment; `settings.sandbox_mode` generates messages without delivering to providers — still an API call.
- Novu: `novu dev` is a **tunnel, not a local server** — `bridgeUrl` "Must be a publicly reachable https URL — private or localhost addresses are rejected". Keyless `<Inbox />` exists for testing but "the data is temporary (expires in 24h) and not tied to real subscribers".
- SuprSend: staging environment plus a one-month Sandbox trial of paid features.
- Courier: Test environment with its own keys — and **Test sends count against the quota**.
- MagicBell: nothing found.

This fully vindicates #1's decision to mirror `outboxTransport`: the local fallback is Cadence's own code regardless of vendor, so it should be designed as the default path, not an afterthought. It also means the `notifier.server.ts` interface should be narrow enough that a local stand-in is trivial — which the lazy-upsert-at-notify-time shape makes easy, since four of five vendors need nothing but a user id.

### Recipient data: all five accept far more than they require

Answering #1's open "what identifying data may leave Cadence" question — the required set is tiny everywhere:

| Vendor | Required | Merely accepted |
|---|---|---|
| Knock | `id` | `name`, `email`, `avatar`, `locale`, `phone_number`, `timezone`, `created_at`, custom (≤256 kB) |
| Novu | `subscriberId` | `firstName`, `lastName`, `email`, `phone`, `locale`, `timezone`, `data`, `channels`, `deviceTokens`, `webhookUrl` |
| SuprSend | `distinct_id` | `$email`, `$sms`, `$channels`, `$timezone`, `$locale`, `$context.tenant_id` |
| Courier | none — `user_id` *is* the inbox address | `email`, OIDC claims, `custom`, provider keys |
| MagicBell | `external_id` **or** `email` | `first_name`, `last_name`, `custom_attributes`, `phone_numbers` |

**Cadence can send a bare user id to any of the five and nothing else.** Display names for the actor ("Jane commented on your lesson") can travel in the notification payload rather than on the recipient profile. MagicBell is the only one that forces a choice of identifier type, and its `external_id` immutability is a one-way door.

### Feed queryable server-side vs React-component-only

All five expose *some* server-side read. They differ sharply on **write**:

- **SuprSend** is the only one with a documented server-side mark-read/seen/archive API (`PATCH /v1/bulk/message/`).
- **Knock** and **Novu** read server-side; neither's mark-read endpoint was confirmed.
- **Courier** returns a delivery log rather than a feed — read state is not a field on it.
- **MagicBell** names the endpoints but they are probably User-JWT-scoped, i.e. effectively client-side.

If Cadence ever needs to mark notifications read from the server (e.g. "viewing the refund marks its notification read"), only SuprSend documents it today. The React components all handle read state client-side, so this only matters for server-driven read state.

### Self-host: one real option, and it is not free

- **Knock, Courier, MagicBell: no self-host at all.**
- **SuprSend: bait.** Enterprise-only Helm chart behind a licence token, not open source.
- **Novu: the only genuine one**, MIT core on GitHub — but the pricing page files self-hosting under **Enterprise**, and the Community edition is positioned by Novu itself as for testing and experimenting, capped at **1 team member**, with retention "Infrastructure dependent". As an escape hatch from a vendor-owns-the-store decision it is real but expensive: 3 app VMs, 2 Redis clusters, MongoDB M20+.

### Also checked, and why they are not in the table

- **NotificationAPI → now "Pingram".** `docs.notificationapi.com` **301-redirects** to `pingram.io`, whose FAQ confirms "Pingram (formerly NotificationAPI) is the communication stack you can ship today" — a rename, no acquisition mentioned. **It has repositioned away from in-app:** the homepage is now "One API for email, SMS, and voice calls in the United States and Canada", the free tier is "3,000 Emails / mo" and "100 SMS & Calls / mo", and the old in-app component doc path 404s on the new host. A React SDK for in-app notifications is mentioned once in the FAQ with no prebuilt inbox described. **Ruled out on criterion 1**, and the rebrand is itself a stability signal worth knowing (<https://www.pingram.io/>, 2026-11-21).
- **Liveblocks.** Has genuine prebuilt React inbox components (`InboxNotificationList`, `InboxNotification`, `useInboxNotifications`) and "All plans include: Sync, Comments, and Notifications" on Free. **But its model is collaboration-shaped, not notification-shaped** — billing is in "Monthly active rooms (max) 500" on Free, and the metric that matters for Cadence, **custom notification events, is capped at 200/month on Free** with event log retention of 24 hours (<https://liveblocks.io/pricing.md>, 2026-11-21). Pro is $30/mo. A 200-event free tier and a room-centric data model make it a poor fit for "Jane commented on your lesson", so it is listed rather than ranked.
- **Engagespot.** Docs describe a real in-app inbox with "Realtime unread count and read/unread status management", prebuilt React plus React Hooks headless (<https://docs.engagespot.co/docs/features/in-app-inbox/introduction>, 2026-11-21). **However its pricing could not be verified from primary sources**: `engagespot.co/pricing` and the `.co` root both 404, `engagespot.com` 301s to the broken `.co` path, and `www.engagespot.com` failed TLS negotiation entirely. Third-party aggregators claim 10,000 events/mo free with enterprise-only on-prem, but **that is not a primary source and is not recorded as fact.** Flagged as an explicit gap: if the human wants Engagespot considered, its pricing needs a manual look in a browser.

## Explicit gaps

Carried forward rather than papered over:

1. **Novu's Inbox feed retention on Free** — the pricing row exists; its value was not readable. The single most decision-relevant unknown, given "the vendor owns the store".
2. **SuprSend's inbox message retention** — only log retention (30d Free) is published.
3. **MagicBell's retention** — not stated anywhere.
4. **Whether Courier's inbox is included on the free Developer plan** — not named in the free column, not stated as paid either.
5. **Whether a Courier inbox-only send to a never-signed-in `user_id` is delivered** — bears directly on lazy upsert and on the DevUI's seeded users.
6. **Knock and Novu server-side mark-read endpoints** — not confirmed to exist.
7. **MagicBell's feed endpoint auth** (server key vs User JWT) — reference page redirects off first-party hosts.
8. **Engagespot's pricing** — site unfetchable.
9. **SuprSend Node SDK TypeScript typings** — not stated in the docs.

Items 1–4 are all answerable in minutes once there is a real account, which is what #4 exists for.
