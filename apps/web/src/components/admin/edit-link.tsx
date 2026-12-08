import Link from 'next/link';
import { Pencil } from 'lucide-react';

/**
 * Compact "edit" icon used in admin tables. With no `href` (nothing to edit) the icon is shown
 * greyed out with the reason as a tooltip, so every row keeps the same actions.
 */
export function EditLink({
  href,
  what,
  disabledReason = 'Nothing to edit',
}: {
  href: string | null;
  what: string;
  disabledReason?: string;
}) {
  const icon = <Pencil className="h-3.5 w-3.5" aria-hidden />;
  if (!href)
    return (
      <span
        role="img"
        aria-label={disabledReason}
        title={disabledReason}
        className="inline-flex h-7 cursor-not-allowed items-center rounded-lg px-1.5 text-muted-foreground/40"
      >
        {icon}
      </span>
    );
  return (
    <Link
      href={href}
      aria-label={`Edit ${what}`}
      title={`Edit ${what}`}
      className="inline-flex h-7 items-center rounded-lg px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {icon}
    </Link>
  );
}
