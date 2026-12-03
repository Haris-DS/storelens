import Link from 'next/link';
import { Pencil } from 'lucide-react';

/** Compact "edit" icon link used in admin tables. */
export function EditLink({ href, what }: { href: string; what: string }) {
  return (
    <Link
      href={href}
      aria-label={`Edit ${what}`}
      title={`Edit ${what}`}
      className="inline-flex h-7 items-center rounded-lg px-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      <Pencil className="h-3.5 w-3.5" aria-hidden />
    </Link>
  );
}
