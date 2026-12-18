import { beforeEach, describe, expect, it } from 'vitest';
import type { DebugLogEntry } from '@shared/schemas';
import {
  appendDebugLogs,
  clearDebugLogs,
  getDebugLogs,
  MAX_DEBUG_LOGS,
} from '../src/main/services/debugConsoleStore';

function logEntry(index: number): DebugLogEntry {
  return {
    id: `log-${index}`,
    runId: 'run-1',
    nodeId: 'debug-1',
    nodeLabel: '调试输出',
    dataType: 'prompt',
    content: `内容 ${index}`,
    timestamp: '2026-12-18T10:00:00.000Z',
  };
}

describe('debugConsoleStore', () => {
  beforeEach(() => {
    clearDebugLogs();
  });

  it('keeps only the most recent logs in the session store', () => {
    appendDebugLogs([logEntry(0)]);
    const next = appendDebugLogs(Array.from({ length: 205 }, (_, index) => logEntry(index + 1)));
    expect(next).toHaveLength(MAX_DEBUG_LOGS);
    expect(next[0]?.id).toBe('log-6');
    expect(next.at(-1)?.id).toBe('log-205');
    expect(getDebugLogs().map((entry) => entry.id)).toEqual(next.map((entry) => entry.id));
  });

  it('clears all logs so a popped-out console and dock share the empty state', () => {
    appendDebugLogs([logEntry(1), logEntry(2)]);
    expect(clearDebugLogs()).toEqual([]);
    expect(getDebugLogs()).toEqual([]);
    appendDebugLogs([logEntry(3)]);
    expect(getDebugLogs().map((entry) => entry.id)).toEqual(['log-3']);
  });
});
