import { mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomToken } from '@storelens/shared/server';
import type { Env } from '../env';

export interface StoredObject {
  key: string;
  url: string;
}

export interface Storage {
  put(key: string, body: Buffer | string, contentType: string): Promise<StoredObject>;
  /** Delete every object under a prefix (retention cleanup). */
  deletePrefix(prefix: string): Promise<number>;
  publicUrl(key: string): string;
}

/** Object key for an audit asset: unguessable, grouped per audit for cleanup (ADR-002). */
export function auditAssetKey(auditId: string, ext: string, hint?: string): string {
  const safeHint = hint ? `${hint.replace(/[^a-z0-9_-]/gi, '').slice(0, 40)}-` : '';
  return `audits/${auditId}/${safeHint}${randomToken(12)}.${ext}`;
}

/**
 * Storage key of a report PDF: an unguessable folder holding the file under its download name,
 * so the saved file is called e.g. `Northwind-Supply-Audit-Findings-2026-12-10.pdf`. Stays under the
 * audit's prefix, so retention and audit deletion remove it with the audit's other files.
 */
export function auditDocumentKey(auditId: string, fileName: string): string {
  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 120);
  return `audits/${auditId}/${randomToken(12)}/${safeName}`;
}

class S3Storage implements Storage {
  private readonly client: S3Client;
  constructor(
    private readonly bucket: string,
    private readonly publicBase: string,
    endpoint: string,
    region: string,
    accessKeyId: string,
    secretAccessKey: string,
  ) {
    this.client = new S3Client({
      endpoint,
      region,
      credentials: { accessKeyId, secretAccessKey },
      // Supabase Storage and R2 both require path-style addressing.
      forcePathStyle: true,
    });
  }

  async put(key: string, body: Buffer | string, contentType: string): Promise<StoredObject> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
    return { key, url: this.publicUrl(key) };
  }

  async deletePrefix(prefix: string): Promise<number> {
    let deleted = 0;
    let token: string | undefined;
    do {
      const list = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const keys = (list.Contents ?? []).map((o) => o.Key).filter((k): k is string => Boolean(k));
      if (keys.length > 0) {
        await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: keys.map((Key) => ({ Key })), Quiet: true },
          }),
        );
        deleted += keys.length;
      }
      token = list.IsTruncated ? list.NextContinuationToken : undefined;
    } while (token);
    return deleted;
  }

  publicUrl(key: string): string {
    return `${this.publicBase.replace(/\/$/, '')}/${key}`;
  }
}

/** Writes to a local directory; URLs point at STORAGE_PUBLIC_URL (or file://). Dev/tests only. */
export class LocalStorage implements Storage {
  constructor(
    private readonly dir: string,
    private readonly publicBase: string | undefined,
  ) {}

  async put(key: string, body: Buffer | string, _contentType: string): Promise<StoredObject> {
    const file = path.join(this.dir, key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
    return { key, url: this.publicUrl(key) };
  }

  async deletePrefix(prefix: string): Promise<number> {
    const target = path.join(this.dir, prefix);
    await rm(target, { recursive: true, force: true });
    return 1;
  }

  publicUrl(key: string): string {
    if (this.publicBase) return `${this.publicBase.replace(/\/$/, '')}/${key}`;
    return `file://${path.resolve(this.dir, key)}`;
  }
}

export function createStorage(env: Env): Storage {
  if (env.STORAGE_DRIVER === 'local') {
    return new LocalStorage(path.resolve(env.STORAGE_LOCAL_DIR), env.STORAGE_PUBLIC_URL);
  }
  // superRefine in env.ts guarantees these exist for the s3 driver.
  return new S3Storage(
    env.STORAGE_BUCKET,
    env.STORAGE_PUBLIC_URL ?? '',
    env.STORAGE_BUCKET_URL ?? '',
    env.STORAGE_REGION,
    env.STORAGE_ACCESS_KEY ?? '',
    env.STORAGE_SECRET_KEY ?? '',
  );
}
