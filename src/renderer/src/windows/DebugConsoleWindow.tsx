import { useEffect, useState } from 'react';
import { Banner } from '@astryxdesign/core/Banner';
import type { DebugLogEntry } from '@shared/schemas';
import { DebugConsole } from '../features/flow/DebugConsole';
import layout from './WindowLayout.module.css';

export function DebugConsoleWindow() {
  const [logs, setLogs] = useState<DebugLogEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const offUpdated = window.fugue.debugConsole.onUpdated((nextLogs) => {
      if (active) setLogs(nextLogs);
    });
    window.fugue.debugConsole
      .getState()
      .then((initialLogs) => {
        if (active) setLogs(initialLogs);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      active = false;
      offUpdated();
    };
  }, []);

  const handleClear = (): void => {
    void window.fugue.debugConsole.clear().catch((error: unknown) => {
      setLoadError(error instanceof Error ? error.message : String(error));
    });
  };

  return (
    <div className={layout.window}>
      {loadError ? <Banner status="error" title="加载控制台失败" description={loadError} /> : null}
      <DebugConsole logs={logs} onClear={handleClear} standalone />
    </div>
  );
}
