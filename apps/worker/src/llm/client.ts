import type { z } from 'zod';
import type { PrismaClient } from '@storelens/db';
import { toJsonValue } from '@storelens/db';
import { contentHash, sha256Hex } from '@storelens/shared/server';
import type { Logger } from 'pino';
import { costCents } from './pricing';
import type { LlmImage, LlmProvider } from './provider';

export interface StructuredCall<T extends z.ZodObject> {
  promptName: string;
  promptVersion: number;
  system: string;
  user: string;
  images: LlmImage[];
  schema: T;
  model: string;
  maxTokens: number;
  timeoutMs?: number;
  effort?: 'low' | 'medium' | 'high';
  /** For LlmCall rows and cache keys. */
  checkId?: string;
}

export type StructuredResult<T> =
  | { ok: true; output: T; cached: boolean; costCents: number }
  | {
      ok: false;
      reason: 'invalid_output' | 'provider_error' | 'cost_cap' | 'unavailable' | 'time_budget';
      detail?: string;
      costCents: number;
    };

export interface LlmClientOptions {
  provider: LlmProvider;
  auditId: string;
  /** Hard cap for this audit in cents (PRD cost target). */
  maxCostCents: number;
  prisma?: PrismaClient;
  log: Logger;
  /**
   * Wall-clock time (ms since epoch) by which every AI call must be finished, so the AI step can
   * never push the audit past its overall limit. Calls that cannot start in time are skipped
   * (the check becomes "not verifiable"); running calls are cut off at the deadline.
   */
  deadline?: number;
}

/** Longest a single AI call may take, so one slow model cannot eat the whole budget. */
const MAX_CALL_MS = 25_000;
/** Below this much remaining time a new call is not started. */
const MIN_CALL_MS = 6_000;

/**
 * The single gateway for every LLM call (PRD §7): versioned prompts, zod-validated output,
 * one retry on invalid output, timeout, token + cost logging to LlmCall, per-audit cost cap,
 * and a cache keyed by (checkId, prompt version, model, content hash).
 */
export class LlmClient {
  private spent = 0;
  private readonly memoryCache = new Map<string, unknown>();

  constructor(private readonly options: LlmClientOptions) {}

  get costCents(): number {
    return Math.round(this.spent * 10_000) / 10_000;
  }

