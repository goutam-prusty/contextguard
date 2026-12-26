# ContextGuard — Phase 2: Extraction Architecture (`PROPOSED`)

**Date:** 2026-11-26  
**Scope:** Architecture specification only — no implementation, dependencies, permissions, network requests, or commits.  
**Related Documents:** [docs/architecture-direction.md](architecture-direction.md), [docs/extraction-source-feasibility.md](extraction-source-feasibility.md)

---

## 0. Status Taxonomy & Baseline Constraints

### Status Taxonomy
- `CONFIRMED`: Explicitly approved by the project owner.
- `PRD-SUGGESTED`: Originating from the original product requirements / playbook.
- `DERIVED`: Logically derived from confirmed direction or constraints.
- `PROPOSED`: Recommended architecture in this document; awaiting owner review/approval.
- `UNDECIDED`: Open decision without a final resolution.
- `TO-VERIFY`: Technical assumption, endpoint behavior, or field availability requiring empirical verification in a later phase.

### Confirmed Direction & Hard Boundaries (`CONFIRMED` / `DERIVED`)
- **Unofficial, local-first ChatGPT extension (`CONFIRMED`):** ContextGuard proceeds as an unofficial, local-first browser extension with ChatGPT as the first supported platform and Claude/Gemini as future extensibility goals.
- **Source status (`CONFIRMED` / `PROPOSED` / `UNDECIDED`):**
  - An `ExtractionSource` interface is an architectural boundary only, **not** permission to implement or deploy every possible source.
  - Private backend access remains **research-only** (`CONFIRMED`) and unapproved for production implementation.
  - DOM observation (`DomObserverSource`) and manual export/import (`ManualImportSource`) remain `PROPOSED` candidates, not approved production sources.
  - Production extraction-source selection remains `UNDECIDED` pending owner approval.
  - No extraction-source implementation is authorized by this documentation task.
- **Mandatory disclosure (`CONFIRMED`):** The extension must clearly disclose that it is unofficial and may stop functioning if ChatGPT changes its internal implementation.
- **Confirmed MVP privacy & operational constraints (`CONFIRMED`):**
  1. No extension-initiated network requests in the MVP.
  2. No mandatory backend or external service in the MVP.
  3. No mandatory API keys in the MVP.
  4. No mandatory external APIs in the MVP.
  5. No external conversation uploads.
  6. No telemetry or analytics in the MVP.
  7. No reading or interception of ChatGPT authentication tokens, cookies, or API traffic.
  8. No account-detail collection.
  9. No private ChatGPT endpoint calls in the MVP.
  10. No hard-coded assumptions that private endpoint schemas are permanent.
  11. No credentials, cookies, or session tokens in extension logs or persistent ContextGuard storage.
  12. No source-specific data structures in the platform-neutral product core.

### Reference Exporter Observations vs. Unverified Assumptions
- **Facts observed (read-only) in reference exporter (`ilmdofdhpnhffldihboadndccenlnfll\6.17.0_0`):**
  - `inj.js` intercepts `window.fetch` for `/backend-api/` requests, reads `Authorization: Bearer` headers transiently, clones SSE responses on `/backend-api/f/conversation` (for temporary chats), and queries `[data-message-id]` and `section[data-turn-id]`.
  - `content.js` references `/api/auth/session`, `/backend-api/conversation/`, `/backend-api/conversations/`, and tree validation over `mapping`, `current_node`, `parent`, and `children`.
- **Assumptions requiring future verification (`TO-VERIFY`):**
  - Whether private endpoints remain accessible, what exact fields are populated for every ChatGPT plan/mode (e.g., temporary chats, voice, deep research, attachments), and how rate limits or auth challenges behave under real usage.
  - Private endpoints are **not** assumed to be stable, complete, officially supported, or guaranteed to expose any particular field.

---

## A. Platform and Source Boundaries (`PROPOSED`)

ContextGuard separates **what a platform means** from **how conversation data is collected**, ensuring the product core remains completely source-independent.

