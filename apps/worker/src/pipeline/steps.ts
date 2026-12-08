import {
  PIPELINE_STEPS,
  type AuditStatus,
  type AuditStep,
  type PipelineStepKey,
} from '@storelens/shared';
import type { AuditRepository } from './repository';

/** Progress percentage reached when each step finishes. */
const PROGRESS_AT: Record<PipelineStepKey, number> = {
  validate_url: 5,
  detect_platform: 12,
  discover_pages: 20,
  capture: 55,
  performance: 62,
  run_checks: 70,
  llm_checks: 80,
  score: 85,
  fix_guides: 90,
  persist: 100,
};

const STATUS_AT: Partial<Record<PipelineStepKey, AuditStatus>> = {
  validate_url: 'crawling',
  run_checks: 'analyzing',
  score: 'scoring',
};

/**
 * Tracks step state and writes it to the database after every transition so the UI can
 * show live progress (ADR-004). Writes are best-effort: a failed progress write never fails
 * the audit. `run` (from the repository's claim) fences the writes to this run (ADR-016).
 */
export class StepTracker {
  readonly steps: AuditStep[] = PIPELINE_STEPS.map((s) => ({
    key: s.key,
    label: s.label,
    status: 'pending' as const,
  }));
  private progress = 0;
  private stopped = false;

  constructor(
    private readonly auditId: string,
    private readonly repo: AuditRepository,
    /** The run writing (from the repository's claim): fences every write (ADR-016). */
    private readonly run: number,
    private readonly onError: (error: unknown) => void = () => undefined,
  ) {}

  private find(key: PipelineStepKey): AuditStep {
    const step = this.steps.find((s) => s.key === key);
    if (!step) throw new Error(`unknown step ${key}`);
    return step;
  }

  async start(key: PipelineStepKey, message?: string): Promise<void> {
    this.assertRunning();
    const step = this.find(key);
    step.status = 'running';
    step.startedAt = new Date().toISOString();
    if (message) step.message = message;
    await this.flush(STATUS_AT[key]);
  }

  async done(key: PipelineStepKey, message?: string): Promise<void> {
    const step = this.find(key);
    step.status = 'done';
    step.finishedAt = new Date().toISOString();
    if (message) step.message = message;
    this.progress = Math.max(this.progress, PROGRESS_AT[key]);
    await this.flush();
  }

  async skip(key: PipelineStepKey, message: string): Promise<void> {
    const step = this.find(key);
    step.status = 'skipped';
    step.finishedAt = new Date().toISOString();
    step.message = message;
    this.progress = Math.max(this.progress, PROGRESS_AT[key]);
    await this.flush();
  }

  /** Update the running step's message (e.g. "Capturing product page on mobile"). */
  async note(key: PipelineStepKey, message: string): Promise<void> {
    const step = this.find(key);
    step.message = message;
    await this.flush();
  }

  /**
   * A copy of the steps with `key` done, to save together with the result (one transaction)
   * rather than as a separate write after it.
   */
  completedSteps(key: PipelineStepKey): AuditStep[] {
    const finishedAt = new Date().toISOString();
    return this.steps.map((s) =>
      s.key === key ? { ...s, status: 'done' as const, finishedAt } : { ...s },
    );
  }

  /** Mark whichever step is running as failed. */
  failCurrent(message: string): void {
    const running = this.steps.find((s) => s.status === 'running');
    if (running) {
      running.status = 'failed';
      running.finishedAt = new Date().toISOString();
      running.message = message;
    }
  }

  /**
   * End this run. A pipeline that lost the race against the job timer keeps running in the
   * background; once its audit is failed or back in line (ADR-016) nothing it does may count.
   * Later progress writes are dropped and the next step start throws, which ends it.
   */
  stop(): void {
    this.stopped = true;
  }

  /** Throws once the run is stopped: checked at every step start and right before saving. */
  assertRunning(): void {
    if (this.stopped) throw new Error('audit run stopped');
  }

  get percent(): number {
    return this.progress;
  }

  private async flush(status?: AuditStatus): Promise<void> {
    if (this.stopped) return;
    try {
      await this.repo.updateProgress(this.auditId, {
        status,
        progress: this.progress,
        steps: this.steps,
        run: this.run,
      });
    } catch (error) {
      this.onError(error);
    }
  }
}
