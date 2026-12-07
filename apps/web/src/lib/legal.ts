/**
 * Legal entity details for the privacy policy and terms (PRD §8).
 * TODO(owner): replace the placeholders with the registered company name, address, contact
 * email and governing jurisdiction before launch (plan §1, ambiguity 4).
 */
export const LEGAL = {
  companyName: process.env.NEXT_PUBLIC_LEGAL_COMPANY_NAME ?? '[Company legal name]',
  companyAddress: process.env.NEXT_PUBLIC_LEGAL_COMPANY_ADDRESS ?? '[Registered address]',
  contactEmail: process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL ?? 'privacy@example.com',
  jurisdiction: process.env.NEXT_PUBLIC_LEGAL_JURISDICTION ?? '[Jurisdiction]',
  /** Terms of service. */
  lastUpdated: 'October 30, 2026',
  privacyLastUpdated: 'December 8, 2026',
} as const;
