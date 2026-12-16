# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| CSV Formula Injection | `src/components/AdminView.tsx` | 64 | Admin CSV exports for user reports, feedback, and ledger details wrote raw strings into spreadsheet cells without neutralizing formula prefixes. | Medium | Fixed | Added `sanitizeCsvCell` to prefix leading `=`, `+`, `-`, `@`, tab, and carriage return characters with a single quote and quote/escape embedded quotes. |
| CSV Formula Injection | `src/components/LedgerView.tsx`, `src/lib/statementPdf.ts` | 739, 565 | Ledger CSV and statement CSV downloads needed consistent protection against leading spreadsheet formula characters in user-entered names and notes. | Medium | Fixed | Neutralized leading formula trigger characters (preserving negative numbers) and quoted RFC-4180 delimiters across all exported cells. |
| Role Allowlist Verification | `src/server/auth.ts` | 115 | Email-based `ADMIN_EMAILS` / `DEV_EMAILS` role allowlists needed explicit verification that the account email claim from Firebase Auth was verified, plus atomic one-time preview role claiming. | High | Fixed | Required `emailVerified` before matching environment role allowlists (`src/server/auth.ts:115-121`) and wrapped `/api/roles/claim-initial` in a database transaction (`src/server/routes.ts:2545-2561`). |
| Unbounded Request & Prototype Key Risks | `src/server/routes.ts`, `src/components/SheetImporterModal.tsx` | 70, 23 | Numeric path/body IDs, `activeMonths` keys, matrix checkoff keys, and uploaded spreadsheets needed strict bounds and prototype-key filtering. | Medium | Fixed | Added `parsePositiveInt`, `DISALLOWED_OBJECT_KEYS`, and `sanitizeActiveMonthsList` on the server (`src/server/routes.ts:70-90`) plus 5 MB / 2,500-row caps and `DISALLOWED_KEYS` checks on workbook imports (`src/components/SheetImporterModal.tsx:23-25, 174-244`). |
| Missing HTTP Hardening & Body Cap | `server.ts` | 15 | Express exposed the default `X-Powered-By` header, lacked standard response security headers, and had no explicit JSON body size limit. | Low | Fixed | Disabled `x-powered-by`, added `X-Content-Type-Options`, `Referrer-Policy`, and `Permissions-Policy` headers, and capped JSON payloads at `2mb`. |
| Dependency Audit (`xlsx` & Transitive Packages) | `package.json` | 36 | `bun audit` reported known advisories in `xlsx@0.18.5` (no newer version is published on the public npm registry) and transitive packages (`@grpc/grpc-js`, `glob`, `minimatch`). | Medium | Needs Follow-Up | Bounded client-side spreadsheet parsing to 5 MB and 2,500 rows with prototype-key filtering (`src/components/SheetImporterModal.tsx:23-25`); keep monitoring vendor release channels if switching spreadsheet parsers later. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Session Verification | `src/server/auth.ts` | Every `/api/*` request passes through `requireAuth` (`src/server/routes.ts:64`), which verifies the Bearer token with `adminAuth.verifyIdToken(token)` (`src/server/auth.ts:166`) before resolving the user record. |
| Account Switching & Ownership | `src/server/auth.ts`, `src/server/routes.ts` | QA test-account switching via `x-dev-test-user-id` requires verified Developer privileges (`req.dbUser.isDev`) and checks `users.isTestAccount = true` (`src/server/auth.ts:176-195`); all workspace queries scope strictly to `effectiveUserId`. |
| Database Queries | `src/db/index.ts`, `src/server/routes.ts` | Uses Drizzle ORM parameterized queries and transactional updates rather than raw string-interpolated SQL. |
| Server-Side Secrets & Firebase Config | `src/server/firebase-admin.ts`, `src/db/index.ts` | Database credentials (`SQL_USER`, `SQL_PASSWORD`, `SQL_HOST`) and environment role allowlists are read exclusively on the server via `process.env` and never sent to the browser. |
| Duplicate Mutation & Race Prevention | `src/components/*` | Create, update, toggle, and delete actions use confirmation dialogs, in-flight ref guards, and disabled button states while requests execute. |

---

## PoC Verification

### 1. Spreadsheet Formula Injection in Admin & Financial CSV Exports

#### Summary
| Field | Value |
|---|---|
| Issue Type | CSV Formula Injection |
| Impact | Medium |
| Affected File | `src/components/AdminView.tsx:64`, `src/components/LedgerView.tsx:739`, `src/lib/statementPdf.ts:565` |
| Test Scenario | A user saves an entry name or feedback subject containing `=cmd\|'/C calc'!A0` and an admin or user exports a CSV file. |