```
┌────────────────────────────────────────────────────────────────────┐
│                    Platform-Neutral Product Core                   │
│  Conversation Ledger · Counting · Token & Context Estimation · UI  │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ Normalized Events & Snapshots
┌─────────────────────────────────▼──────────────────────────────────┐
│                     PlatformAdapter (per platform)                 │
│  ChatGPTAdapter · [Future: ClaudeAdapter, GeminiAdapter]           │
│  - Model catalog & context-window limits                           │
│  - Interaction-mode semantics & tokenization rules                 │
│  - Orchestrates whichever ExtractionSource is approved             │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │
                 ┌────────────────┴────────────────┐
                 ▼                                 ▼
┌─────────────────────────────────┐  ┌───────────────────────────────┐
│  ExtractionSource (Boundary)    │  │  ExtractionSource (Boundary)  │
│  Candidate: DomObserverSource   │  │  Candidate: ManualImportSource│
│  (PROPOSED — Unapproved)        │  │  (PROPOSED — Unapproved)      │
└─────────────────────────────────┘  └───────────────────────────────┘
                 │
                 ▼
┌────────────────────────────────────────────────────────────────────┐
│  Research-Only Slot: PrivateBackendSource (CONFIRMED Research-Only)│
│  Not approved for production or MVP implementation                 │
└────────────────────────────────────────────────────────────────────┘
```

### 1. `PlatformAdapter` Responsibilities (`PROPOSED`)
A `PlatformAdapter` represents a target AI product (initially ChatGPT; later Claude, Gemini) and owns platform-level semantics:
- **Platform & Tab Matching:** Identifies whether a browser tab/origin belongs to the platform and extracts platform-level routing context (e.g., active conversation identifier from URL/page state, if available).
- **Model & Context-Window Catalog:** Maps platform model identifiers (or fallback/unknown model states) to known context-window limits, system-overhead heuristics, and tokenizer family.
- **Interaction-Mode Awareness:** Interprets platform-specific modes (e.g., standard chat, temporary chat, branching/regenerated turns, tool/search modes) into normalized core concepts.
- **Source Orchestration (Conditional — Policy `UNDECIDED`):** Subject to a future owner-approved source configuration and policy, may register one or more approved `ExtractionSource` implementations for that platform and translate their payloads into the **Normalized Conversation Model**. Source selection and fallback policy remain `UNDECIDED`.

### 2. `ExtractionSource` Responsibilities (`PROPOSED`)
An `ExtractionSource` encapsulates a single data-acquisition mechanism behind a replaceable boundary:
- **Acquisition Only:** Discovers conversations, fetches or observes raw conversation data, and emits normalized-ready adapter events or snapshots plus source health signals.
- **Isolation of Source Mechanics:** Owns all source-specific details (e.g., private endpoint paths, request/response parsing, SSE stream parsing, DOM selectors, `MutationObserver` logic, or JSON file parsing).
- **Authentication Containment:** Any authentication handling required by a private-backend source stays strictly encapsulated inside `PrivateBackendSource` (see Section A.5).
- **Self-Reported Health & Completeness:** Reports whether the source is healthy, degraded, rate-limited, unauthorized, or schema-drifted, and declares its completeness capabilities (e.g., full tree vs. visible DOM only).

