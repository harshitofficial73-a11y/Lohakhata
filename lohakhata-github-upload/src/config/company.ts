/**
 * Business identity and GST configuration. Edit here; nothing else is hardcoded.
 * GSTIN and state code are left blank until the business provides them.
 */
export const COMPANY = {
  name: "Umakant Pandey Iron Steel Works",
  appName: "Lohakhata",
  tagline: "Iron & steel ledger",
  gstin: undefined as string | undefined,
  stateCode: undefined as string | undefined,
  /** Reminder cadence in days for overdue customer payments. */
  reminderIntervalDays: 3,
};

/** GST slabs offered on bills. Edit to match current rates. Percent values. */
export const GST_RATES = [0, 5, 12, 18, 28] as const;
export const DEFAULT_GST_RATE = 18;
/** Every bill is taken as carrying this GST. The amount entered is the total, GST included. */
export const DEEMED_GST_RATE = 18;
