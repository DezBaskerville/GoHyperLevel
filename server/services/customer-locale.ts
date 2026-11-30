/**
 * Customer-facing locale and currency for one sub-account.
 *
 * Stored rows stay as they are: a location whose currency is EUR keeps EUR when its locale is English.
 * Display reads `settings.locale` and `settings.currency` (missing values stay de-DE and EUR).
 */

export type CustomerLocale = 'de-DE' | 'en-US';

export function customerLocale(settings: { locale?: unknown; language?: unknown } | null | undefined): CustomerLocale {
  const v = String(settings?.locale ?? settings?.language ?? '').trim();
  if (v === 'en' || v === 'en-US' || v === 'en-GB') return 'en-US';
  return 'de-DE';
}

export const isEnglishLocale = (locale: string | null | undefined) => customerLocale({ locale }) === 'en-US';

/** ISO currency already stored on the location. Never invent USD from an English locale. */
export function customerCurrency(settings: { currency?: unknown } | null | undefined, fallback = 'EUR'): string {
  const c = String(settings?.currency ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : fallback;
}

/**
 * A plain amount (25980, not cents) in the location's locale and currency.
 * en-US + USD → "$25,980"; en-US + EUR → "€25,980"; de-DE + EUR keeps the euro sign.
 * Whole English amounts drop the trailing ".00".
 */
export function formatAmount(amount: number, currency = 'EUR', locale: string = 'de-DE'): string {
  const cur = /^[A-Z]{3}$/.test(currency) ? currency : 'EUR';
  const loc = customerLocale({ locale });
  const n = Math.round((Number(amount) || 0) * 100) / 100;
  const whole = loc === 'en-US' && Number.isInteger(n);
  return new Intl.NumberFormat(loc, { style: 'currency', currency: cur, minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 }).format(n);
}

/** Cents, same rules as formatAmount. */
export function formatCents(cents: number, currency = 'EUR', locale: string = 'de-DE'): string {
  return formatAmount((cents || 0) / 100, currency, locale);
}

/** Stock copy: a blank or still-default German/English text follows the location; anything edited stays. */
export function pickStock(stored: string | null | undefined, de: string, en: string, locale: string): string {
  const s = stored ?? '';
  if (!s.trim() || s === de || s === en) return isEnglishLocale(locale) ? en : de;
  return s;
}

export const CONFIRM_SUBJECT_DE = 'Termin bestätigt: {{calendar.name}}';
export const CONFIRM_SUBJECT_EN = 'Appointment confirmed: {{calendar.name}}';
export const CONFIRM_BODY_DE =
  'Hallo {{contact.first_name|du}},\n\ndein Termin „{{calendar.name}}“ am {{appointment.start_text}} ist bestätigt.\n{{calendar.meeting_location}}\n\nTermin verwalten oder absagen: {{appointment.manage_url}}\n\nBis bald!\n{{location.name}}';
export const CONFIRM_BODY_EN =
  'Hello {{contact.first_name|there}},\n\nyour appointment “{{calendar.name}}” on {{appointment.start_text}} is confirmed.\n{{calendar.meeting_location}}\n\nManage or cancel: {{appointment.manage_url}}\n\nSee you soon!\n{{location.name}}';
export const REMINDER_SUBJECT_DE = 'Erinnerung: {{calendar.name}} am {{appointment.start_text}}';
export const REMINDER_SUBJECT_EN = 'Reminder: {{calendar.name}} on {{appointment.start_text}}';
export const REMINDER_BODY_DE =
  'Hallo {{contact.first_name|du}},\n\nkurze Erinnerung an deinen Termin am {{appointment.start_text}}.\n{{calendar.meeting_location}}\n\nAbsagen oder verschieben: {{appointment.manage_url}}';
export const REMINDER_BODY_EN =
  'Hello {{contact.first_name|there}},\n\na quick reminder of your appointment on {{appointment.start_text}}.\n{{calendar.meeting_location}}\n\nCancel or reschedule: {{appointment.manage_url}}';
export const SMS_REMINDER_DE = 'Erinnerung: {{calendar.name}} am {{appointment.start_text}}. Absagen/verschieben: {{appointment.manage_url}} – {{location.name}}';
export const SMS_REMINDER_EN = 'Reminder: {{calendar.name}} on {{appointment.start_text}}. Cancel or reschedule: {{appointment.manage_url}} – {{location.name}}';

export const REVIEW_SUBJECT_DE = 'Wie war es bei {{location.name}}?';
export const REVIEW_SUBJECT_EN = 'How was your visit with {{location.name}}?';
export const REVIEW_BODY_DE =
  'Hallo {{contact.first_name|du}},\n\ndanke, dass du bei {{location.name}} warst! Wie zufrieden bist du? Deine Bewertung dauert nur 30 Sekunden:\n{{review.url}}\n\nVielen Dank!';
export const REVIEW_BODY_EN =
  'Hi {{contact.first_name|there}},\n\nthank you for choosing {{location.name}}! How did we do? Your review takes about 30 seconds:\n{{review.url}}\n\nThank you!';

/** de or en sentence. */
export const say = (locale: string, de: string, en: string) => (isEnglishLocale(locale) ? en : de);
