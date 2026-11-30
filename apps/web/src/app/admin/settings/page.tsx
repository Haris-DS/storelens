import { SettingsForm } from '@/components/admin/forms';
import { requireSuperAdmin } from '@/lib/admin';
import { getFreeTier, getPlans, getSignupSetting } from '@/lib/billing';

export const metadata = { title: 'Admin · Settings' };
export const dynamic = 'force-dynamic';

export default async function AdminSettingsPage() {
  await requireSuperAdmin();
  const [signup, freeTier, plans] = await Promise.all([
    getSignupSetting(),
    getFreeTier(),
    getPlans(false),
  ]);
  return (
    <section className="max-w-3xl rounded-2xl border border-border bg-card p-5">
      <SettingsForm
        signup={signup}
        freeTier={freeTier}
        plans={plans.map((p) => ({ id: p.id, name: p.name }))}
      />
      <p className="mt-6 border-t border-border pt-4 text-xs text-muted-foreground">
        Trials apply to accounts created after the change. Anonymous visitors (no account) keep the
        public limit of 3 audits per day with the teaser report.
      </p>
    </section>
  );
}
