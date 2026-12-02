import {
  LlmCheckOutputSchema,
  result,
  toFinding,
  type CheckContext,
  type CheckDefinition,
  type EvaluatedFinding,
} from '@storelens/checks';
import type { PageCapture } from '@storelens/shared';
import type { Logger } from 'pino';
import type { CaptureArtifacts } from '../browser/capture';
import type { LlmClient } from './client';
import { prepareImages } from './images';
import { loadPrompt, SYSTEM_PROMPT_VERSION } from './prompts';

export interface RunLlmChecksInput {
  client: LlmClient;
  model: string;
  ctx: CheckContext;
  deferred: CheckDefinition[];
  captures: PageCapture[];
  artifacts: Map<string, CaptureArtifacts>;
  log: Logger;
}

/**
 * Step 7 — LLM checks (PRD §2.3/§7). Each deferred check builds its own input (pure), the
 * client enforces schema + retry + cost cap, and the check interprets the validated output.
 * Anything that fails becomes not_detectable with a merchant-readable reason — never a guess.
 */
export async function runLlmChecks(input: RunLlmChecksInput): Promise<EvaluatedFinding[]> {
  const system = loadPrompt('system', SYSTEM_PROMPT_VERSION);
  const findings: EvaluatedFinding[] = [];

  for (const check of input.deferred) {
    const spec = check.llm;
    if (!spec) {
      findings.push(
        toFinding(
          check.meta,
          result.notDetectable('This check has no AI specification.'),
          input.ctx.vars,
          { viaLlm: true },
        ),
      );
      continue;
    }
    const llmInput = spec.buildInput(input.ctx);
    if (!llmInput) {
      findings.push(
        toFinding(
          check.meta,
          result.notDetectable('The page this check needs was not captured.'),
          input.ctx.vars,
          { viaLlm: true },
        ),
      );
      continue;
    }

    const images = await prepareImages(llmInput.images, input.captures, input.artifacts);
    if (llmInput.images.length > 0 && images.length === 0) {
      findings.push(
        toFinding(
          check.meta,
          result.notDetectable('No screenshot was available for the AI review of this check.'),
          input.ctx.vars,
          { viaLlm: true },
        ),
      );
      continue;
    }

    const prompt = loadPrompt(spec.promptName, spec.promptVersion);
    const user = [
      prompt,
      llmInput.instructions ? `Additional instructions:\n${llmInput.instructions}` : '',
      `Page data:\n${llmInput.text}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const res = await input.client.callStructured({
      promptName: spec.promptName,
      promptVersion: spec.promptVersion,
      system,
      user,
      images,
      schema: LlmCheckOutputSchema,
      model: input.model,
      maxTokens: 800,
      effort: 'low',
      checkId: check.id,
    });

    if (!res.ok) {
      const reason =
        res.reason === 'cost_cap'
          ? 'The AI review budget for this audit was used up before this check ran.'
          : res.reason === 'unavailable'
            ? 'The AI review was not available for this audit.'
            : res.reason === 'time_budget'
              ? 'The AI review ran out of time for this audit, so this check was not scored.'
              : 'The AI review did not return a usable answer, so this check was not scored.';
      findings.push(
        toFinding(check.meta, result.notDetectable(reason), input.ctx.vars, {
          viaLlm: true,
          error: res.detail,
        }),
      );
      continue;
    }

    try {
      findings.push(
        toFinding(check.meta, spec.interpret(res.output, input.ctx), input.ctx.vars, {
          viaLlm: true,
        }),
      );
    } catch (error) {
      input.log.warn({ checkId: check.id, err: error }, 'interpret() threw');
      findings.push(
        toFinding(
          check.meta,
          result.notDetectable('The AI review could not be interpreted for this check.'),
          input.ctx.vars,
          { viaLlm: true, error: String(error) },
        ),
      );
    }
  }
  return findings;
}
