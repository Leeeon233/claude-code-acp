/**
 * The client-provided system prompt of the `systemPrompt` field on
 * `session/new`, `session/load`, `session/resume`, and `session/fork`.
 *
 * - `append` keeps the Claude Code preset and adds the text after it, the
 *   SDK's `{ type: "preset", preset: "claude_code", append }`.
 * - `override` replaces the Claude Code preset with the text, the SDK's custom
 *   string prompt. Tools, MCP servers, permissions, and settings (including the
 *   CLAUDE.md files that `settingSources` loads) are unchanged.
 *
 * The CLI records the system prompt of a conversation on its first request
 * and reuses it on resume, so a different `systemPrompt` on a later
 * `session/resume` takes effect at the next compaction. ACP allows this
 * deferral.
 */
import type { Options } from "@anthropic-ai/claude-agent-sdk";
import {
  RequestError,
  type SessionCapabilities,
  type SystemPrompt,
} from "@agentclientprotocol/sdk/unstable";

/** The `sessionCapabilities.systemPrompt` the agent advertises: both modes. */
export const SYSTEM_PROMPT_CAPABILITY = {
  mode: { override: {} },
} satisfies NonNullable<SessionCapabilities["systemPrompt"]>;

export type ClientSystemPrompt = { mode: "append" | "override"; text: string };

/**
 * The mode and text of a `systemPrompt`, or `undefined` when the request has
 * none. Throws `invalid_params` for a mode other than `append` and `override`
 * and for a content block other than text: ACP requires an error, and no
 * session, for a prompt the agent cannot apply. Also for an empty `content`
 * list, which a client must not send: the v2 schema rejects it before this
 * runs, and a v1 client gets the same answer.
 */
export function clientSystemPrompt(
  systemPrompt: SystemPrompt | unknown,
): ClientSystemPrompt | undefined {
  if (systemPrompt == null) return undefined;
  if (typeof systemPrompt !== "object" || Array.isArray(systemPrompt)) {
    throw RequestError.invalidParams(
      undefined,
      "systemPrompt requires append or override mode and nonempty text content",
    );
  }
  const { mode, content } = systemPrompt as { mode?: unknown; content?: unknown };
  if (mode !== "append" && mode !== "override") {
    throw RequestError.invalidParams(
      { systemPrompt: { mode } },
      `Unsupported systemPrompt mode: ${String(mode)}`,
    );
  }
  if (!Array.isArray(content)) {
    throw RequestError.invalidParams(
      undefined,
      "systemPrompt requires append or override mode and nonempty text content",
    );
  }
  if (content.length === 0) {
    throw RequestError.invalidParams(
      { systemPrompt: { content } },
      "systemPrompt content is empty. Send at least one text block, or leave systemPrompt out.",
    );
  }
  const text: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object" || !("type" in block)) {
      throw RequestError.invalidParams(undefined, "systemPrompt supports text blocks only");
    }
    const candidate = block as { type?: unknown; text?: unknown };
    if (candidate.type !== "text") {
      throw RequestError.invalidParams(
        { systemPrompt: { content: { type: candidate.type } } },
        `systemPrompt content must be text, but received a ${String(candidate.type)} block`,
      );
    }
    if (typeof candidate.text !== "string") {
      throw RequestError.invalidParams(undefined, "systemPrompt supports text blocks only");
    }
    text.push(candidate.text);
  }
  return { mode, text: text.join("\n\n") };
}

/**
 * The SDK `systemPrompt` option for a client system prompt. `customInstructions`
 * (AIR's `customInstructions` on `session/new` metadata) still follows the
 * client text in both modes.
 */
export function sdkSystemPrompt(
  prompt: ClientSystemPrompt,
  customInstructions: string | undefined,
): NonNullable<Options["systemPrompt"]> {
  const text = [prompt.text, customInstructions].filter((part) => part).join("\n\n");
  if (prompt.mode === "override") return text;
  return text
    ? { type: "preset", preset: "claude_code", append: text }
    : { type: "preset", preset: "claude_code" };
}

/** Compatibility name for standard prompt validation before session mutation. */
export const readClientSystemPrompt = clientSystemPrompt;

/**
 * The SDK `systemPrompt` of a session: the spec's `systemPrompt`
 * (`clientPrompt`), else the `_meta.systemPrompt` extension (`metaPrompt`), a
 * string that replaces the preset or an object of preset options, else the
 * Claude Code preset. `customInstructions` are appended to the preset.
 */
export function sessionSystemPrompt(
  clientPrompt: ClientSystemPrompt | undefined,
  metaPrompt: unknown,
  customInstructions?: string,
): NonNullable<Options["systemPrompt"]> {
  if (clientPrompt) return sdkSystemPrompt(clientPrompt, customInstructions);
  if (typeof metaPrompt === "string" && metaPrompt) return metaPrompt;
  if (typeof metaPrompt === "object" && metaPrompt !== null && !Array.isArray(metaPrompt)) {
    // Forward all preset options (append, excludeDynamicSections, and
    // anything the SDK adds later) while locking type/preset.
    return {
      ...(metaPrompt as object),
      type: "preset",
      preset: "claude_code",
    } as NonNullable<Options["systemPrompt"]>;
  }
  return customInstructions === undefined
    ? { type: "preset", preset: "claude_code" }
    : { type: "preset", preset: "claude_code", append: customInstructions };
}
