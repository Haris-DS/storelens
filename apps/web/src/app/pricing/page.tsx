import type { Metadata } from 'next';
import { PricingSection } from '@/components/pricing/pricing-section';
import { Faq } from '@/components/landing/faq';

export const metadata: Metadata = {
  title: 'Pricing',
  description: 'StoreLens plans for Shopify store owners, growing brands and agencies.',
};
export const dynamic = 'force-dynamic';

export default function PricingPage() {
  return (
    <div className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:radial-gradient(60%_40%_at_50%_0%,black,transparent)]"
        aria-hidden
      />
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">Pricing</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">
            Plans that grow{' '}
            <span className="font-display font-normal italic text-gold">with your store.</span>
          </h1>
          <p className="mt-4 text-muted-foreground">
            Every plan includes the full evidence-based audit. Higher plans add audience, market and
            revenue intelligence, PDF reports and more audits.
          </p>
        </div>
        <div className="mt-12">
          <PricingSection />
        </div>
        <div className="mx-auto mt-20 max-w-3xl">
          <Faq />
        </div>
      </div>
    </div>
  );
}
