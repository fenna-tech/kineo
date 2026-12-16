// Public entry point for @kineo/shared. Apps import everything from here.
export {
  MAX_TAX_RATE_BASIS_POINTS,
  addCents,
  applyTax,
  assertCents,
  assertTaxRate,
  centsToInput,
  formatCad,
  formatPercent,
  multiplyCents,
  parseCad,
  parsePercent,
  taxCents,
} from "./money";
export { checkPriceItem } from "./priceList/item";
export type { PriceItemDraft, PriceItemErrors } from "./priceList/item";
export * from "./schemas/models";
export type * from "./types/models";
export {
  buildInvoiceNumber,
  DEFAULT_INVOICE_NUMBER_FORMAT,
  highestInvoiceNumber,
  INVOICE_NUMBER_PART_LABELS,
  INVOICE_NUMBER_PARTS,
  INVOICE_NUMBER_SEPARATOR_LABELS,
  INVOICE_NUMBER_SEPARATORS,
  invoiceIssuedOn,
  invoiceNumberDigitsExample,
  invoiceNumberPartExample,
  invoiceNumberLabel,
  invoiceNumberFormatSchema,
  invoiceNumberPartSchema,
  invoiceNumberSeparatorSchema,
  invoiceNumberStartProblem,
  MAX_INVOICE_NUMBER_DIGITS,
  MAX_INVOICE_NUMBER_PREFIX,
  MAX_INVOICE_NUMBER_START,
  MIN_INVOICE_NUMBER_DIGITS,
  moveInvoiceNumberPart,
  nextInvoiceNumber,
} from "./invoices/number";
export type {
  InvoiceNumberFormat,
  InvoiceNumberPart,
  InvoiceNumberSeparator,
  OptionalInvoiceNumberPart,
} from "./invoices/number";
export { invoiceTotals, lineFromPriceItem, lineTotalCents } from "./invoices/totals";
export type {
  InvoiceTaxSettings,
  InvoiceTotals,
  LineFromPriceItem,
  PricedLine,
} from "./invoices/totals";
export {
  InvoiceRuleError,
  canChangeStatus,
  invoiceLocks,
  markCancelled,
  markPaid,
  markSent,
  undoPaid,
} from "./invoices/status";
export type { InvoiceLocks } from "./invoices/status";
export { addVisitToInvoice, removeVisitFromInvoice, uninvoicedVisits } from "./invoices/visits";
export {
  newestVisitFirst,
  continueLabel,
  pickedVisitIds,
  readyPatients,
  uninvoicedVisitsFor,
} from "./invoices/visitPicker";
export type { ReadyPatient } from "./invoices/visitPicker";
export {
  INVOICE_GROUP_KEYS,
  INVOICE_GROUP_LABELS,
  INVOICE_GROUP_SHORT_LABELS,
  formatVisitDays,
  groupVisitDates,
  initialInvoiceGroup,
  invoiceDetailLine,
  invoiceGroupPill,
  invoiceGroups,
  invoiceTaxLabel,
  invoiceVisitDates,
  parseInvoiceGroup,
} from "./invoices/detail";
export type { InvoiceGroup, InvoiceGroupKey, VisitDay } from "./invoices/detail";
export { NO_SENDER_MESSAGE, sendProblems } from "./invoices/sendProblems";
export type { SendProblem } from "./invoices/sendProblems";
export { NoteRuleError, addToNote, isNoteLocked, replaceNote } from "./notes/rules";
export { glossaryFor, SHORTHAND_GLOSSARY, usesShorthand } from "./suggestions/glossary";
export {
  buildSuggestionPrompt,
  MAX_EXAMPLE_CHARS,
  MAX_SUGGESTION_EXAMPLES,
  pickExamples,
} from "./suggestions/buildPrompt";
export type { SuggestionPromptInput } from "./suggestions/buildPrompt";
export { buildRatingPrompt, ratingPasses, SUGGESTION_TRIES } from "./suggestions/rating";
export {
  filterSuggestion,
  MAX_SUGGESTION_CHARS,
  stripRepeatedStart,
} from "./suggestions/filterSuggestion";
export type { NoteInvoiceStatus } from "./notes/rules";
export {
  PROFILE_FIELD_KEYS,
  PROFILE_FIELD_LABELS,
  hasInvoiceSender,
  invoiceProfileLines,
  isProfileComplete,
  profileErrors,
  profileFieldHint,
  profileFieldsOf,
  profileWithSignUpName,
} from "./profile/rules";
export type { ProfileFieldError, ProfileFieldKey, ProfileFields } from "./profile/rules";
export { homeGroups, readyToInvoice } from "./home/grouping";
export type { HomeGroups, ReadyToInvoice } from "./home/grouping";
export { lastVisit, recentPatients, searchPatients, visitOnDate } from "./patients/lookup";
export {
  MAX_PARENT_NAME_LENGTH,
  MAX_PARENT_NAMES,
  MAX_PATIENT_CUSTOM_DETAIL_LABEL_LENGTH,
  MAX_PATIENT_CUSTOM_DETAIL_VALUE_LENGTH,
  MAX_PATIENT_CUSTOM_DETAILS,
  MAX_PATIENT_EMAIL_LENGTH,
  MAX_PATIENT_PHONE_LENGTH,
  PATIENT_EMAIL_PATTERN,
  isPatientEmail,
  emptyPatientInfo,
  invoicePatientDetails,
  normalisePatientDetails,
  patientDetailsErrorRow,
  patientDetailsErrors,
  patientInfoOf,
  withoutError,
} from "./patients/details";
export type {
  InvoicePatientDetailsSource,
  NormalisedPatientDetails,
  PatientCustomDetailInput,
  PatientDetailsErrorField,
  PatientDetailsErrors,
  PatientDetailsInput,
  PatientInfo,
} from "./patients/details";
export { formatPhone } from "./patients/phone";
export {
  ageOn,
  formatDayMonth,
  formatDayMonthYear,
  formatInvoiceDate,
  INVOICE_DATE_FORMATS,
  INVOICE_DATE_FORMAT_LABELS,
  DEFAULT_INVOICE_DATE_FORMAT,
  type InvoiceDateFormat,
  formatEdited,
  formatLastVisit,
  formatLongDate,
  formatNoteTitle,
  formatTodayTitle,
  formatWeekdayDayMonth,
  isNoteShortened,
  localDateString,
  noteExcerpt,
} from "./dates/display";
export { countLabel, todoCounts } from "./home/todo";
export type { TodoCounts } from "./home/todo";
export { LOGO_TYPES, MAX_LOGO_BYTES, logoFileError } from "./style/logo";
export { signInError } from "./auth/signInErrors";
export { rememberSignUpName, takeSignUpName } from "./auth/signUpName";
export { clerkErrorDetails } from "./auth/clerkErrorDetails";
export { SIGN_IN_UNFINISHED, signInNextStep } from "./auth/signInNextStep";
export type { SignInNextStep, SignInProgress } from "./auth/signInNextStep";
export {
  SIGN_UP_CONSENT_MISSING,
  SIGN_UP_EMAIL_INVALID,
  SIGN_UP_NAME_MISSING,
  signUpError,
  signUpProblems,
} from "./auth/signUpRules";
export type { SignUpDraft, SignUpError, SignUpErrorField } from "./auth/signUpRules";
export { fullNameFrom, ssoOutcome } from "./auth/sso";
export type { SsoAttempt, SsoOutcome } from "./auth/sso";
export type { ClerkErrorLike, SignInError, SignInErrorField } from "./auth/signInErrors";
export { uploadRejectionMessage } from "./sync/rejections";
export type { UploadRejection } from "./sync/rejections";
export {
  APPEARANCE_LABELS,
  APPEARANCE_SETTINGS,
  DEFAULT_APPEARANCE,
  appearanceSummary,
  parseAppearance,
  resolveAppearance,
} from "./appearance/appearance";
export type { AppearanceSetting, ResolvedAppearance } from "./appearance/appearance";
export {
  SKELETON_MIN_VISIBLE_MS,
  SKELETON_SHOW_AFTER_MS,
  createSkeletonGate,
} from "./loading/skeletonGate";
export type { SkeletonGate, SkeletonGateOptions } from "./loading/skeletonGate";
export {
  FIRST_SYNC_OFFLINE_AFTER_MS,
  SIGN_IN_TEXT_AFTER_MS,
  firstSyncCopy,
  firstSyncPhase,
} from "./loading/firstSync";
export type { FirstSyncPhase, SyncStatusSummary } from "./loading/firstSync";
export {
  PENDING_CHANGES_CHECK_MS,
  syncDot,
  syncDotLabel,
  watchPendingChanges,
} from "./loading/syncDot";
export type { SyncDot } from "./loading/syncDot";
export {
  REACHABILITY_CHECK_MS,
  REACHABILITY_MISSES,
  REACHABILITY_TIMEOUT_MS,
  watchReachability,
  withReachability,
} from "./loading/reachability";
export type { ReachabilityOptions } from "./loading/reachability";
export { notYetOnServerCopy } from "./invoices/offline";
export { recentRows } from "./patients/recentRows";
export type { RecentRow } from "./patients/recentRows";
export {
  invoiceStyleSummary,
  priceListSummary,
  profileProblem,
  profileSummary,
} from "./settings/summaries";
export type { SettingsSummary } from "./settings/summaries";
export { dayInputValue, parseDayInput } from "./funding/dates";
export type { DayInputResult } from "./funding/dates";
export { FUNDING_PRESETS, presetDraft } from "./funding/presets";
export type { FundingPreset, FundingPresetKey } from "./funding/presets";
export {
  FundingRuleError,
  activeFundingsFor,
  endedFundingsFor,
  formatFundingPeriod,
  fundingEndedOn,
  fundingNotice,
  fundingTypeErrors,
  fundingTypeProblem,
  fundingTypeRow,
  fundingTypesSummary,
  fundingTypeUsage,
  isFundingActive,
  patientFundingErrors,
  sentenceLabel,
} from "./funding/rules";
export type {
  FundingFormError,
  FundingTypeDraft,
  FundingTypeError,
  FundingTypeRow,
} from "./funding/rules";
export {
  billToFor,
  billToOptions,
  billToProblems,
  billToSummary,
  defaultBillTo,
  lineDateLabel,
  linesLosingDate,
  linesToAutoDate,
  refreshDraftBillTo,
  resolvedBillTo,
  serviceDatesForNewLine,
} from "./funding/billTo";
export type { BillToOption, BillToProblem, BillToTarget } from "./funding/billTo";
export {
  assertVisitDeletable,
  assertVisitRedatable,
  VISIT_DATE_IN_FUTURE,
  VISIT_DATE_MISSING,
  VISIT_ON_INVOICE_DATE,
  readVisitDateInput,
  VISIT_ON_INVOICE_DELETE,
  visitDateProblem,
} from "./visits/corrections";
export {
  addItemToDraft,
  assertVisitItemsEditable,
  linesFromVisitItems,
  linesLeavingWithVisit,
  removeDraftItem,
  setDraftQuantity,
  VISIT_ITEMS_ON_INVOICE,
  visitItemsSummary,
} from "./visits/items";
export type { VisitItemDraft } from "./visits/items";
export { FEEDBACK_EMAIL, LEGAL_LINKS, accountRequestMailto, feedbackMailto } from "./links";
export {
  ACCOUNT_DELETION_DAYS,
  ACCOUNT_DELETION_FAILED,
  ACCOUNT_DELETION_OFFLINE,
  ACCOUNT_DELETION_SIGNED_OUT,
  AccountDeletionError,
  DELETION_CHECK_WAIT_MS,
  accountDeletionDate,
  accountRpcStatusMessage,
  cancelAccountDeletion,
  deleteAccountConfirmation,
  expectedDeletionDate,
  fetchAccountRpc,
  formatDeletionDate,
  pendingDeletionMessage,
  requestAccountDeletion,
} from "./account/deletion";
export type { AccountDeletionRpc, AccountFetch, CallAccountRpc } from "./account/deletion";
export {
  DEFAULT_DRAFT_DAY,
  DEFAULT_FIELD_GROUPS,
  DEFAULT_PERSON_TERM,
  MAX_CUSTOM_PERSON_WORD_LENGTH,
  MAX_DRAFT_DAY,
  MIN_DRAFT_DAY,
  PATIENT_FIELD_CHOICES,
  billingPayerSchema,
  customPersonTermSchema,
  followPracticeFields,
  invoiceFrequencySchema,
  needsOnboarding,
  patientFieldGroupSchema,
  personTermSchema,
  practiceCustomFieldSchema,
  practiceCustomFieldsSchema,
  practiceProfileDraftOf,
  resolvedFieldGroups,
  resolvedPersonTerm,
  samePracticeProfileDraft,
  tidyPersonWord,
  withPracticeFields,
  withoutEmptyPracticeFields,
} from "./practice/profiles";
export type {
  BillingPayer,
  CustomPersonTerm,
  PracticeProfileDraft,
  InvoiceFrequency,
  PatientFieldGroup,
  PersonTerm,
  PracticeCustomField,
  ProfileSettingsInput,
} from "./practice/profiles";
export {
  checkCustomPersonTerm,
  choiceWords,
  noteWords,
  personCopy,
  personWords,
  practiceNaming,
  practiceWords,
  suggestedPlural,
  typedCustomPersonTerm,
} from "./practice/terms";
export { FREQUENCIES, FREQUENCY_LABELS, PAYERS, ordinal, payerLabel } from "./practice/copy";
export type {
  CustomPersonTermCheck,
  CustomPersonTermInput,
  NoteWords,
  PersonNaming,
  PersonWords,
} from "./practice/terms";
export {
  MAX_CONTACTS,
  MAX_MONTHLY_RATE_CENTS,
  profileContactSchema,
  profileDetailsSchema,
  stayKindSchema,
} from "./practice/details";
export type { ProfileContact, ProfileDetails, StayKind } from "./practice/details";
export {
  BUILT_IN_TEMPLATES,
  MAX_SECTION_OPTION_LENGTH,
  MAX_SECTION_TEXT_LENGTH,
  MAX_TEMPLATE_OPTIONS,
  MAX_TEMPLATE_SECTIONS,
  noteSectionKindSchema,
  noteTemplateSchema,
  noteTemplateSectionSchema,
  noteTemplateSectionsSchema,
  sectionsToNoteText,
  visitSectionsSchema,
  writtenSections,
} from "./practice/templates";
export type {
  BuiltInTemplate,
  SectionValues,
  NoteSectionKind,
  NoteTemplate,
  NoteTemplateSection,
  VisitSections,
} from "./practice/templates";
export {
  billingMonthFor,
  daysInCalendarMonth,
  daysInResidence,
  monthlyChargeCents,
  monthlyLine,
} from "./invoices/monthly";
export type { BillingMonth, MonthlyLine, StayDates } from "./invoices/monthly";
export { monthlyRun } from "./invoices/monthlyRun";
export type {
  MonthlyPayer,
  MonthlyRun,
  MonthlyRunRow,
  MonthlyRunTotals,
} from "./invoices/monthlyRun";
export {
  familyContact,
  initials,
  isDischarged,
  nextDraftDate,
  patientColumns,
} from "./patients/directory";
export type { PatientColumn } from "./patients/directory";
export {
  noteTemplatesSummary,
  practiceProfileSummary,
  sectionCountLabel,
} from "./settings/practiceSummaries";
