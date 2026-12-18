/// <reference types="vite/client" />
import type { FugueApi } from '@shared/api';

declare global {
  interface Window {
    fugue: FugueApi;
  }
}

export {};
