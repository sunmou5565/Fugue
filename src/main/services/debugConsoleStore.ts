import type { DebugLogEntry } from '@shared/schemas';

export const MAX_DEBUG_LOGS = 200;

let logs: DebugLogEntry[] = [];

export function getDebugLogs(): DebugLogEntry[] {
  return logs;
}

export function appendDebugLogs(entries: readonly DebugLogEntry[]): DebugLogEntry[] {
  if (entries.length === 0) return logs;
  logs = [...logs, ...entries].slice(-MAX_DEBUG_LOGS);
  return logs;
}

export function clearDebugLogs(): DebugLogEntry[] {
  logs = [];
  return logs;
}
