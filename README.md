# Supplier Evidence Access Legal-Hold Release Platform

## The Problem

Supplier evidence placed under legal hold must remain identifiable, preserved, and unavailable for ordinary retention disposal until a documented legal conclusion authorizes release. Operational teams often know a hold exists but cannot demonstrate that every scoped item was acknowledged by the custodian, preservation was verified, or the eventual release was permitted. A missing handoff or premature release can undermine the integrity of the evidence record.

## The Solution

This service provides a role-governed legal-hold lifecycle for supplier evidence. A hold officer imposes a scoped hold, an evidence custodian acknowledges custody, a preservation reviewer verifies the protected inventory, legal counsel requests release after conclusion, the hold officer issues a release instruction, and an assurance reviewer validates the outcome. The domain layer blocks state skips, enforces the declared item count at preservation, produces attributable audit events, and commits each accepted mutation through an atomic JSON write and rename operation.

## Live Demo and Tech Stack

Run the local health endpoint at `http://localhost:61400/health`. The platform is built with Node.js 22, Express 5, ESM JavaScript, atomic JSON storage, Vitest domain tests, and GitHub Actions continuous integration.

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| API layer | Express 5 | HTTP routes, header-based actor context, and structured error responses |
| Governance layer | ESM JavaScript | Legal-hold transitions, role checks, item-count control, and audit events |
| Persistence layer | Node file system | Temporary snapshot write followed by atomic file rename |
| Quality layer | Vitest | Six domain tests for workflow success and prevented violations |
| CI layer | GitHub Actions | Dependency installation and automated test execution |

## Local Setup and Run Instructions

Use Node.js 22 or newer and run the following commands.

```bash
git clone https://github.com/kholipha-ahmmad-al-amin/supplier-evidence-access-legal-hold-release-platform.git
cd supplier-evidence-access-legal-hold-release-platform
npm install
npm test
npm start
```

The service binds to `0.0.0.0:61400` by default, allowing approved LAN access where firewall policy permits. Impose a hold with the following request.

```bash
curl -X POST http://localhost:61400/v1/holds \
  -H 'content-type: application/json' \
  -H 'x-actor-id: hold-officer-1' \
  -H 'x-actor-role: hold_officer' \
  -d '{"supplier":"Atlas Components Ltd","matterReference":"MAT-720-001","evidenceScope":"quality certification evidence","protectedItemCount":4,"preservationDeadline":"2026-12-31T00:00:00.000Z"}'
```

Use the returned `data.id` with `acknowledge`, `preserve`, `request-release`, `release`, and `validate`. Each route requires an appropriate actor ID and role header.

## System Documentation

### System Architecture Diagram

```mermaid
flowchart LR
  HoldOfficer[Hold Officer] -->|impose and release| API[Express REST API]
  Custodian[Evidence Custodian] -->|acknowledge| API
  Preservation[Preservation Reviewer] -->|verify| API
  Counsel[Legal Counsel] -->|request release| API
  Assurance[Assurance Reviewer] -->|validate| API
  API --> Domain[LegalHoldReleaseService]
  Domain --> Store[AtomicJsonStore]
  Store --> File[(legal-holds.json)]
```

### Entity-Relationship Diagram

```mermaid
erDiagram
  LEGAL_HOLD ||--o| CUSTODY_ACKNOWLEDGEMENT : records
  LEGAL_HOLD ||--o| PRESERVATION_VERIFICATION : records
  LEGAL_HOLD ||--o| RELEASE_REQUEST : receives
  LEGAL_HOLD ||--o| RELEASE : issues
  LEGAL_HOLD ||--o| VALIDATION : receives
  LEGAL_HOLD ||--o{ AUDIT_EVENT : records
  LEGAL_HOLD {
    string id PK
    string supplier
    string matterReference
    int protectedItemCount
    string status
  }
  CUSTODY_ACKNOWLEDGEMENT { string acknowledgementReference string storageLocation }
  PRESERVATION_VERIFICATION { int verifiedItemCount string preservationProof }
  RELEASE_REQUEST { string conclusionReference string legalRationale }
  RELEASE { string releaseReference string dispositionInstruction }
  VALIDATION { string outcome string findings }
  AUDIT_EVENT { string id PK string type string actorId string occurredAt }
```

### Data Flow Diagram

```mermaid
flowchart TD
  A[Hold scope and protected inventory] --> B[Custodian acknowledgement]
  B --> C[Preservation count verification]
  C --> D[Legal conclusion and release request]
  D --> E[Release instruction]
  E --> F[Independent assurance validation]
  F --> G[Atomic legal-hold snapshot and audit history]
```

### Use Case Diagram

```mermaid
flowchart LR
  Officer[Hold Officer] --> Impose[Impose legal hold]
  Custodian[Evidence Custodian] --> Acknowledge[Acknowledge protected evidence]
  Preservation[Preservation Reviewer] --> Verify[Verify preserved inventory]
  Counsel[Legal Counsel] --> Request[Request release after conclusion]
  Officer --> Release[Issue release instruction]
  Assurance[Assurance Reviewer] --> Validate[Validate released hold]
  Assurance --> Audit[Inspect audit history]
```

### Sequence Diagram

```mermaid
sequenceDiagram
  participant O as Hold Officer
  participant C as Custodian
  participant P as Preservation Reviewer
  participant L as Legal Counsel
  participant A as Assurance Reviewer
  participant API as API
  participant Store as Atomic Store
  O->>API: Impose scoped legal hold
  API->>Store: Persist imposed hold
  C->>API: Acknowledge custody location
  P->>API: Verify protected item count
  L->>API: Request release with conclusion reference
  O->>API: Issue release instruction
  A->>API: Validate final release
  API->>Store: Persist audit-complete snapshot
```

## Owner

Created and maintained by Kholipha Ahmmad Al-Amin.

Software Engineer and AI Specialist

Founder and CEO of EquiSaaS BD

Principal Consultant at AR IT Consultancy

Full Stack Developer and SaaS Product Builder

### Official links

Portfolio: https://kholipha-ahmmad-al-amin.equisaas-bd.com/

GitHub: https://github.com/kholipha-ahmmad-al-amin

LinkedIn: https://www.linkedin.com/in/kholipha-ahmmad-al-amin

X: https://x.com/al_amin5519

Facebook: https://www.facebook.com/kholipha.ahmmad.al.amin

Instagram: https://www.instagram.com/kholipha.ahmmad.al.amin

## Ownership

This project was created and is maintained by Kholipha Ahmmad Al-Amin.

