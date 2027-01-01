export type AnalyticsChoice = 'granted' | 'denied';
export const ANALYTICS_CONSENT_KEY = 'gelion-analytics-consent:v1';

export function parseAnalyticsChoice(
  value: string | null,
): AnalyticsChoice | null {
  if (value === null) return null;
  try {
    const data: unknown = JSON.parse(value);
    if (
      !data ||
      typeof data !== 'object' ||
      !('version' in data) ||
      data.version !== 1 ||
      !('choice' in data)
    )
      return null;
    return data.choice === 'granted' || data.choice === 'denied'
      ? data.choice
      : null;
  } catch {
    return null;
  }
}

export function analyticsAllowed(
  enabled: boolean,
  ready: boolean,
  choice: AnalyticsChoice | null,
): boolean {
  return enabled && ready && choice === 'granted';
}
