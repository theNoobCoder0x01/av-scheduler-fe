import { ScheduledAction } from "../../models/scheduled-action.model";
import { execute, query } from "../lib/db";
import { actionScheduler } from "../lib/scheduler";

export class SchedulerService {
  public static async getAllScheduledActions() {
    let dbResponse = await query(`
      SELECT
        sa.id,
        sa.event_id,
        sa.event_name,
        sa.action_type,
        sa.time,
        sa.date,
        sa.is_daily,
        sa.timezone,
        sa.is_active,
        sa.retry_count,
        sa.max_retries,
        sa.last_run,
        sa.next_run,
        sa.created_at,
        sa.updated_at
      FROM scheduled_actions sa 
      ORDER BY sa.next_run ASC;
    `);

    // Map the response to frontend compatible format
    dbResponse = this.mapDbResponseToScheduledAction(dbResponse);

    console.info("getAllScheduledActions response", dbResponse);
    return dbResponse;
  }

  public static async getScheduledActionById(actionId: number) {
    if (!actionId?.toString()?.length) {
      throw new Error("Action ID is required");
    }

    let [dbResponse] = await query(
      `SELECT * FROM scheduled_actions WHERE id = ?`,
      [actionId],
    );

    if (!dbResponse) {
      throw Error("Scheduled action not found");
    }

    // Map the response to frontend compatible format
    dbResponse = this.mapDbResponseToScheduledAction([dbResponse])[0];
    return dbResponse;
  }