### 3. Multiple Extraction Sources Serving One Platform (`PROPOSED`)
ChatGPT can be served by multiple `ExtractionSource` implementations behind the replaceable source interface, without collapsing `PlatformAdapter` and `ExtractionSource` into one interface. Defining a source interface does **not** constitute approval to implement or deploy every possible source, and **no source is designated as the default, primary, preferred, or approved fallback production source (`UNDECIDED`)**:
- **Research-Only Candidate (`CONFIRMED` Research-Only):** `PrivateBackendSource` (research-only candidate; **not** approved for production or MVP implementation—do not implement private backend authentication, bearer-token interception, cookie access, private endpoint calls, or credential persistence).
- **Proposed Candidate (`PROPOSED` — Unapproved):** `DomObserverSource` (observes rendered DOM in the active tab; requires zero private API calls or token handling; Terms-of-Use permissibility `TO-VERIFY`; not approved for production).
- **Proposed Candidate (`PROPOSED` — Unapproved):** `ManualImportSource` (parses user-supplied `conversations.json` exports; not approved for production).
- Source orchestration and any fallback policy remain `PROPOSED` / `UNDECIDED` until the owner selects a production extraction source. Once approved, the `PlatformAdapter` normalizes outputs from whichever source is active into the exact same core model, using source provenance and reconciliation rules (Section C).

### 4. Adding Future Platforms Without Rewriting the Core (`PROPOSED`)
To add **Claude** or **Gemini**:
1. Implement a new `PlatformAdapter` (e.g., `ClaudeAdapter`, `GeminiAdapter`) with that platform's model context limits and mode mappings.
2. Implement one or more `ExtractionSource` adapters for that platform (e.g., DOM observer, export importer, or platform-specific source).
3. Register the new `PlatformAdapter` in the extension's adapter registry.
4. The product core (ledger, counting, token estimation, warnings, dashboard, local persistence) requires **zero** changes.

### 5. Authentication Boundary (`TO-VERIFY`, Research-Only)
> [!NOTE]
> This section documents **research questions and containment boundaries** for `PrivateBackendSource` (`CONFIRMED` research-only). It is **not** authorization or an instruction to implement private-backend authentication, bearer-token interception, cookie access, or credential acquisition.

