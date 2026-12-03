import { describe, expect, it } from 'vitest';
import type { Env } from '../../src/env';
import { deleteAuditAssets } from '../../src/jobs/maintenance';
import type { Storage } from '../../src/services/storage';

describe('delete_audit_assets', () => {
  it('removes each deleted audit’s files and keeps going after a failure', async () => {
    const prefixes: string[] = [];
    const storage = {
      deletePrefix: async (prefix: string) => {
        prefixes.push(prefix);
        if (prefix.includes('bad')) throw new Error('boom');
        return 1;
      },
    } as unknown as Storage;
    const r = await deleteAuditAssets({
      auditIds: ['a1', 'bad', 'a2'],
      storage,
      prisma: {} as never,
      env: {} as Env,
    });
    expect(prefixes).toEqual(['audits/a1/', 'audits/bad/', 'audits/a2/']);
    expect(r.cleaned).toBe(2);
  });
});
