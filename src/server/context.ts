import type { Db } from './db';
import type { AppConfig } from './config';

export interface AppContext {
  db: Db;
  config: AppConfig;
}
