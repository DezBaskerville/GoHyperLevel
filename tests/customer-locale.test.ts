import { describe, expect, it } from 'vitest';
import { customerCurrency, customerLocale, formatAmount, formatCents, pickStock } from '../server/services/customer-locale.js';
import { cleanVoiceSettings, defaultVoiceSettings, voicesFor } from '../server/services/voice-ai.js';

describe('location locale and currency display', () => {
  it('keeps stored EUR when the locale is English and formats 25980 with Intl', () => {
    const settings = { locale: 'en-US', currency: 'EUR' };
    expect(customerLocale(settings)).toBe('en-US');
    expect(customerCurrency(settings)).toBe('EUR');
    expect(formatAmount(25980, customerCurrency(settings), customerLocale(settings))).toBe('€25,980');
    expect(formatAmount(25980, 'USD', 'en-US')).toBe('$25,980');
    expect(formatAmount(25980.5, 'USD', 'en-US')).toBe('$25,980.50');
    expect(formatCents(2_598_000, 'USD', 'en-US')).toBe('$25,980');
    expect(formatAmount(25980, 'EUR', 'de-DE')).toContain('25.980');
    expect(formatAmount(25980, 'EUR', 'de-DE')).toContain('€');
    expect(customerLocale({})).toBe('de-DE');
    expect(customerCurrency({})).toBe('EUR');
  });

  it('does not rewrite a custom message when the locale changes', () => {
    expect(pickStock('Custom note', 'German default', 'English default', 'en-US')).toBe('Custom note');
    expect(pickStock('German default', 'German default', 'English default', 'en-US')).toBe('English default');
    expect(pickStock('', 'German default', 'English default', 'de-DE')).toBe('German default');
  });

  it('selects an en-US voice without changing a German agent', () => {
    const german = defaultVoiceSettings();
    expect(german.language).toBe('de-DE');
    expect(voicesFor('de-DE').map((v) => v.id)).toContain('Polly.Vicki-Neural');
    expect(voicesFor('en-US').map((v) => v.id)).toEqual(expect.arrayContaining(['Polly.Joanna-Neural', 'Polly.Matthew-Neural', 'Google.en-US-Neural2-F']));
    expect(cleanVoiceSettings({}, german).language).toBe('de-DE');
    expect(cleanVoiceSettings({ language: 'en-US' }, german)).toMatchObject({ language: 'en-US', voice: 'Polly.Joanna-Neural' });
  });
});