  public static async createScheduledAction(data: ScheduledAction) {
    if (!data) {
      throw new Error("Action data is required");
    }

    // Parse time into hours, minutes, and seconds (with seconds support)
    const timeParts = data.time.split(":");
    const hours = parseInt(timeParts[0]);
    const minutes = parseInt(timeParts[1]);
    const seconds = timeParts.length > 2 ? parseInt(timeParts[2]) : 0;

    const now = new Date();

    // Set the time for today with seconds precision
    const todayWithTime = new Date(now);
    todayWithTime.setHours(hours, minutes, seconds, 0);

    // Calculate next run time
    let nextRun = Math.floor(todayWithTime.getTime() / 1000);
    if (todayWithTime < now) {
      // If time has passed today, set for tomorrow
      nextRun += 24 * 60 * 60;
    }

    const dbResponse = await execute(
      `
        INSERT INTO scheduled_actions (event_id, event_name, action_type, time, date, is_daily, timezone, is_active, retry_count, max_retries, last_run, next_run, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        data.eventId,
        data.eventName,
        data.actionType,
        data.time,
        data.date,
        data.isDaily ? 1 : 0,
        data.timezone,
        data.isActive !== false ? 1 : 0,
        data.retryCount || 0,
        data.maxRetries ?? 3,
        data.lastRun,
        nextRun,
        Math.floor(new Date().getTime() / 1000),
        Math.floor(new Date().getTime() / 1000),
      ],
    );

    console.info("createScheduledAction response", dbResponse);

    await this.updateScheduler();

    const [createdRow] = await query(
      `SELECT * FROM scheduled_actions WHERE id = ?`,
      [dbResponse.lastID],
    );

    return createdRow;
  }

  public static async updateScheduledAction(
    actionId: number,
    data: ScheduledAction,
  ) {
    if (!actionId?.toString()?.length) {
      throw new Error("Action ID is required");
    }
    if (!data) {
      throw new Error("Action data is required");
    }

    const dbResponse = await execute(
      `
            UPDATE scheduled_actions
            SET event_id = ?,
                event_name = ?,
                action_type = ?,
                time = ?,
                date = ?,
                is_daily = ?,
                timezone = ?,
                is_active = ?,
                retry_count = ?,
                max_retries = ?,
                last_run = ?,
                next_run = ?,
                updated_at = ?
            WHERE id = ?
          `,
      [
        data.eventId,
        data.eventName,
        data.actionType,
        data.time,
        data.date,
        data.isDaily ? 1 : 0,
        data.timezone,
        data.isActive !== false ? 1 : 0,
        data.retryCount || 0,
        data.maxRetries ?? 3,
        data.lastRun,
        data.nextRun,
        Math.floor(new Date().getTime() / 1000),
        actionId,
      ],
    );

    console.info("updateScheduledAction response", dbResponse);

    const [updatedRow] = await query(
      `SELECT * FROM scheduled_actions WHERE id = ?`,
      [actionId],
    );

    await this.updateScheduler();

    return updatedRow;
  }

  public static async patchScheduledAction(
    actionId: number,
    data: Partial<ScheduledAction>,
  ) {
    if (!actionId?.toString()?.length) {
      throw new Error("Action ID is required");
    }
    if (!data) {
      throw new Error("Action data is required");
    }

    let updateFields = [];
    let updateValues = [];

    if (data.eventId !== undefined) {
      updateFields.push("event_id = ?");
      updateValues.push(data.eventId);
    }
    if (data.eventName !== undefined) {
      updateFields.push("event_name = ?");
      updateValues.push(data.eventName);
    }
    if (data.actionType !== undefined) {
      updateFields.push("action_type = ?");
      updateValues.push(data.actionType);
    }
    if (data.time !== undefined) {
      updateFields.push("time = ?");
      updateValues.push(data.time);
    }
    if (data.date !== undefined) {
      updateFields.push("date = ?");
      updateValues.push(data.date);
    }
    if (data.isDaily !== undefined) {
      updateFields.push("is_daily = ?");
      updateValues.push(data.isDaily ? 1 : 0);
    }
    if (data.timezone !== undefined) {
      updateFields.push("timezone = ?");
      updateValues.push(data.timezone);
    }
    if (data.isActive !== undefined) {
      updateFields.push("is_active = ?");
      updateValues.push(data.isActive ? 1 : 0);
    }
    if (data.retryCount !== undefined) {
      updateFields.push("retry_count = ?");
      updateValues.push(data.retryCount);
    }
    if (data.maxRetries !== undefined) {
      updateFields.push("max_retries = ?");
      updateValues.push(data.maxRetries);
    }
    if (data.lastRun !== undefined) {
      updateFields.push("last_run = ?");
      updateValues.push(data.lastRun);
    }
    if (data.nextRun !== undefined) {
      updateFields.push("next_run = ?");
      updateValues.push(data.nextRun);
    }

    if (updateFields.length) {
      updateFields.push("updated_at = ?");
      updateValues.push(Math.floor(new Date().getTime() / 1000));
    } else {
      throw new Error("No fields to update");
    }

    updateValues.push(actionId);

    const dbResponse = await execute(
      `UPDATE scheduled_actions SET ${updateFields.join(", ")} WHERE id = ?`,
      updateValues,
    );

    const [updatedRow] = await query(
      `SELECT * FROM scheduled_actions WHERE id = ?`,
      [actionId],
    );

    const scheduleFields: Array<keyof ScheduledAction> = ["eventId", "eventName", "actionType", "time", "date", "isDaily", "timezone", "isActive"];
    if (scheduleFields.some(field => data[field] !== undefined)) await this.updateScheduler();
    return updatedRow;
  }

  public static async deleteScheduledAction(actionId: number) {
    if (!actionId?.toString()?.length) {
      throw new Error("Action ID is required");
    }

    const dbResponse = await execute(
      `DELETE FROM scheduled_actions WHERE id = ?`,
      [actionId],
    );

    console.info("deleteScheduledAction response", dbResponse);

    await this.updateScheduler();
    return dbResponse;
  }

  private static async updateScheduler() {
    try {
      await actionScheduler.initializeSchedules();
    } catch (error) {
      console.error("❌ Failed to update scheduler:", error);
      throw error;
    }
  }

  private static mapDbResponseToScheduledAction(dbResponse: any) {
    return dbResponse.map((action: any) => ({
      id: String(action.id),
      eventId: action.event_id,
      eventName: action.event_name,
      actionType: action.action_type,
      time: action.time,
      date: action.date,
      isDaily: action.is_daily === 1,
      timezone: action.timezone,
      isActive: action.is_active === 1,
      retryCount: action.retry_count,
      maxRetries: action.max_retries,
      lastRun: action.last_run,
      nextRun: action.next_run,
      createdAt: action.created_at,
      updatedAt: action.updated_at,
    }));
  }
}
