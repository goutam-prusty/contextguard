# ContextGuard — Extraction Source Feasibility Investigation

**Date:** 2026-11-26  
**Scope:** Research and documentation only — no implementation, dependencies, permissions, network requests, or live account access.  
**Related Document:** [docs/architecture-direction.md](architecture-direction.md)

---

## 1. Executive Summary

This report evaluates four candidate data-collection mechanisms for obtaining ChatGPT conversation data in ContextGuard:
1. **Officially supported OpenAI access** (Developer Platform APIs & official ChatGPT export).
2. **Private ChatGPT backend endpoints** (undocumented `/backend-api/` routes used by the ChatGPT web app).
3. **DOM observation** (content-script observation of rendered ChatGPT web UI elements).
4. **User-provided exports/imports** (manual upload/import of ChatGPT's official `conversations.json` archive).

### Key Conclusions
- **No officially supported API for ChatGPT web history:** OpenAI's Developer Platform APIs (Responses API and Conversations API) manage conversations created *through the developer API* and do not expose a user's existing ChatGPT consumer/web conversation history (`NOT SUPPORTED`).
- **Private backend endpoints are technically complete but carry high policy and stability risk:** Reference inspection confirms that private `/backend-api/` endpoints return full conversation `mapping` trees (including branches and historical nodes), but they are undocumented, rely on authenticated browser sessions and `Bearer` token interception or `/api/auth/session`, have no published stability guarantees or public pricing/rate-limit SLAs (`UNKNOWN`), and fall outside the "API exception" in OpenAI's Terms of Use (`HIGH RISK`).
- **DOM observation is viable for live, visible turns without token interception, but incomplete for history:** Observing the rendered DOM avoids capturing session tokens or calling undocumented backend APIs, and can track live streaming, visible edits, and active branches. However, it cannot reliably access off-screen/virtualized or unopened historical threads, is vulnerable to ChatGPT UI/DOM changes, and still sits in a grey/restricted area under OpenAI's Terms of Use regarding automated data extraction (`HIGH RISK` / `PARTIALLY VERIFIED` depending on scope).
- **User-provided exports/imports (`conversations.json`) are officially supported and complete for history, but non-real-time:** ChatGPT's built-in Data Export produces a complete `conversations.json` archive (including message trees and timestamps) with zero automated scraping risk, but requires manual user action and email delivery, making it unsuitable for real-time context monitoring.

**Recommended Direction (`PROPOSED` — Unapproved; Production Selection `UNDECIDED`):** Do **not** adopt private backend endpoint extraction or token interception for production (`CONFIRMED` research-only). Keep **DOM observation** (`PROPOSED` unapproved candidate; Terms-of-Use permissibility `TO-VERIFY`) and **user-provided `conversations.json` import** (`PROPOSED` unapproved candidate) as candidate options behind ContextGuard's source-independent `ExtractionSource` boundary (distinct from `PlatformAdapter`). Production extraction-source selection remains `UNDECIDED` pending owner approval, and all `CONFIRMED` MVP privacy requirements (zero extension-initiated network requests, no mandatory backend/API keys/external APIs, no cookie/token/account-detail access, no telemetry/analytics, no external uploads) remain in force.

---

## 2. Scope and Methodology

### Repository & Reference Context
- **Repository inspected:** `D:\contextguard` (branch `main`, no commits yet).
- **Original playbook status:** The original project playbook file is **not present** in the repository; historical references in this report rely strictly on the owner-provided corrections recorded in [docs/architecture-direction.md](architecture-direction.md).
- **Reference exporter inspected (read-only):** `ilmdofdhpnhffldihboadndccenlnfll\6.17.0_0` (`manifest.json`, `inj.js`, and targeted read-only pattern checks on `content.js`). No exporter code was executed, modified, or copied.

### Evidence Standards
- Primary sources (OpenAI API docs, OpenAI Help Center, OpenAI Terms of Use, Chrome Developer Docs, Chrome Web Store Developer Program Policies) were prioritized.
- Every factual claim distinguishes **documented fact**, **reference-code observation**, **inference**, and **`UNKNOWN`**.
- No live requests were made to ChatGPT or OpenAI endpoints, and no live credentials, cookies, or tokens were inspected.

---

## 3. Official OpenAI Access Investigation

### Distinction Between Products and APIs
It is critical not to conflate OpenAI's consumer/web product with its developer platform:
- **ChatGPT Web Application (`chatgpt.com`):** Consumer/workspace web interface with its own conversation history stored in the user's ChatGPT account.
- **OpenAI Developer Platform API (`platform.openai.com`):** Metered developer API (Chat Completions, Responses API, Conversations API) billed separately via API keys/organization credits. A ChatGPT Plus/Pro subscription does **not** grant free Developer Platform API usage.
- **OpenAI Conversations API & Responses API:** Documented at `platform.openai.com/docs/api-reference/conversations` (accessed 2026-11-26). These endpoints (`POST /conversations`, `GET /conversations/{conversation_id}`, `GET /conversations/{conversation_id}/items`) manage stateful server-side conversation containers created *via the Developer Platform API* using an API key (`--api-key`).

### Can Official APIs Retrieve Existing ChatGPT Web Conversations?
- **Result:** **`NOT SUPPORTED`**.
- **Evidence:** The Conversations API documentation describes creating and retrieving developer-managed `conv_*` objects via API keys. Neither the Conversations API nor the Responses API documents any endpoint, OAuth scope, or integration to read a user's existing `chatgpt.com` web conversation history.
- **Official Data Export Facility:** The only documented, officially supported mechanism for a user to obtain their ChatGPT web conversation history is the manual **Data Export** in ChatGPT Settings (`Data controls` → `Export data`) or via the OpenAI Privacy Portal (see Section 6).

---

## 4. Private ChatGPT Backend Endpoint Investigation

### Observed Patterns in Reference Exporter (`ilmdofdhpnhffldihboadndccenlnfll\6.17.0_0`)
Read-only inspection of `manifest.json`, `inj.js`, and `content.js` shows how third-party exporters typically access ChatGPT's private backend:
- **Endpoint patterns observed in source:**
  - `/backend-api/conversation/`
  - `/backend-api/conversations/`
  - `/backend-api/f/conversation` (SSE stream)
  - `/backend-api/share/` and `/backend-api/wham/shared_threads/`
  - `/backend-api/files/download/`
  - `/api/auth/session`
- **Authentication & token interception mechanism observed:**
  - `manifest.json` declares `web_accessible_resources` exposing `inj.js` to `https://chatgpt.com/*` and `https://chat.openai.com/*`.
  - `inj.js` runs in the page's main JavaScript world, monkey-patches `window.fetch`, inspects outgoing `/backend-api/` requests for the `Authorization: Bearer <token>` header, and relays the bearer token to the content script via `window.postMessage`.
  - `inj.js` also clones SSE responses on `/backend-api/f/conversation` (for temporary chats) to extract `conversation_id`, and reads `window.__reactRouterContext` for shared-thread payloads.
  - `content.js` references `mapping` tree validation (`current_node`, `parent`, `children`), indicating the backend JSON returns the full conversation graph/tree.

### Documentation, Stability, Pricing, and Policy Assessment
- **Public documentation:** **None found (`NOT SUPPORTED`).** `/backend-api/*` endpoints are undocumented internal interfaces for the ChatGPT web client.
- **Authentication:** Depends on an active, authenticated ChatGPT browser session and either intercepting the session `Bearer` token (as in `inj.js`) or querying `/api/auth/session` with session cookies. This directly conflicts with ContextGuard's original §8.2 security requirement prohibiting reading cookies, tokens, account details, or ChatGPT API traffic.
- **Pricing & rate limits:** **`UNKNOWN` / NOT FOUND.** No published pricing, quota, or rate-limit SLA exists for third-party use of `/backend-api/*`. It must **not** be assumed that private endpoint access is free, unlimited, or permitted.
- **Schema stability:** **No guarantees.** Internal schemas (`mapping`, `current_node`, route paths like `/backend-api/f/conversation`) can change without notice or deprecation. When endpoints change or return `401`/`403`/`429`, extraction breaks immediately.
- **Completeness:** **High (technical capability).** Returning the full `mapping` object provides complete conversation history, non-active branches, edits/regenerations, and metadata without DOM virtualization gaps.
- **Terms-of-Use risk (`HIGH RISK`):** OpenAI's Terms of Use (effective Jan 1, 2026) state that users may not *"except as permitted through the API, use any automated or programmatic method to extract data or output from the Services, including scraping, web harvesting, or web data extraction."* Because `/backend-api/*` is not the documented developer API, programmatic extraction via private endpoints does not clearly qualify for the API exception.

---

## 5. DOM Observation Investigation

### Selector & Mechanism Evidence
We distinguish three levels of evidence for DOM observation:
1. **Observed in reference exporter (`inj.js` / `content.js`):**
   - `inj.js` queries `[data-message-id], section[data-turn-id]` and reads `dataset.messageId || dataset.turnId`.
   - `content.js` uses `MutationObserver` and `querySelector` alongside `data-message` attributes.
2. **Reported/commonly referenced selectors (not live-verified in this session):**
   - Attributes such as `data-message-author-role` or `data-testid` conversation turn containers are commonly used in ChatGPT DOM scripts, but **were not verified against the live `chatgpt.com` DOM** in this read-only investigation (`TO-VERIFY`).
3. **Hypotheses about ChatGPT web UI behavior (`TO-VERIFY`):**
   - **Virtualization:** Long conversations in modern React SPAs frequently virtualize or lazy-render off-screen turns, meaning off-screen historical messages may not exist in the DOM at all until scrolled into view.
   - **Streaming:** Incremental token rendering mutates text nodes rapidly inside the active assistant turn, requiring debounced `MutationObserver` handling to avoid performance degradation.

### Operational & Technical Evaluation
- **Streaming responses:** **Supported (with caveats).** `MutationObserver` can track incremental DOM updates during streaming, though token counts must be debounced or finalized on stream completion.
- **Edits & regenerations:** **Partially supported.** Editing a prompt or regenerating a response updates the visible DOM branch, but previous branches are hidden behind branch-switcher UI controls and are not simultaneously present in the DOM.
- **Branching:** **Limited.** Only the currently selected branch is rendered in the DOM; historical/unselected branches cannot be observed without user navigation.
- **Historical messages & virtualization:** **Incomplete.** Unopened conversations are inaccessible, and very long conversations may omit off-screen turns if DOM virtualization is active.
- **SPA navigation & multi-tab:** Requires URL/history-change detection (`popstate` / `pushState` or `MutationObserver` on root containers) and per-tab state isolation in the extension.
- **Maintenance burden:** **Moderate to High.** ChatGPT's DOM structure and `data-*` attributes change periodically, requiring adapter updates without breaking the product core.
- **Terms-of-Use & distribution risk (`HIGH RISK` / `TO-VERIFY`):** While DOM observation avoids token interception and private network calls, OpenAI's Terms of Use broadly restrict *"any automated or programmatic method to extract data or output from the Services, including scraping, web harvesting, or web data extraction."* Whether passive, local-only UI observation for personal context-window estimation (with no external transmission) triggers enforcement or Chrome Web Store rejection is an unresolved legal/policy question requiring legal review or written clarification.

---

## 6. User-Provided Exports/Imports Investigation

### Mechanism & Evidence
Per OpenAI Help Center (*"How do I export my ChatGPT history and data?"*, accessed 2026-11-26):
- Users request an export via **Settings → Data controls → Export data → Confirm export** (or via the OpenAI Privacy Portal).
- Available for Free, Plus, Pro, and eligible Edu accounts; **not** self-service for Business, Enterprise, or Healthcare workspaces (requires workspace admin).
- OpenAI emails a download link (valid for **24 hours**) to a `.zip` archive containing:
  - `conversations.json`: Raw chat history, message trees (`mapping`-style structure), metadata, and timestamps.
  - `index.html`: Local viewer.
  - Associated media/files.
- Processing time ranges from a few minutes up to several days depending on account size and demand.

### Suitability Assessment
- **Completeness:** **High.** Preserves full historical conversations, message structure, branches, and timestamps.
- **Real-time monitoring:** **Not supported.** Entirely manual and asynchronous (minutes to days per export). Cannot track active streaming, live token usage, or real-time context-window warnings.
- **Role in ContextGuard:** Unsuitable as the primary live source, but **highly suitable as an officially supported, user-initiated historical import or fallback source, with no extension-initiated network requests or credential access required by the import mechanism; this does not constitute a guarantee of zero legal, privacy, security, or operational risk** (`PROPOSED` unapproved candidate) for analyzing past conversations or seeding a conversation ledger.

---

## 7. Comparative Matrix

Status ratings used below: `VERIFIED`, `PARTIALLY VERIFIED`, `UNKNOWN`, `NOT SUPPORTED`, `HIGH RISK`.  
*(No numerical scores are used, as qualitative policy, security, and completeness dimensions are not commensurable.)*

| # | Criterion | A. Official OpenAI API | B. Private Backend Endpoints | C. DOM Observation | D. User Export/Import (`conversations.json`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Official support status** | `NOT SUPPORTED` (for ChatGPT web history) | `NOT SUPPORTED` (undocumented internal API) | `NOT SUPPORTED` (no official DOM contract) | `VERIFIED` (official ChatGPT Data Export) |
| 2 | **Terms-of-use & distribution risk** | `VERIFIED` (permitted for API-created data) | `HIGH RISK` (outside API exception; token interception) | `HIGH RISK` (broad anti-scraping/extraction clause; `TO-VERIFY` for passive local UI) | `VERIFIED` (user-initiated official export) |
| 3 | **Pricing & direct usage cost** | `VERIFIED` (metered API billing; separate from ChatGPT sub) | `UNKNOWN` (no published pricing/SLA) | `VERIFIED` (no direct API cost; local browser execution) | `VERIFIED` (included in ChatGPT account) |
| 4 | **Authentication requirements** | OpenAI API Key (`platform.openai.com`) | Active ChatGPT web session + `Bearer` token / session cookie | Active ChatGPT web tab (no credentials read by extension) | User-initiated export in ChatGPT Settings + local file upload |
| 5 | **Credential exposure risk** | Low (if user provides own key, though violates §4.12 MVP no-key rule) | `HIGH RISK` (intercepts `Authorization: Bearer` or reads session) | `VERIFIED` (zero credential/token access needed) | `VERIFIED` (zero credential access) |
| 6 | **Chrome & host permissions** | `host_permissions` for `api.openai.com` | `host_permissions` for `chatgpt.com` + `web_accessible_resources` (MAIN world injection) | `activeTab` (user-invoked) or narrow `host_permissions` (`chatgpt.com`) | None (or `storage` only for local file import) |
| 7 | **Network access requirements** | Outbound HTTPS to `api.openai.com` | Outbound/intercepted HTTPS to `chatgpt.com/backend-api/*` | Zero network requests (`VERIFIED` local-only) | Zero network requests (`VERIFIED` local-only) |
| 8 | **Access to existing ChatGPT web conversations** | `NOT SUPPORTED` | `PARTIALLY VERIFIED` (observed in exporter; undocumented) | `PARTIALLY VERIFIED` (visible active tab only) | `VERIFIED` (full account archive) |
| 9 | **Historical conversation completeness** | `NOT SUPPORTED` | `PARTIALLY VERIFIED` (full `mapping` tree in backend payload) | `NOT SUPPORTED` / incomplete (active tab only; unopened/virtualized turns missing) | `VERIFIED` (complete `conversations.json` archive) |
| 10 | **Streaming response support** | `VERIFIED` (for API-created runs only) | `PARTIALLY VERIFIED` (SSE stream `/backend-api/f/conversation` observed in `inj.js`) | `PARTIALLY VERIFIED` (`MutationObserver` on active turn; requires debouncing) | `NOT SUPPORTED` |
| 11 | **Edit & regeneration support** | `NOT SUPPORTED` (for web UI) | `PARTIALLY VERIFIED` (full node tree in `mapping`) | `PARTIALLY VERIFIED` (visible branch only; prior branches hidden) | `VERIFIED` (message trees preserved) |
| 12 | **Branching support** | `NOT SUPPORTED` (for web UI) | `PARTIALLY VERIFIED` (all nodes in `mapping`) | `NOT SUPPORTED` (only active rendered branch visible) | `VERIFIED` (tree structure preserved) |
| 13 | **Virtualization handling** | N/A | `VERIFIED` (API payload bypasses DOM virtualization) | `HIGH RISK` / `UNKNOWN` (off-screen virtualized nodes may be unmounted) | `VERIFIED` (raw JSON bypasses DOM) |
| 14 | **Reliability & schema stability** | `VERIFIED` (versioned API) | `HIGH RISK` (undocumented; can break silently) | `HIGH RISK` (UI/DOM changes break selectors) | `PARTIALLY VERIFIED` (relatively stable, though undocumented schema) |
| 15 | **Maintenance burden** | Low (if applicable, which it isn't for web) | High (tracking undocumented endpoints & auth changes) | Moderate–High (tracking DOM selector & SPA changes) | Low (offline JSON parser) |
| 16 | **Multi-tab support** | N/A | `PARTIALLY VERIFIED` (requires tab/conversation ID routing) | `PARTIALLY VERIFIED` (per-tab content script state) | N/A (offline import) |
| 17 | **Future Claude / Gemini adapter compatibility** | `NOT SUPPORTED` (each vendor API is separate & lacks web history) | `HIGH RISK` (each platform has different private endpoints & auth) | `PARTIALLY VERIFIED` (DOM-observer pattern generalizes well across web apps) | `PARTIALLY VERIFIED` (import parsers generalize well per platform export format) |
| 18 | **Suitability for local-first, privacy-focused extension** | `NOT SUPPORTED` (requires API keys & network calls) | `NOT SUPPORTED` (requires token interception & undocumented network calls) | `PARTIALLY VERIFIED` (local-first, zero network, zero credentials; policy risk `TO-VERIFY`) | `VERIFIED` (local-first, zero network, zero credentials; non-real-time) |

---

## 8. Architecture Implications (`PROPOSED`)

To preserve ContextGuard's source-independent direction without inventing code or interfaces:

1. **Platform Adapter vs. Extraction-Source Adapter:**
   - A **Platform Adapter** (e.g., ChatGPT, Claude, Gemini) defines platform-specific semantics: model context-window limits, interaction modes, tokenization rules, and UI/export conventions.
   - An **Extraction-Source Adapter** sits *under* or *alongside* the platform adapter and encapsulates *how* conversation data is acquired (e.g., live DOM observer vs. offline `conversations.json` importer).
2. **Multiple Extraction Sources per Platform:**
   - One platform (ChatGPT) should be able to support multiple extraction sources (e.g., a live DOM source for active-tab monitoring and an import source for historical `conversations.json` analysis) without changing the product core.
3. **Representing Source Health and Unavailable Data:**
   - Because DOM observation cannot see virtualized/off-screen turns or hidden branches, the extraction boundary must surface **completeness/confidence status** (e.g., *complete*, *partial / visible-DOM-only*, *stale*, or *unavailable*) so the product core can display accurate warnings rather than silently undercounting tokens.
4. **Core Independence from Source Data Structures:**
   - The product core (ledger, counting, token estimation, warnings) must operate strictly on normalized, platform-neutral conversation/turn concepts—never on `mapping` node IDs, `data-turn-id` attributes, or endpoint URLs.
5. **Preventing Duplicate Counting Across Fallback Sources:**
   - If a user imports historical data and also uses live observation, the ledger boundary must reconcile or separate imported snapshots from live-observed sessions (e.g., via stable conversation/turn identifiers or explicit session-source tagging) so turns are never double-counted.
6. **Treating Imported History vs. Live Monitoring Differently:**
   - Imported `conversations.json` snapshots are static point-in-time records suited for post-hoc audit and context sizing, whereas live monitoring is an active, incremental stream. The UI and ledger should distinguish static imported snapshots from live active-tab telemetry.

---

## 9. Risks and Unresolved Questions

1. **OpenAI Terms of Use & Passive Local DOM Observation (`TO-VERIFY`):** Does OpenAI's prohibition on *"automated or programmatic method to extract data or output from the Services, including scraping, web harvesting, or web data extraction"* apply to a local-only, user-invoked browser extension that computes token counts in-memory/locally without exporting, storing externally, or transmitting content? *(Requires legal review or written clarification from OpenAI.)*
2. **Chrome Web Store Review Risk (`TO-VERIFY`):** Under Chrome Web Store User Data Privacy and Minimum Permission policies, requesting `host_permissions` on `chatgpt.com` or `activeTab` to read page content requires clear privacy disclosures, Limited Use compliance, and narrow permission justification. Using `activeTab` (user-invoked) reduces review friction compared to persistent `host_permissions`.
3. **Live ChatGPT DOM Virtualization & Selectors (`TO-VERIFY`):** Exact current behavior of `chatgpt.com` regarding off-screen message virtualization, `data-message-id` / `section[data-turn-id]` stability, and streaming DOM mutations was not tested against a live session in this read-only phase.
4. **Workspace / Enterprise Export Limitations:** ChatGPT Business, Enterprise, and Healthcare accounts cannot self-service export `conversations.json` (requires admin action), limiting the export/import fallback for enterprise users.

---

## 10. Recommendation

### Answering the Key Decision Questions
1. **Is the private backend approach technically more complete than DOM observation?** **Yes.** Reference inspection confirms `/backend-api/` payloads include full `mapping` trees, branches, and historical nodes unaffected by DOM virtualization.
2. **Is it sufficiently documented and stable for a distributable extension?** **No.** It is completely undocumented, relies on internal routes (`/backend-api/f/conversation`, `/api/auth/session`), and has zero stability guarantees.
3. **Is there evidence it is permitted for automated extraction?** **No.** OpenAI's Terms of Use prohibit automated/programmatic extraction outside the official API, and private backend endpoints are not the official developer API.
4. **Is there a supported official route to existing ChatGPT web conversation history?** **Only manual user Data Export (`conversations.json`).** The official Developer Platform APIs (Conversations API / Responses API) do **not** access ChatGPT web history.
5. **Is DOM observation suitable as a live source or fallback?** **As a live source (with caveats).** It is the only candidate capable of real-time, zero-credential, zero-network observation of the active conversation, though it is vulnerable to UI changes and virtualization gaps.
6. **Is export/import useful as a historical-data fallback?** **Yes.** It is officially supported, complete, zero-network, and zero-credential, making it ideal for historical analysis and fallback, though unsuitable for real-time monitoring.
7. **What combination gives the best balance of reliability, privacy, maintainability, and compliance?** **Live DOM observation (local-only, zero-token, ideally `activeTab`-scoped or optional-permission) + optional user-initiated `conversations.json` import**, pending legal/policy review of DOM observation under OpenAI's Terms of Use.

### Production Recommendation (`PROPOSED`)
- **Do NOT use private `/backend-api/` endpoints or token interception in production.** While technically feasible, it is undocumented (`NOT SUPPORTED`), violates ContextGuard's §8.2 security boundary (no reading tokens/cookies/API traffic), carries `HIGH RISK` under OpenAI's Terms of Use, and creates unacceptable maintenance and store-removal risk.
- **Keep DOM observation + optional `conversations.json` import as `PROPOSED` unapproved candidates**, while explicitly noting that **DOM observation is not automatically approved or compliant** (`TO-VERIFY` for Terms-of-Use permissibility) and production extraction-source selection remains `UNDECIDED` pending explicit owner approval.

---

## 11. Decision Options for the Owner

The owner must select one of the following paths before implementation begins:

- **Option 1 (`PROPOSED` Candidate — Unapproved):** **Hybrid Local-First (DOM Observation + Optional `conversations.json` Import).**  
  - Preserves all `CONFIRMED` MVP constraints (zero extension-initiated network requests, zero credentials/tokens/cookies, no mandatory backend/API keys/external APIs, no telemetry/analytics).  
  - *Prerequisite:* Owner accepts DOM selector maintenance and authorizes legal/policy review (`TO-VERIFY`) of local-only DOM observation under OpenAI's Terms of Use.
- **Option 2 (`PROPOSED` Candidate — Unapproved):** **Import-Only MVP (`conversations.json` only).**  
  - Uses the official, user-initiated ChatGPT Data Export mechanism (does not require automated scraping of ChatGPT pages or private endpoints), requires zero host permissions, and preserves all `CONFIRMED` MVP constraints. *(Note: This does not constitute an absolute legal guarantee for every downstream use of imported data.)*  
  - *Trade-off:* No real-time context monitoring or live streaming warnings; requires manual user exports.
- **Option 3 (`CONFIRMED` Research-Only — Not Approved for Production):** **Private Backend Extraction.**  
  - *Not recommended and incompatible with `CONFIRMED` MVP requirements.* Would require overturning §8.2 (no cookie/token/traffic access) and §8.3 (zero network requests), and exposes the extension to silent breakage, account/TOS enforcement, and Chrome Web Store rejection.

---

## 12. Sources and Evidence Register

| ID | Title | URL | Type | Published / Updated | Accessed | Key Fact / Use in Report |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| S-01 | OpenAI API Reference — Conversations | https://platform.openai.com/docs/api-reference/conversations | Official | Not listed | 2026-11-26 | Documents `POST /conversations`, `GET /conversations/{id}`, and items for developer-API-created conversations; no ChatGPT web history access. |
| S-02 | OpenAI Help Center — How do I export my ChatGPT history and data? | https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data | Official | Not listed | 2026-11-26 | Documents Settings → Data controls → Export data, 24h link expiry, `.zip` with `conversations.json`, and workspace exclusions (Business/Enterprise/Healthcare). |
| S-03 | OpenAI Terms of Use | https://openai.com/policies/terms-of-use | Official | Effective Jan 1, 2026 | 2026-11-26 | Prohibits automated/programmatic data extraction/scraping *"except as permitted through the API"*. |
| S-04 | Chrome for Developers — Declare permissions (`activeTab` & `host_permissions`) | https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions | Official | Not listed | 2026-11-26 | Distinguishes `permissions` (`activeTab`, `storage`) from `host_permissions`; `activeTab` grants temporary user-invoked access without broad install warnings. |
| S-05 | Chrome Web Store — Developer Program Policies | https://developer.chrome.com/docs/webstore/program-policies | Official | Not listed | 2026-11-26 | Mandates User Data Privacy (privacy policy, Limited Use, secure handling) and Minimum Permission (least privilege, no future-proofing). |
| S-06 | Reference Exporter (`ilmdofdhpnhffldihboadndccenlnfll\6.17.0_0`) | Local repository: `manifest.json`, `inj.js`, `content.js` | Reference (Secondary / Non-authoritative) | Version 6.17.0 | 2026-11-26 | Read-only observation of `/backend-api/*` patterns, `window.fetch` `Bearer` token interception, `mapping` tree checks, and `[data-message-id]` / `section[data-turn-id]` selectors. |
