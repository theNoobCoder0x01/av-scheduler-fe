import { initializeDB } from "./db";
import { actionScheduler } from "./scheduler";

/** Both Electron and standalone startup must restore persisted schedules before serving requests. */
export async function initializeRuntime(): Promise<void> {
  await initializeDB();
  await actionScheduler.initializeSchedules();
}
