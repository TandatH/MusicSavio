'use client';

/**
 * Lightweight TR-7 conversion event helper (zero PII recorded).
 * Events: cta_click, form_view, form_submit_success, form_submit_error, phone_click, zalo_click, course_view
 */
export function trackEvent(eventName, { division = 'chung', location = '', meta = {} } = {}) {
  if (typeof window === 'undefined') return;
  const payload = {
    event: eventName,
    division,
    location,
    timestamp: new Date().toISOString(),
    ...meta,
  };
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
  try {
    window.dispatchEvent(new CustomEvent('happyday:analytics', { detail: payload }));
  } catch {
    // ignore environments without CustomEvent support
  }
}
