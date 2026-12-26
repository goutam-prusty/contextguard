# ContextGuard — Revised Architectural Direction (Addendum)

**Status:** Active Architectural Addendum  
**Scope:** Documentation only — no implementation, dependencies, permissions, or network activity  
**Date:** 2026-11-26

---

## 1. Purpose and Relationship to the Original Playbook

This document is an architectural addendum to the original ContextGuard project playbook. It records the owner's revised architectural direction, distinguishes owner-approved decisions from assistant recommendations, proposals, and unresolved questions, and establishes boundaries for the next investigation phase.

- **Traceability:** Original playbook requirements are not silently deleted or rewritten. Confirmed MVP requirements and their relationship to future proposals are documented in [Section 7](#7-confirmed-mvp-requirements-and-reconsideration-boundaries).
- **Status Taxonomy:**
  - `CONFIRMED`: Explicitly approved by the project owner.
  - `PRD-SUGGESTED`: Originating from the original product requirements / playbook.
  - `DERIVED`: Logically derived from confirmed direction or constraints.
  - `PROPOSED`: Recommended by the assistant or awaiting owner approval.
  - `UNDECIDED`: Open decision with no approved resolution yet.
  - `TO-VERIFY`: Factual, legal, pricing, or technical claim requiring empirical verification.

---

## 2. Why the Architecture Is Being Reconsidered

The original playbook already included a `PlatformAdapter` abstraction as a `PROPOSED` architectural mechanism (with ChatGPT as the first implementation and other platforms excluded from MVP implementation), but it assumed a specific extraction mechanism tied closely to ChatGPT's web interface. Coupling the product core directly to a single platform's DOM or internal endpoints creates fragility, limits future platform expansion, and risks locking the project into an unverified data-collection strategy before feasibility, terms of use, and reliability are established.

The owner has therefore authorized stepping back from the original extraction approach to strengthen the separation between the product core and the conversation extraction source, and to evaluate data-source options behind a clean, source-independent boundary before committing to a production implementation.

---

## 3. Owner-Approved Direction (`CONFIRMED`)

The owner has explicitly approved the following direction:

1. **Source-independent architecture:** ContextGuard should use a source-independent architecture.
2. **Decoupled product core:** The product core should not depend directly on ChatGPT's DOM or private backend endpoints.
3. **Replaceable extraction interface:** Conversation extraction should sit behind a replaceable interface.
4. **Initial platform:** ChatGPT remains the first supported platform.
5. **Multi-platform extensibility:** The architecture should allow additional platforms, potentially Claude and Gemini, in the future.
6. **Investigate before committing:** Data-source options must be investigated before selecting a production implementation.
7. **Private backend API status:** The private ChatGPT backend API is a research candidate, not an approved production implementation.
8. **DOM observation status:** DOM-based observation remains a candidate, not an automatically approved production implementation.
9. **Evidence-based support claims:** No extraction source should be represented as officially supported unless evidence establishes that.

---

## 4. Recommended Target Architecture (`PROPOSED`)

> [!NOTE]
> This section records the current architectural recommendation, **not** a completed implementation. No interfaces, method signatures, data contracts, or implementation details are defined here.

### 4.1 Platform-Neutral Product Core
The product core should remain independent of how conversation data is obtained and should encompass:
- Conversation ledger
- Message and prompt/response counting
- Token estimation
- Context utilization estimation
- Model and interaction-mode awareness
- Dashboard and warnings

### 4.2 Conversation-Source Abstraction
- A stable contract between data collection and the product core.
- The core must not depend on source-specific selectors, endpoint URLs, authentication mechanisms, or response formats.

### 4.3 Platform Adapter Boundary
- ChatGPT is the first target platform.
- Future platform adapters (e.g., Claude, Gemini) should be possible without rewriting the product core.

---

## 5. Candidate Extraction Sources (`TO-VERIFY` / Research Candidates)

The following candidate data sources are to be evaluated during the feasibility phase. None is currently approved for production:

1. **Officially supported access mechanisms** (if suitable ones exist for the target use case).
2. **DOM observation** (observing rendered conversation content in the browser).
3. **Private ChatGPT backend endpoints** (research candidate only; not approved for production).
4. **User-provided conversation exports/imports** (if useful as a primary or fallback mechanism).

---

## 6. Security, Privacy, Legal, and Operational Boundaries

The following boundaries govern both research and any future design:

- **Undocumented interfaces:** Private ChatGPT backend endpoints are undocumented internal interfaces. Their pricing, availability, stability, authentication requirements, rate limits, and permitted usage are not established (`TO-VERIFY`).
- **API distinction:** The official OpenAI developer API must not be confused with ChatGPT's private web backend.
- **No assumptions on cost or permission:**
  - Do not assume that a ChatGPT subscription includes free developer API usage.
  - Do not assume that private endpoint access is free, unlimited, or permitted.
- **Terms-of-use and distribution:** Automated extraction raises terms-of-use and distribution concerns (including browser extension store policies) that require further review (`TO-VERIFY`).
- **Credential and token protection:**
  - Do not capture, expose, store, or transmit session tokens or cookies.
  - Do not implement private endpoint calls, token interception, or authentication handling.
- **Historical investigation constraints (read-only feasibility phase):**
  - During the initial read-only documentation and feasibility phase, installing any dependencies, adding Chrome/host permissions, or making network requests was prohibited. Those phase-specific investigation constraints do not universally prohibit legitimate development dependencies in later implementation phases.
- **Future implementation controls:**
  - Development dependencies (`devDependencies`) may be added when justified and approved (e.g., Foundation Phase 1 build/lint/test tooling).
  - Runtime dependencies, Chrome permissions, network behavior, and external integrations remain strictly subject to explicit owner approval and the continuing privacy requirements in [Section 7](#7-confirmed-mvp-requirements-and-reconsideration-boundaries).

---

## 7. Confirmed MVP Requirements and Reconsideration Boundaries

The original playbook established strict local-first, privacy, and zero-network MVP requirements. **All of the following remain `CONFIRMED` MVP requirements:**

### Confirmed MVP Privacy & Architecture Requirements (`CONFIRMED`)
1. **No mandatory backend** (`CONFIRMED` in §4.12 and cross-cutting constraints).
2. **No mandatory API keys** (`CONFIRMED` in §4.12 and cross-cutting constraints).
3. **No mandatory external APIs** (`CONFIRMED` in cross-cutting constraints).
4. **No extension-initiated network requests in the MVP** (`CONFIRMED` in §4.12 and §8.3).
5. **No uploading conversation content to external servers** (`CONFIRMED`).
6. **No reading ChatGPT cookies, authentication tokens, account details, or ChatGPT API traffic** (`CONFIRMED` explicit security requirement in §8.2).
7. **No telemetry or analytics in the MVP** (`CONFIRMED` in §4.12).
8. **Local-first processing and storage** (`CONFIRMED`).

### Distinction Between Confirmed Requirements and Future Proposals
- **Confirmed existing requirements:** The eight requirements above are active, `CONFIRMED` MVP requirements. Authorizing a read-only feasibility investigation of extraction strategies did **not** revoke, weaken, or downgrade any of them.
- **Unapproved future proposals (`PROPOSED` / `UNDECIDED`):** Any future proposal to change a confirmed MVP requirement (for example, permitting network calls or altering §8.2 boundaries) is a separate, unapproved proposal requiring explicit owner approval.
- **Incompatibility rule:** If a candidate extraction approach cannot operate within the `CONFIRMED` MVP requirements, that incompatibility must be reported to the owner rather than silently changing or weakening the requirements.

> [!IMPORTANT]
> The owner has authorized investigation of extraction options behind a source-independent boundary. The owner has **not** approved mandatory paid services, a backend, external transmission of conversation content, network requests in the MVP, or private endpoint extraction.

---

## 8. Decision Register

| ID | Topic | Status | Category | Notes |
| :--- | :--- | :--- | :--- | :--- |
| D-01 | Source-independent architecture | `CONFIRMED` | Owner-approved | Core decoupled from specific extraction mechanism. |
| D-02 | Decouple core from ChatGPT DOM & private endpoints | `CONFIRMED` | Owner-approved | Extraction sits behind a replaceable interface. |
| D-03 | ChatGPT as first supported platform | `CONFIRMED` | Owner-approved | Architecture must still allow future platforms (Claude, Gemini). |
| D-04 | Investigate data sources before production selection | `CONFIRMED` | Owner-approved | No production implementation until evidence is reviewed. |
| D-05 | Private ChatGPT backend API as research-only candidate | `CONFIRMED` | Owner-approved | Research-only; not an approved production implementation. |
| D-06 | DOM observation as unapproved candidate | `PROPOSED` | Candidate | Proposed candidate; not automatically approved for production. |
| D-06b | Manual export/import as unapproved candidate | `PROPOSED` | Candidate | Proposed candidate; not automatically approved for production. |
| D-07 | Evidence required before claiming official support | `CONFIRMED` | Owner-approved | No source represented as officially supported without evidence. |
| D-08 | Target layered architecture (`PlatformAdapter` / `ExtractionSource` / Core) | `PROPOSED` | Assistant recommendation | Recommended structure; preserves separation of platform semantics and acquisition. |
| D-09 | Production conversation extraction source | `UNDECIDED` | Unresolved question | Pending owner decision after feasibility and policy review. |
| D-10 | Zero extension-initiated network requests in MVP (plus no backend/API keys/external APIs) | `CONFIRMED` | Owner-approved | Active `CONFIRMED` MVP requirement (§4.12, §8.3). Any future change would be a separate unapproved proposal. |
| D-11 | DOM observation Terms-of-Use, pricing, and store distribution permissibility | `TO-VERIFY` | Unresolved question | Requires legal/policy evidence; private backend auth details remain `TO-VERIFY`, research-only. |

---

## 9. Open Questions and Required Evidence

Before selecting a production extraction source, the following must be verified:
1. **Official support & terms of use:** What access mechanisms are officially supported, and what do platform terms of use and extension store policies permit?
2. **Pricing & usage costs:** Are there any direct or indirect costs, quotas, or rate limits?
3. **Reliability & schema stability:** How stable are candidate interfaces across platform updates?
4. **Conversation completeness:** Can the source capture full conversation history, including virtualized or historical messages?
5. **Dynamic states:** How does each source handle streaming responses, message edits, regenerations, and conversation branching?
6. **Privacy, security & permissions:** What Chrome permissions (MV3) and host permissions are required, and how are least-privilege boundaries maintained?

---

## 10. Next Phase and Exit Criteria

### Next Phase: Read-Only Feasibility Investigation
Conduct a read-only feasibility investigation comparing all candidate extraction sources across:
- Official support and terms of use
- Technical access and authentication
- Pricing and possible usage costs
- Reliability and interface/schema stability
- Conversation completeness
- Streaming, edits, regenerations, and branching
- Virtualization and historical messages
- Privacy and security
- Chrome permissions and MV3 compatibility
- Maintenance cost and platform extensibility
- Distribution risks

### Exit Criteria
No **production extraction-source implementation** may begin until:
1. The feasibility evidence has been gathered and reviewed.
2. The production extraction source decision is explicitly approved by the owner and recorded.

> [!NOTE]
> This gate applies specifically to production extraction-source implementation. It does not prohibit previously planned Foundation or source-independent Core Architecture Skeleton work that does not implement an extraction source. No extraction-source implementation is authorized by this document.
