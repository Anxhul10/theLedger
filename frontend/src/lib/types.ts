// Shapes of the JSON the theLedger API returns, mirrored from the Java records. Money is always in minor units
// (paise) and every timestamp is an ISO-8601 instant string.

export type Role = 'CUSTOMER' | 'AGENT' | 'ASSESSOR' | 'MANAGER'
export const STAFF_ROLES: Exclude<Role, 'CUSTOMER'>[] = ['AGENT', 'ASSESSOR', 'MANAGER']

export interface Me {
  subject: string
  role: Role
}

// ---------------------------------------------------------------- products

export interface Coverage {
  code: string
  name: string
  limitMinor: number
  deductibleMinor: number
}

export interface Rider {
  code: string
  name: string
  loadingPct: number
}

export interface Band {
  upTo: number | null
  value: number
}

export interface BandTable {
  bands: Band[]
}

export interface RatingTable {
  baseRatePerMille: BandTable
  bandFactors: Record<string, BandTable>
  categoryFactors: Record<string, Record<string, number>>
  minPremiumMinor: number
  taxPct: number
}

export interface ClaimRules {
  stpLimitMinor: number
  minPolicyAgeDays: number
  maxReportDelayDays: number
  priorClaimWindowDays: number
  documentsRequired: number
  stpMaxFraudScore: number
  investigateFraudScore: number
}

export interface ProductVersion {
  productId: string
  version: number
  line: 'HEALTH' | 'MOTOR'
  name: string
  coverages: Coverage[]
  riders: Rider[]
  rating: RatingTable
  claimRules: ClaimRules
  createdAt: string
}

// ---------------------------------------------------------------- quotes

export interface RatingInput {
  sumInsuredMinor: number
  numeric: Record<string, number>
  categorical: Record<string, string>
  riders: string[]
}

export interface BreakdownLine {
  step: string
  detail: string
  runningMinor: number
}

export interface Premium {
  netMinor: number
  taxMinor: number
  totalMinor: number
  breakdown: BreakdownLine[]
}

export interface Quote {
  id: string
  productId: string
  productVersion: number
  holderSubject: string
  agentSubject: string | null
  holderName: string
  holderEmail: string
  inputs: RatingInput
  premium: Premium
  status: 'QUOTED' | 'BOUND'
  policyId: string | null
  createdAt: string
  expiresAt: string
}

export interface BindResult {
  policyId: string
  number: string
  status: PolicyStatus
  termStart: string
  termEnd: string
  annualPremiumMinor: number
  paymentId: string
  receiptNo: string
}

// ---------------------------------------------------------------- policies

export type PolicyStatus = 'ACTIVE' | 'GRACE' | 'LAPSED' | 'CANCELLED' | 'EXPIRED'

export interface CoverageSnapshot {
  productVersion: number
  inputs: RatingInput
  coverages: Coverage[]
}

export interface VersionView {
  validFrom: string
  validTo: string | null
  recordedFrom: string
  recordedTo: string | null
  coverage: CoverageSnapshot
  annualPremiumMinor: number
  reason: string
  endorsementId: string | null
}

export interface PolicyView {
  id: string
  number: string
  status: PolicyStatus
  productId: string
  holderSubject: string
  holderName: string
  holderEmail: string
  termStart: string
  termEnd: string
  graceUntil: string | null
  lockVersion: number
  cover: VersionView | null
}

export interface History {
  policyId: string
  versions: VersionView[]
}

export interface EndorsementResult {
  endorsementId: string
  policyId: string
  premiumDeltaMinor: number
  paymentId: string | null
  receiptNo: string | null
  lockVersion: number
  current: VersionView[]
}

export interface DocumentLink {
  url: string
  expiresAt: string
}

// ---------------------------------------------------------------- payments and renewals

export type PaymentKind = 'PREMIUM' | 'ENDORSEMENT' | 'RENEWAL' | 'REFUND'

export interface Payment {
  id: string
  policyId: string
  kind: PaymentKind
  periodStart: string
  amountMinor: number
  succeeded: boolean
  gatewayRef: string
  gatewayKey: string
  receiptNo: string | null
  createdAt: string
}

export interface PaymentResult {
  policyId: string
  status: PolicyStatus
  termStart: string
  termEnd: string
  amountMinor: number
  paymentId: string
  receiptNo: string
}

export interface Renewal {
  policyId: string
  periodStart: string
  status: string
  productVersion: number
  premiumMinor: number
  paymentId: string | null
  jobExecutionId: number | null
  createdAt: string
}

export interface RenewalStep {
  name: string
  status: string
  read: number
  written: number
  commits: number
}

export interface RenewalRun {
  jobExecutionId: number
  date: string
  cutoff: string
  status: string
  replayed: boolean
  startedAt: string | null
  endedAt: string | null
  durationMs: number | null
  renewed: number
  paymentDue: number
  lapsed: number
  reminders: number
  steps: RenewalStep[]
}

// ---------------------------------------------------------------- claims

export type ClaimStatus =
  | 'FNOL'
  | 'TRIAGE'
  | 'STP_APPROVED'
  | 'ASSESSMENT'
  | 'INVESTIGATION'
  | 'APPROVED'
  | 'REJECTED'
  | 'SETTLED'

export const CLAIM_STATUSES: ClaimStatus[] = [
  'FNOL',
  'TRIAGE',
  'STP_APPROVED',
  'ASSESSMENT',
  'INVESTIGATION',
  'APPROVED',
  'REJECTED',
  'SETTLED',
]

export type PartyType = 'PHONE' | 'BANK_ACCOUNT' | 'DEVICE' | 'GARAGE' | 'HOSPITAL'
export const PARTY_TYPES: PartyType[] = ['PHONE', 'BANK_ACCOUNT', 'DEVICE', 'GARAGE', 'HOSPITAL']

export interface ClaimDocument {
  id: string
  fileName: string
  contentType: string
  sizeBytes: number
  uploaded: boolean
}

export interface Transition {
  from: ClaimStatus | null
  to: ClaimStatus
  actor: string
  note: string | null
  at: string
}

export interface Approval {
  approver: string
  authority: string
}

export interface Settlement {
  claimId: string
  amountMinor: number
  gatewayRef: string
  settledBy: string
  at: string
}

/** List responses leave documents, history, approvals and settlement out (null). */
export interface ClaimView {
  id: string
  number: string
  policyId: string
  coverageCode: string
  lossAt: string
  reportedAt: string
  claimedMinor: number
  reserveMinor: number
  assessedMinor: number | null
  approvedMinor: number | null
  status: ClaimStatus
  straightThrough: boolean | null
  triageReasons: string[] | null
  fraudScore: number | null
  fraudReasons: string[] | null
  assessedBy: string | null
  documentsRequired: number
  decidedAt: string | null
  settledAt: string | null
  version: number
  documents: ClaimDocument[] | null
  history: Transition[] | null
  approvals: Approval[] | null
  settlement: Settlement | null
}

export interface Upload {
  documentId: string
  fileName: string
  url: string
  headers: Record<string, string[]>
  expiresAt: string
}

export interface FnolResult {
  claim: ClaimView
  uploads: Upload[]
}

export interface ApproveResult {
  decision: string
  pendingAuthority: string | null
  reason: string | null
  claim: ClaimView
}
