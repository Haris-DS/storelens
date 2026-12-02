/**
 * The developer the reports recommend for implementation (the StoreLens owner by default).
 * Set on Vercel: DEVELOPER_NAME, DEVELOPER_TITLE, DEVELOPER_BOOKING_URL (https, e.g. a calendar
 * or WhatsApp link), DEVELOPER_PHOTO_URL (https). All optional: without a name the report
 * says "our Shopify CRO developer" and the button opens the request form.
 */
export interface DeveloperProfile {
  name: string | null;
  title: string;
  bookingUrl: string | null;
  photoUrl: string | null;
}

function httpsUrl(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function developerProfile(): DeveloperProfile {
  const name = process.env.DEVELOPER_NAME?.trim().slice(0, 80) || null;
  return {
    name,
    title:
      process.env.DEVELOPER_TITLE?.trim().slice(0, 120) || 'Shopify developer & CRO specialist',
    bookingUrl: httpsUrl(process.env.DEVELOPER_BOOKING_URL),
    photoUrl: httpsUrl(process.env.DEVELOPER_PHOTO_URL),
  };
}
