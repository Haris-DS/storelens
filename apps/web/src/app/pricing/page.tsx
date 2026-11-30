import type { Metadata } from 'next';
import { PricingSection } from '@/components/pricing/pricing-section';
import { Faq } from '@/components/landing/faq';
import { NightSky } from '@/components/landing/night-sky';
import { SectionHeading } from '@/components/landing/section-heading';
import { TrustSection } from '@/components/landing/trust-section';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'StoreLens plans for Shopify store owners, growing brands and agencies.',
};
export const dynamic = 'force-dynamic';

export default function PricingPage() {
  return (
    <div className="relative overflow-hidden">
      <NightSky stars={50} />
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <SectionHeading
          as="h1"
          eyebrow="Pricing"
          title={
            <>
              Plans that grow <span className="text-glow">with your store</span>
            </>
          }
          lede="Every plan includes the full evidence-based audit. Higher plans add audience, market and revenue intelligence, PDF reports and more audits."
        />
        <div className="mt-12">
          <PricingSection />
        </div>
      </div>
      <TrustSection />
      <div className="mx-auto max-w-3xl px-4 pb-24 sm:px-6">
        <Faq />
      </div>
    </div>
  );
}