ContextGuard explicitly separates three distinct authentication concepts:
1. **Page-Session Authentication:** The user's existing authenticated session on `chatgpt.com` managed by the browser. ContextGuard does not manage logins, passwords, or session cookies.
2. **Authenticated Request Execution:** Performing a read request within an authenticated browser/page context (e.g., same-origin `fetch` using the browser's session).
3. **Credential Acquisition:** Reading, intercepting, or extracting credentials such as `Authorization: Bearer` tokens or session cookies (observed in the reference exporter's `inj.js`).

- **Exact Mechanism `TO-VERIFY`, Research-Only:** The exact authentication mechanism of private ChatGPT endpoints is marked `TO-VERIFY`, research-only. **Bearer-token interception is NOT approved** and directly conflicts with the `CONFIRMED` MVP security requirement (§8.2) prohibiting reading cookies, tokens, account details, or ChatGPT API traffic.
- **Strict Containment & Zero Persistence (`CONFIRMED` / `DERIVED`):** Even in hypothetical research designs, authentication details must remain strictly isolated from the product core, and credentials, cookies, and session tokens must **never** enter extension logs, diagnostic exports, or persistent storage (`chrome.storage` / `IndexedDB`).

### 6. Execution-Context Communication Boundary (`PROPOSED`)
MV3 extensions span multiple isolated execution contexts. Responsibilities and boundary rules are:

| Context | Responsibilities | Boundary & Security Rules |
| :--- | :--- | :--- |
| **Page Context (MAIN world)** *(research-only note; not authorized for MVP)* | Would only be relevant if a future owner-approved source required page-world observation (`TO-VERIFY`, research-only). | Untrusted boundary. Must never receive persistent storage access. Must never post credentials, cookies, or raw auth headers to the content script. |
| **Content Script (ISOLATED world)** | Hosts `DomObserverSource` or bridges page-context adapter messages; observes active tab URL/DOM state. | Validates origin and message schema from `window.postMessage` before forwarding; strips/rejects any unexpected fields or credential-like payloads. |
| **Background Service Worker** | Coordinates `PlatformAdapter` normalization, multi-tab correlation, deduplication/reconciliation, local persistence (`IndexedDB` / `chrome.storage.local`), and source health. | Validates `sender.tab.id`, `sender.url`/origin, and typed message schemas on `chrome.runtime.onMessage`. Correlates events by `(tabId, windowId, conversationKey)`. |
| **Popup / Dashboard UI** | Renders normalized ledger, token/context estimates, source-health badges, disclosures, and user settings. | Receives only normalized, sanitized state from the service worker; never touches raw source payloads, credentials, or raw sensitive diagnostics. |

---

## B. Normalized Conversation Model (`PROPOSED`)

All data entering the product core must conform to platform-neutral concepts. Source-specific structures (such as ChatGPT's `mapping` node dictionary, `current_node`, or DOM `data-turn-id` attributes) must **never** leak into the core.

> [!NOTE]
> The concepts below define the **core's internal vocabulary**, not a claim that every ChatGPT source exposes every field. Where a source cannot supply a field, the core explicitly represents it as unavailable/unknown.

| Concept | Platform-Neutral Responsibility | Source-Specific Capability Notes (Separated from Core) |
| :--- | :--- | :--- |
| **Conversation** | Represents a logical thread: stable internal ID, platform ID, optional platform conversation key, title (if known), active branch reference, ordered/tree turn references, and aggregate completeness state. | Private backend/export sources may provide a server conversation ID and full tree; DOM-only sources may only know the current URL key and visible turns (`TO-VERIFY`). |
| **Message** | Represents a single logical turn/slot in a conversation: internal `logicalMessageId`, optional `sourceMessageKey`, parent turn reference, identity resolution state (`resolved` vs. `unresolved_identity`), and linkage to one or more Message Versions. | Private backend `mapping` nodes may expose parent/child IDs; DOM observation may only expose rendered turn elements (`[data-message-id]`, `section[data-turn-id]` observed in exporter; live behavior `TO-VERIFY`). |
| **Message Version & Branch** | Separates version/branch relationships from lifecycle status. Each version carries `versionId`, optional `sourceVersionKey`, **origin relationship** (`original`, `edited`, `regenerated`), **selection state** (`active`, `inactive`), normalized content blocks, and parent/child branch links. | Tree-capable sources (private backend, export) can populate `inactive` sibling versions; DOM observation typically sees only the `active` rendered version (`TO-VERIFY`). Active-branch counting **must never** include `inactive` sibling versions. |
| **Author / Role** | Normalized enumeration: `user`, `assistant`, `system`, `tool`, or `unknown`. | Mapped by the `PlatformAdapter` from source-specific role labels. |
| **Message Status (Lifecycle)** | Strictly models generation lifecycle: `streaming`, `complete`, `interrupted`, or `unknown`. (Edit/regeneration provenance is modeled on **Message Version & Branch**, not here.) | Streaming sources emit `streaming` → `complete`/`interrupted`; static imports emit `complete` (or `unknown` if truncated). |
| **Timestamps** | Optional `createdAt` and `updatedAt` (normalized epoch/ISO) plus `observedAt` (when ContextGuard recorded the turn locally). | `observedAt` is always known locally; `createdAt`/`updatedAt` depend on source availability (`TO-VERIFY`). |
| **Model Metadata** | Normalized model identifier (e.g., family/slug as reported), context-window capacity (if mapped by `PlatformAdapter`), and interaction-mode flags (e.g., temporary chat, search/tool active). | Not guaranteed to be present on every message or DOM state; when absent, falls back to conversation-level or `unknown` model metadata. |
| **Source Provenance** | Records which `ExtractionSource` produced or last updated the record (e.g., `private_backend`, `dom_observer`, `manual_import`), schema/adapter version, and source-level trust/authoritativeness tier. | Always populated by ContextGuard at ingestion time. |
| **Completeness & Confidence** | Explicit quality metadata per conversation and snapshot: e.g., `complete_tree`, `active_branch_only`, `visible_dom_partial`, `imported_snapshot`, plus confidence level (`high`, `medium`, `low`). | Prevents the core from treating a partial/virtualized DOM view as a full-history count. |
| **Unavailable / Unknown Fields** | Explicit sentinel/typed representation for missing data (e.g., `unknown_model`, `missing_history_before_turn`, `uncounted_attachment_tokens`), never silently coerced to `0` or empty strings. | Critical for honest context-utilization warnings when private endpoints omit fields or DOM virtualization hides older turns. |

---

## C. Extraction Lifecycle (`PROPOSED`)

### 1. Initial Conversation Discovery
- When a supported platform tab becomes active or navigates (SPA route change), the `PlatformAdapter` detects the active conversation context (e.g., conversation key in URL or new/temporary chat state) and notifies the active `ExtractionSource`.
- If the conversation already exists in local persistence, the core loads the stored normalized state immediately while the source checks for updates.

### 2. Conversation Retrieval
- **Tree-capable candidate (e.g., `ManualImportSource` or research-only `PrivateBackendSource`):** Reads the conversation structure, validates structural integrity (non-empty, acyclic parent/child links), and passes the raw structure to the `PlatformAdapter` for normalization.
- **DOM candidate (`DomObserverSource`):** Scans the visible conversation container for rendered turns, tagging completeness as `visible_dom_partial` or `active_branch_only` if virtualization or history truncation is possible.

### 3. Incremental Updates
- Rather than replacing the entire ledger blindly on every tick, the `ExtractionSource` emits normalized delta events (new turn added, turn content updated, active branch switched) keyed by stable source/internal identifiers and checkpoints.

### 4. Streaming Updates
- During active generation, the source emits throttled/debounced `streaming` updates for the active assistant message version.
- The core updates the live token estimate in the UI at a bounded cadence and writes **periodic durable checkpoints** (e.g., every few seconds or N-token delta) to `IndexedDB` so streaming progress survives sudden worker termination.
- Final `complete` (or `interrupted`) state is persisted on stream completion or abort, without relying on a final tab-unload event or guaranteed worker shutdown callback.

### 5. Branch Changes
- When the user switches branches (e.g., viewing an earlier prompt edit or regenerated response), the `PlatformAdapter` updates the selection state of sibling versions (`active` vs. `inactive`) and the conversation's `activeBranch` pointer.
- Context-window estimation recalculates strictly along the **`active` branch path** from root to leaf; **`inactive` sibling versions are never included** in active-branch token counts.

### 6. Regeneration and Edits
- **Regeneration:** Creates a new sibling message version (`regenerated`, `active`) under the same logical parent turn, marks the prior sibling `inactive`, and keeps lifecycle status strictly orthogonal (`streaming` → `complete`/`interrupted`).
- **User Prompt Edit:** Creates a new sibling user message version (`edited`, `active`) at that logical turn position, marks the prior user version and its downstream subtree `inactive` (if tree history is available), or marks the visible version `edited` with `inactive` prior history `unavailable` if DOM-only.

### 7. Reconciliation and Duplicate Prevention
- **Logical vs. Version Identity:** Reconciliation separates **logical message identity** (position/slot in the conversation) from **message-version identity** (specific `original`, `edited`, or `regenerated` variant).
- **Prefer Stable Source Identifiers:** When a source provides stable identifiers (`sourceMessageKey` / `sourceVersionKey`), records are matched and upserted deterministically by `(platform, conversationKey, sourceMessageKey, sourceVersionKey)`.
- **Why Content Hashes Alone Are Unsafe:** Content hashes are **not** used as primary message identity because:
  1. Short/repeated user prompts (e.g., `"yes"`, `"continue"`) collide across turns.
  2. Regenerated or edited responses can produce identical text.
  3. Streaming mutations and whitespace/markdown normalization differences cause false splits.
- **`unresolved_identity` State & No Unsafe Auto-Merge:** When a source lacks stable identifiers or identity matching is uncertain, the record is tagged `unresolved_identity` and **must not** be automatically merged with existing records.
- **Safe Imported vs. Live Reconciliation:** Imported (`manual_import`) and live (`private_backend` / `dom_observer`) records are reconciled **only** when verified stable source identifiers match. When identifiers are absent or uncertain, imported and live records are kept separated by provenance (never silently merged) so ContextGuard avoids double-counting or corrupting the ledger.

### 8. Source Errors and Recovery
- **Error Classification:** Sources classify failures into `auth_required`, `rate_limited`, `schema_mismatch`, `network_error`, or `dom_selector_miss`.
- **Backoff & Circuit Breaking:** On repeated failures (`401`/`403`/`429` or `schema_mismatch`), the source enters a cooldown/degraded state rather than hammering endpoints.
- **Fallback (`UNDECIDED`):** Whether or how an active source falls back to another candidate source (if multiple sources are ever enabled) remains `UNDECIDED` and subject to owner approval, while always preserving previously persisted normalized turns.

### 9. Multi-Tab Behavior
- Each open ChatGPT tab is tracked by `(tabId, windowId, conversationKey)` in the background service worker.
- Two tabs viewing **different** conversations maintain independent active-tab states without cross-contamination.
- Two tabs viewing the **same** conversation serialize writes through the service worker's single local-persistence coordinator (keyed by normalized `conversationId`) so concurrent updates do not race or duplicate messages.

---

## D. Token and Context Estimation (`PROPOSED`)

The product core must strictly distinguish five different token concepts and never conflate response-generation usage with context-window occupancy:

1. **Reported Input Tokens (`reported_input`):** Input token count reported by a source for a specific prompt/request payload, if ever exposed (`TO-VERIFY`).
2. **Reported Output Tokens (`reported_output`):** Output token count reported by a source as generated in a specific assistant response (`TO-VERIFY`).
3. **Reported Total Tokens (`reported_total`):** Total token count **independently reported by the source** (`TO-VERIFY`). `reported_total` **must not** be automatically calculated as `reported_input + reported_output`. If both `reported_input` and `reported_output` are available and meaningful, their arithmetic sum may be represented separately as a **derived** metric (`derived_reported_sum`), clearly distinguishable from source-reported `reported_total`. Missing, unavailable, or semantically ambiguous values must never be fabricated or silently inferred.
4. **Estimated Transcript Tokens (`estimated_visible` / `estimated_full_history`):** Client-side local estimates computed from the active branch text using the `PlatformAdapter`'s tokenizer heuristic—subdivided into:
   - `estimated_visible`: computed from DOM-visible turns only (when off-screen history may be virtualized).
   - `estimated_full_history`: computed across the complete active branch from a full-tree or imported source.
5. **Actual Context-Window Occupancy (`authoritative_context_occupancy`):** The true server-side occupancy of the model's context window (including system instructions, developer/tool definitions, memory, active history, and attachments).

> [!IMPORTANT]
> **Response-generation token usage (`reported_input`, `reported_output`, `reported_total`) must NOT be treated as authoritative context-window occupancy.** Unless an authoritative source explicitly provides true context-window occupancy (`TO-VERIFY`), actual context-window occupancy is marked **`unavailable`**, and the UI presents the client-side `estimated_*` transcript figure with explicit uncertainty tags.

### Representing Uncertainty and Missing Data
- Every context-utilization reading carries:
  - **Estimation Basis:** `authoritative_context_occupancy` | `estimated_full_history` | `estimated_visible`.
  - **Actual Context Occupancy Status:** `available` (only if explicitly provided by an authoritative source) or `unavailable`.
  - **Completeness Flag:** e.g., `complete` vs. `partial_missing_history` vs. `unknown_model_limit`.
  - **Uncounted Factors List:** Explicit tags such as `attachments_uncounted`, `system_overhead_unknown`, `tool_definitions_uncounted`, or `virtualized_turns_omitted`.
- If the model's context-window limit is unknown, the core displays raw estimated tokens and marks utilization percentage as `unavailable` rather than guessing a limit.

---

## E. Local Persistence (`PROPOSED`)

All persistence is **100% local** to the user's browser, with zero external sync or ContextGuard backend. Specific storage-engine assignments remain `PROPOSED` until validated under load and MV3 restart testing.

### 1. Proposed Storage Allocation & Data Categories
- **`IndexedDB` (`PROPOSED` for structured/large records):**
  - **Normalized Conversation Data:** Normalized conversations, logical messages, message versions (`active`/`inactive`), provenance, and completeness metadata.
  - **Extraction Checkpoints:** Per-conversation sync watermarks (last observed `sourceMessageKey`/`sourceVersionKey`, last update timestamp, active source ID, and streaming checkpoint state).
- **`chrome.storage.local` (`PROPOSED` for lightweight config & state):**
  - **User Settings:** Opt-in state, active/fallback source preferences, warning thresholds, and UI preferences.
  - **Source Health:** Per-source status (`healthy`, `degraded`, `broken`, `disabled`), sanitized error category (never tokens/payloads), and last successful observation timestamp.
  - **Schema / Version Migration Info:** Explicit `storageSchemaVersion` integer and migration log so future normalized-model upgrades run deterministically on extension startup/update.

### 2. Manifest V3 Service-Worker Restart & Streaming Recovery
- **No Persistent In-Memory Globals:** MV3 service workers can terminate abruptly after idle periods or between events without firing any guaranteed shutdown callback. Extension correctness must **never** depend on in-memory globals, `unload`/`beforeunload` events, or worker shutdown hooks.
- **Durable Streaming Checkpoints:** During active `streaming`, the coordinator writes periodic durable checkpoints to `IndexedDB` (throttled to avoid excessive I/O) and flushes immediately on `complete` or `interrupted`.
- **Recovery After Service-Worker Restart:**
  1. On any service-worker wakeup (`chrome.runtime.onMessage`, `chrome.tabs.onActivated`, etc.), the coordinator rehydrates settings, source health, and active checkpoints from `chrome.storage.local` / `IndexedDB`.
  2. Any persisted message version still marked `streaming` from a prior worker lifetime (without an active stream lease) is transitioned to `interrupted` (preserving its last checkpointed text and token estimate) until a live source reconciles or completes it.

---

## F. Security and User Experience (`CONFIRMED` / `PROPOSED`)

1. **Explicit Opt-In (`PROPOSED`):** Extraction does not silently activate without user awareness. On first run, the user explicitly enables local monitoring and reviews what data is read locally.
2. **Unofficial-Extension Disclosure (`CONFIRMED`):** The onboarding UI, popup/dashboard, and store listing must clearly state that ContextGuard is an **unofficial** extension not affiliated with OpenAI, and that it may stop working if ChatGPT changes its internal implementation.
3. **Local-Only Processing (`CONFIRMED`):** All parsing, counting, token estimation, and storage occur strictly inside the user's browser. Zero telemetry, zero analytics, zero external uploads.
4. **No Credential or Sensitive Content Logging (`CONFIRMED`):**
   - Session tokens, cookies, `Authorization` headers, and account identifiers must **never** be written to `console` logs, diagnostic exports, or persistent ContextGuard storage (`chrome.storage` / `IndexedDB`).
   - Error diagnostics record only sanitized error codes/categories, never raw conversation text or auth headers.
5. **Clear Source-Health Indicators (`PROPOSED`):** The UI displays a persistent, plain-language source-health badge (e.g., *Active (Full History)*, *Active (Visible DOM Only — Partial)*, *Degraded / Rate Limited*, *Source Broken — Update Required*).
6. **Graceful Degradation (`PROPOSED`):** When an active extraction source breaks (e.g., ChatGPT changes its internal implementation or DOM), ContextGuard:
   - Preserves previously stored local history safely.
   - Displays a clear non-blocking notice explaining that live extraction is unavailable due to an upstream ChatGPT change.
   - Surfaces any owner-approved alternative or manual import option, if configured (`UNDECIDED`).

---

## G. Testing Strategy (`PROPOSED`)

All extraction and core logic should be verified with automated unit and integration tests using **synthetic, sanitized fixtures** (no live ChatGPT accounts or network calls):

1. **Branches & Regenerations:** Verify that editing a prompt or regenerating a response creates sibling versions (`edited` / `regenerated`), marks prior siblings `inactive`, switches `activeBranch`, and recalculates active-branch tokens without ever counting `inactive` sibling versions.
2. **Streaming & Interrupted Recovery:** Verify throttled durable checkpoints during `streaming`, clean transition to `complete` or `interrupted`, and recovery of stuck `streaming` records to `interrupted` after simulated worker termination (without relying on tab-unload or shutdown hooks).
3. **Duplicate Updates & `unresolved_identity`:** Verify idempotent upsert when stable source keys match, verify content-hash collisions do not falsely merge distinct turns, and verify uncertain/keyless records enter `unresolved_identity` rather than auto-merging across imported and live sources.
4. **Partial Conversations & Token Semantics:** Verify incomplete/virtualized inputs set `completeness = partial`, verify `reported_input`/`reported_output`/`reported_total` are never treated as authoritative context-window occupancy, verify `reported_total` is preserved independently from `reported_input + reported_output` (with any arithmetic sum tagged as a separate derived metric), and verify actual context occupancy defaults to `unavailable`.
5. **Missing Metadata:** Verify graceful handling when `model`, `createdAt`, or `title` is missing (`unknown_model`, `unavailable` utilization percentage).
6. **Multi-Tab & Boundary Validation:** Verify two tabs on different conversations remain isolated, two tabs on the same conversation serialize writes, and malformed/credential-bearing cross-context messages are rejected at communication boundaries.
7. **Source Failure:** Verify circuit-breaking and sanitized error reporting (zero credential leakage) when a source emits `auth_required`, `rate_limited`, or `schema_mismatch`. *(Fallback behavior is tested only if a future owner-approved fallback policy is defined; fallback remains `UNDECIDED`.)*
8. **Service-Worker Restart & Persistence:** Simulate MV3 service-worker termination mid-session and verify full state rehydration from `IndexedDB` / `chrome.storage.local`, checkpoint continuity, and schema migration.

---

## Open Questions & Verification Items (`UNDECIDED` / `TO-VERIFY`)

1. **Production Extraction-Source Selection (`UNDECIDED`):** Which candidate extraction source (or combination) the owner approves for production, noting that `DomObserverSource` and `ManualImportSource` are `PROPOSED` unapproved candidates and `PrivateBackendSource` is `CONFIRMED` research-only.
2. **Private-Backend Authentication Details (`TO-VERIFY`, Research-Only):** Whether `PrivateBackendSource` could operate via same-origin authenticated request execution without credential acquisition, or what exact auth flow is required (research-only; conflicts with `CONFIRMED` MVP §8.2 and §8.3 constraints).
3. **Exact Private Endpoint Behavior & Token Fields (`TO-VERIFY`, Research-Only):** What exact fields, rate limits, and error codes ChatGPT's internal endpoints return across Free, Plus, Pro, and Temporary Chat modes, and whether any authoritative context-window occupancy field exists.
4. **Source Orchestration & Fallback Policy (`UNDECIDED`):** Whether multiple sources can be enabled concurrently and what fallback behavior (automatic vs. user-confirmed) applies if an active source breaks.
5. **Persistence Engine Validation (`TO-VERIFY`):** Validate the proposed `IndexedDB` (conversations/checkpoints) + `chrome.storage.local` (settings/health/schema) split under MV3 service-worker restart and large-history benchmarks.
6. **DOM Selector Stability & Terms-of-Use Permissibility (`TO-VERIFY`):** Exact live-site verification of `[data-message-id]`, `section[data-turn-id]`, and virtualization behavior on `chatgpt.com`, plus Terms-of-Use permissibility for passive local DOM observation.
