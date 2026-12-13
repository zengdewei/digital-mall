/** 售后：工单 / 消息通知 */
import { pgTable, text, boolean, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { ticketStatusEnum } from './enums';

export const tickets = pgTable(
  'tickets',
  {
    id: text('id').primaryKey(),
    ticketNo: text('ticket_no').notNull(),
    userId: text('user_id').notNull(),
    orderId: text('order_id'),
    type: text('type').notNull().default('other'),
    title: text('title').notNull(),
    content: text('content').notNull(),
    status: ticketStatusEnum('status').notNull().default('open'),
    adminId: text('admin_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('tickets_no_uq').on(t.ticketNo),
    index('tickets_user_idx').on(t.userId),
    index('tickets_status_idx').on(t.status),
  ],
);

export const ticketMessages = pgTable(
  'ticket_messages',
  {
    id: text('id').primaryKey(),
    ticketId: text('ticket_id').notNull(),
    senderType: text('sender_type').notNull(), // user | admin
    senderId: text('sender_id'),
    senderName: text('sender_name').notNull(),
    content: text('content').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('ticket_messages_ticket_idx').on(t.ticketId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    type: text('type').notNull().default('system'),
    title: text('title').notNull(),
    content: text('content').notNull(),
    orderId: text('order_id'),
    read: boolean('read').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.read), index('notifications_created_idx').on(t.createdAt)],
);
