import { beforeEach, describe, expect, it, vi } from 'vitest';

// Synthetic data only. The route's collaborators are stubbed with an in-memory audit and its
// companion document rows, so the test exercises the route's own type handling.

interface DocRow {
  auditId: string;
  type: string;
  status: string;
  url: string | null;
  requestedAt?: Date;
}

const state = vi.hoisted(() => ({
  role: 'owner' as 'owner' | 'admin' | 'creator',
  audit: {
    id: 'a1',
    status: 'done',
    userId: 'u1',
    pdfStatus: 'ready' as string | null,
    pdfUrl: 'https://files.example/audits/a1/t1/Store-CRO-Sales-Growth-Intelligence-Audit.pdf' as
      string | null,
  },
  docs: [] as DocRow[],
  enqueued: [] as Array<[string, string]>,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/access', () => ({
  canManageAudit: async () => ({ allowed: true, role: state.role }),
}));
vi.mock('@/lib/billing', () => ({ featuresForOwner: async () => ({ pdfExport: true }) }));
vi.mock('@/lib/queue', () => ({
  enqueuePdf: async (id: string, document: string) => {
    state.enqueued.push([id, document]);
    return 'job';
  },
}));
vi.mock('@/lib/db', () => {
  const find = (where: { auditId_type: { auditId: string; type: string } }) =>
    state.docs.find(
      (d) => d.auditId === where.auditId_type.auditId && d.type === where.auditId_type.type,
    ) ?? null;
  return {
    db: () => ({
      audit: {
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === state.audit.id ? state.audit : null,
        update: async ({ data }: { data: Partial<typeof state.audit> }) =>
          Object.assign(state.audit, data),
      },
      auditDocument: {
        findUnique: async ({
          where,
        }: {
          where: { auditId_type: { auditId: string; type: string } };
        }) => find(where),
        upsert: async ({
          where,
          create,
          update,
        }: {
          where: { auditId_type: { auditId: string; type: string } };
          create: DocRow;
          update: Partial<DocRow>;
        }) => {
          const row = find(where);
          if (row) return Object.assign(row, update);
          const created: DocRow = { ...create, url: create.url ?? null };
          state.docs.push(created);
          return created;
        },
      },
    }),
  };
});

const { GET, POST } = await import('@/app/api/audits/[id]/pdf/route');

const ctx = { params: Promise.resolve({ id: 'a1' }) };
const req = (type?: string, method = 'GET') =>
  new Request(`https://app.example/api/audits/a1/pdf${type === undefined ? '' : `?type=${type}`}`, {
    method,
  });
const json = async (res: Response) => (await res.json()) as Record<string, unknown>;

beforeEach(() => {
  state.role = 'owner';
  state.audit.pdfStatus = 'ready';
  state.audit.pdfUrl =
    'https://files.example/audits/a1/t1/Store-CRO-Sales-Growth-Intelligence-Audit.pdf';
  state.docs = [
    {
      auditId: 'a1',
      type: 'roadmap',
      status: 'ready',
      url: 'https://files.example/audits/a1/t2/Store-30-60-90-Day-Growth-Roadmap.pdf',
    },
  ];
  state.enqueued = [];
});

describe('GET /api/audits/:id/pdf?type=', () => {
  it('without a type returns the full report, exactly as before the pack', async () => {
    expect(await json(await GET(req(), ctx))).toEqual({
      type: 'audit',
      status: 'ready',
      url: state.audit.pdfUrl,
    });
  });

  it('returns each type’s own PDF and never another type’s cached file', async () => {
    const roadmap = await json(await GET(req('roadmap'), ctx));
    expect(roadmap.url).toMatch(/Roadmap\.pdf$/);
    // Findings has no render yet: no URL, even though the audit and roadmap PDFs exist.
    expect(await json(await GET(req('findings'), ctx))).toEqual({
      type: 'findings',
      status: null,
      url: null,
    });
    for (const type of ['experiments', 'technical']) {
      const res = await json(await GET(req(type), ctx));
      expect(res.url).toBeNull();
    }
  });

  it('rejects unknown types', async () => {
    expect((await GET(req('invoice'), ctx)).status).toBe(400);
  });
});

describe('POST /api/audits/:id/pdf?type=', () => {
  it('queues a render of the requested type only', async () => {
    const res = await POST(req('findings', 'POST'), ctx);
    expect(res.status).toBe(202);
    expect(state.enqueued).toEqual([['a1', 'findings']]);
    expect(state.docs.find((d) => d.type === 'findings')?.status).toBe('queued');
    // The full report's stored PDF is untouched by a companion request.
    expect(state.audit.pdfStatus).toBe('ready');
  });

  it('answers with the stored PDF of that type when it is ready', async () => {
    const res = await json(await POST(req('roadmap', 'POST'), ctx));
    expect(res).toMatchObject({ type: 'roadmap', status: 'ready' });
    expect(res.url).toMatch(/Roadmap\.pdf$/);
    expect(state.enqueued).toEqual([]);
  });

  it('keeps the full-report flow when no type is given', async () => {
    state.audit.pdfStatus = null;
    state.audit.pdfUrl = null;
    expect((await POST(req(undefined, 'POST'), ctx)).status).toBe(202);
    expect(state.enqueued).toEqual([['a1', 'audit']]);
    expect(state.audit.pdfStatus).toBe('queued');
  });

  it('keeps the existing access rules: gated creators cannot export', async () => {
    state.role = 'creator';
    expect((await POST(req('technical', 'POST'), ctx)).status).toBe(403);
    expect(state.enqueued).toEqual([]);
  });
});