#### How It Was Fixed
Each CSV exporter routes every cell through a sanitization helper that detects leading spreadsheet formula trigger characters (`=`, `+`, `-`, `@`, `\t`, `\r`) on strings and prefixes a single quote (`'`) while properly quoting commas, quotes, and newlines.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Admin clicks **Export CSV** in `AdminView.tsx` or **Download CSV** in `LedgerView.tsx` / `statementPdf.ts` with row text `=cmd\|'/C calc'!A0`. | Export builder receives the string cell. |
| 2 | `sanitizeCsvCell` (`src/components/AdminView.tsx:64-67`) or `esc` (`src/components/LedgerView.tsx:739-745`, `src/lib/statementPdf.ts:565-571`) tests `/^[=+\-@\t\r]/`. | Formula prefix detected and prefixed with `'`. |
| 3 | Output string is written as `"'=cmd\|'/C calc'!A0"` inside the CSV Blob. | **Handled Safely** — Spreadsheet software treats the cell as literal text instead of executing a formula. |

#### Conclusion
**Fix Verified** - Leading formula characters in exported CSV cells are consistently neutralized before file generation.

---

### 2. Unverified Email Role Allowlist & Initial Role Claim Race

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Verification / Concurrent Role Claim |
| Impact | High |
| Affected File | `src/server/auth.ts:115`, `src/server/routes.ts:2536` |
| Test Scenario | Two concurrent `POST /api/roles/claim-initial` requests or an unverified Firebase account matching an email in `ADMIN_EMAILS`. |

#### How It Was Fixed
Environment-based role matching now requires `emailVerified === true` from Firebase ID tokens, and initial preview role claiming runs inside a database transaction that checks for any already-claimed admin or developer account before granting the role.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with unverified email token arrives at `requireAuth` -> `getOrCreateUser`. | `emailVerified` evaluates to `false`. |
| 2 | `isAdmin` / `isDev` checks at `src/server/auth.ts:115-121` evaluate `emailVerified && adminEmails.has(normalizedEmail)`. | Both flags remain `false`. |
| 3 | Concurrent `POST /api/roles/claim-initial` calls hit `db.transaction(...)` (`src/server/routes.ts:2545-2568`). | Only the first transaction updates the row; subsequent callers receive `409 Conflict`. |

#### Conclusion
**Fix Verified** - Unverified email claims cannot acquire allowlist roles, and initial preview roles can only be claimed once atomically.

---

### 3. Prototype Key & Oversized Workbook / Identifier Handling

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Object Keys & Unbounded Upload/ID Input |
| Impact | Medium |
| Affected File | `src/server/routes.ts:70`, `src/components/SheetImporterModal.tsx:23` |
| Test Scenario | Request submits `id = "-5"` or `activeMonths = ["__proto__", "2026-01"]`, or user selects a 10 MB / 10,000-row spreadsheet. |

#### How It Was Fixed
Server handlers validate integer identifiers with `parsePositiveInt`, reject `__proto__`, `constructor`, and `prototype` keys with `DISALLOWED_OBJECT_KEYS`, cap `activeMonths` to 120 unique entries, and `SheetImporterModal.tsx` rejects files over 5 MB or 2,500 rows before mapping cells.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Route receives `req.params.id = "-5"` or `months = ["__proto__", "2026-01"]`. | Enters route validation. |
| 2 | `parsePositiveInt("-5")` (`src/server/routes.ts:70-73`) returns `null`; `sanitizeActiveMonthsList` (`src/server/routes.ts:77-90`) drops `"__proto__"`. | Invalid ID rejected with `400`; prototype key stripped. |
| 3 | Oversized workbook (>5 MB or >2,500 rows) enters `handleFileChange` (`src/components/SheetImporterModal.tsx:174-191`). | **Handled Safely** — Rejected with an inline validation error prior to row processing. |

#### Conclusion
**Fix Verified** - Invalid IDs, disallowed object keys, and oversized spreadsheet imports are blocked at validation boundaries.

---

### 4. Unauthorized QA Test-Account Switching & HTTP Header Hardening

#### Summary
| Field | Value |
|---|---|
| Issue Type | Access Control & Missing Response Headers |
| Impact | High |
| Affected File | `src/server/auth.ts:176`, `server.ts:15` |
| Test Scenario | A standard signed-in user sends header `x-dev-test-user-id: 1` (targeting a non-test user account) with a >2 MB JSON body. |

#### How It Was Fixed
Express caps JSON request bodies at `2mb`, strips `X-Powered-By`, sets standard content-sniffing/referrer/permissions headers, and `requireAuth` rejects any `x-dev-test-user-id` switch unless `req.dbUser.isDev` is true and the target record has `isTestAccount = true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with >2 MB JSON body hits `express.json({ limit: '2mb' })` (`server.ts:23`). | Rejected with payload-too-large error before route execution. |
| 2 | Standard user sends `x-dev-test-user-id: 1` after passing Firebase ID token verification. | Enters test-switch check at `src/server/auth.ts:176-182`. |
| 3 | `!req.dbUser.isDev` triggers `403 Forbidden`; even for a Dev user, `and(eq(users.id, testId), eq(users.isTestAccount, true))` (`src/server/auth.ts:190`) prevents switching into real accounts. | **Handled Safely** — Non-dev and non-test-account targets are blocked with `403`. |

#### Conclusion
**Fix Verified** - Account switching is restricted to verified developer sessions targeting explicitly flagged QA test accounts, while HTTP responses include protective headers and payload limits.
