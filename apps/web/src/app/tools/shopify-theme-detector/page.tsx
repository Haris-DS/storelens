import type { Metadata } from 'next';
import { NightSky } from '@/components/landing/night-sky';
import { SectionHeading } from '@/components/landing/section-heading';
import { ThemeDetector } from '@/components/theme-detector';

export const metadata: Metadata = {
  title: 'Shopify theme detector',
  description:
    'Find out which Shopify theme any store uses: theme name, version and whether it comes from the Shopify Theme Store. Free.',
};

export default function ThemeDetectorPage() {
  return (
    <div className="relative overflow-hidden">
      <NightSky stars={40} />
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
        <SectionHeading
          as="h1"
          eyebrow="Free tool"
          title={
            <>
              Shopify theme <span className="text-glow">detector</span>
            </>
          }
          lede="Enter any Shopify store to see the theme it runs, its version, and whether it’s an official Theme Store theme or a custom build."
        />
        <div className="mt-10">
          <ThemeDetector />
        </div>
        <p className="mt-8 text-center text-xs text-muted-foreground">
          We load the store’s public homepage once and read the theme details Shopify publishes in
          the page. No app install, nothing stored.
        </p>
      </div>
    </div>
  );
}
