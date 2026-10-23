import type { Db } from './db';
import type { AppConfig } from './config';
import type { Provider } from './providers/types';

export interface AppContext {
  db: Db;
  config: AppConfig;
  /** Test seam: when set, the orchestrator uses this provider instead of selecting one. */
  provider?: Provider;
}
