/** 自动化任务（Playwright 服务写入，管理后台读取展示） */
import { pgTable, text, integer, timestamp, jsonb, index } from 'drizzle-orm/pg-core';
import { automationJobStatusEnum } from './enums';

export const automationJobs = pgTable(
  'automation_jobs',
  {
    id: text('id').primaryKey(),
    supplierId: text('supplier_id'),
    supplierCode: text('supplier_code'),
    action: text('action').notNull(),
    status: automationJobStatusEnum('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(2),
    params: jsonb('params').$type<Record<string, unknown>>(),
    result: jsonb('result').$type<Record<string, unknown>>(),
    error: text('error'),
    screenshotUrl: text('screenshot_url'),
    logs: jsonb('logs').$type<string[]>().notNull().default([]),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('automation_status_idx').on(t.status),
    index('automation_supplier_idx').on(t.supplierId),
    index('automation_created_idx').on(t.createdAt),
  ],
);
