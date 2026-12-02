import { RequestError } from "@agentclientprotocol/sdk/unstable";
import { archiveSession, getSessionInfo, unarchiveSession } from "@anthropic-ai/claude-agent-sdk";
import { sessionNotFound } from "./service.js";

/** Advertised Lody capability for native Claude session archiving. */
export const LODY_SESSION_ARCHIVE_CAPABILITY = { version: 1, mode: "native" } as const;

/** Archives or restores a closed native Claude session via the SDK. */
export async function setLodySessionArchived(
  sessionId: string,
  archived: boolean,
  isLiveSession: (sessionId: string) => boolean,
): Promise<Record<string, never>> {
  if (isLiveSession(sessionId)) {
    throw RequestError.invalidRequest(
      { sessionId },
      "Close the session before archiving or restoring it",
    );
  }
  if (!(await getSessionInfo(sessionId))) throw sessionNotFound(sessionId);
  if (archived) await archiveSession(sessionId);
  else await unarchiveSession(sessionId);
  return {};
}