  async callStructured<T extends z.ZodObject>(
    call: StructuredCall<T>,
  ): Promise<StructuredResult<z.infer<T>>> {
    const key = this.cacheKey(call);
    const cached = await this.readCache(key, call.schema);
    if (cached !== null) {
      await this.logCall(call, { inputTokens: 0, outputTokens: 0 }, 0, 0, true, true, undefined);
      return { ok: true, output: cached, cached: true, costCents: 0 };
    }

    if (this.spent >= this.options.maxCostCents) {
      this.options.log.warn(
        { spent: this.spent, cap: this.options.maxCostCents, checkId: call.checkId },
        'LLM cost cap reached; skipping call',
      );
      return { ok: false, reason: 'cost_cap', costCents: 0 };
    }

    let total = 0;
    let user = call.user;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const remaining = (this.options.deadline ?? Number.POSITIVE_INFINITY) - Date.now();
      if (remaining < MIN_CALL_MS) {
        this.options.log.warn(
          { checkId: call.checkId, remainingMs: Math.round(remaining), attempt },
          'AI time budget reached; skipping call',
        );
        return { ok: false, reason: 'time_budget', costCents: total };
      }
      let response;
      try {
        response = await this.options.provider.complete({
          model: call.model,
          system: call.system,
          user,
          images: call.images,
          schema: call.schema,
          maxTokens: call.maxTokens,
          timeoutMs: Math.min(call.timeoutMs ?? MAX_CALL_MS, MAX_CALL_MS, remaining),
          effort: call.effort,
        });
      } catch (error) {
        const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
        this.options.log.warn({ err: error, checkId: call.checkId, attempt }, 'LLM provider error');
        await this.logCall(call, { inputTokens: 0, outputTokens: 0 }, 0, 0, false, false, detail);
        return { ok: false, reason: 'provider_error', detail, costCents: total };
      }

      const cents = costCents(response.model, response.usage);
      total += cents;
      this.spent += cents;

      if (response.output !== null) {
        await this.logCall(
          call,
          response.usage,
          cents,
          response.latencyMs,
          false,
          true,
          undefined,
          response.model,
        );
        await this.writeCache(key, call, response.model, response.output);
        return { ok: true, output: response.output, cached: false, costCents: total };
      }

      // Mock provider with no scripted response → unavailable, no retry.
      if (response.rawText === null) {
        await this.logCall(
          call,
          response.usage,
          cents,
          response.latencyMs,
          false,
          false,
          'no output',
          response.model,
        );
        return { ok: false, reason: 'unavailable', costCents: total };
      }

      await this.logCall(
        call,
        response.usage,
        cents,
        response.latencyMs,
        false,
        false,
        'invalid output',
        response.model,
      );
      if (attempt === 0) {
        user = `${call.user}\n\nYour previous answer did not match the required JSON schema. Previous answer:\n${response.rawText.slice(0, 1500)}\n\nAnswer again with valid JSON only.`;
      }
    }
    return { ok: false, reason: 'invalid_output', costCents: total };
  }

  private cacheKey<T extends z.ZodObject>(call: StructuredCall<T>): string {
    return sha256Hex(
      [
        call.checkId ?? '-',
        call.promptName,
        String(call.promptVersion),
        call.model,
        contentHash({
          system: call.system,
          user: call.user,
          images: call.images.map((i) => sha256Hex(i.data)),
        }),
      ].join('|'),
    );
  }

  private async readCache<T extends z.ZodObject>(
    key: string,
    schema: T,
  ): Promise<z.infer<T> | null> {
    const local = this.memoryCache.get(key);
    if (local !== undefined) {
      const parsed = schema.safeParse(local);
      if (parsed.success) return parsed.data;
    }
    if (!this.options.prisma) return null;
    try {
      const row = await this.options.prisma.llmCache.findUnique({ where: { key } });
      if (!row) return null;
      const parsed = schema.safeParse(row.output);
      return parsed.success ? parsed.data : null;
    } catch (error) {
      this.options.log.debug({ err: error }, 'LLM cache read failed');
      return null;
    }
  }

  private async writeCache<T extends z.ZodObject>(
    key: string,
    call: StructuredCall<T>,
    model: string,
    output: unknown,
  ): Promise<void> {
    this.memoryCache.set(key, output);
    if (!this.options.prisma) return;
    try {
      await this.options.prisma.llmCache.upsert({
        where: { key },
        create: {
          key,
          promptName: call.promptName,
          promptVersion: call.promptVersion,
          model,
          output: toJsonValue(output),
        },
        update: { output: toJsonValue(output), model },
      });
    } catch (error) {
      this.options.log.debug({ err: error }, 'LLM cache write failed');
    }
  }

  private async logCall<T extends z.ZodObject>(
    call: StructuredCall<T>,
    usage: { inputTokens: number; outputTokens: number },
    cents: number,
    latencyMs: number,
    cached: boolean,
    ok: boolean,
    error: string | undefined,
    model: string = call.model,
  ): Promise<void> {
    this.options.log.info(
      {
        auditId: this.options.auditId,
        checkId: call.checkId,
        prompt: `${call.promptName}.v${call.promptVersion}`,
        model,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        costCents: cents,
        latencyMs,
        cached,
        ok,
        error,
      },
      'llm call',
    );
    if (!this.options.prisma) return;
    try {
      await this.options.prisma.llmCall.create({
        data: {
          auditId: this.options.auditId,
          checkId: call.checkId ?? null,
          promptName: call.promptName,
          promptVersion: call.promptVersion,
          model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          costCents: cents,
          latencyMs: Math.round(latencyMs),
          cached,
          ok,
          error: error ?? null,
        },
      });
    } catch (e) {
      this.options.log.debug({ err: e }, 'LlmCall insert failed');
    }
  }
}
