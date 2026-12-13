/** 售后工单服务 */
import { and, desc, eq, sql } from 'drizzle-orm';
import { orders, ticketMessages, tickets } from '@digital-mall/database';
import { genBizNo, genId, ERROR_CODES, type TicketDTO, type TicketMessageDTO } from '@digital-mall/shared';
import { ApiError } from '../lib/http';
import { db } from '../lib/db';
import { notifyUser } from '../lib/notify';

export async function createTicket(userId: string, input: { orderId?: string | null; type: string; title: string; content: string }): Promise<TicketDTO> {
  if (input.orderId) {
    const [order] = await db().select().from(orders).where(and(eq(orders.id, input.orderId), eq(orders.userId, userId)));
    if (!order) throw new ApiError(ERROR_CODES.ORDER_NOT_FOUND);
  }
  const ticket: TicketDTO = {
    id: genId('tkt'),
    ticketNo: genBizNo('TKT'),
    userId,
    orderId: input.orderId ?? null,
    type: input.type,
    title: input.title,
    content: input.content,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  await db().transaction(async (tx) => {
    await tx.insert(tickets).values({
      id: ticket.id,
      ticketNo: ticket.ticketNo,
      userId,
      orderId: ticket.orderId,
      type: ticket.type,
      title: ticket.title,
      content: ticket.content,
      status: 'open',
    });
    await tx.insert(ticketMessages).values({
      id: genId('tm'),
      ticketId: ticket.id,
      senderType: 'user',
      senderId: userId,
      senderName: '用户',
      content: input.content,
    });
  });
  return ticket;
}

export async function replyTicket(ticketId: string, sender: { type: 'user' | 'admin'; id: string; name: string }, content: string): Promise<TicketMessageDTO> {
  const [ticket] = await db().select().from(tickets).where(eq(tickets.id, ticketId));
  if (!ticket) throw new ApiError(ERROR_CODES.TICKET_INVALID);
  if (ticket.status === 'closed') throw new ApiError(ERROR_CODES.TICKET_INVALID, '工单已关闭');
  await db().insert(ticketMessages).values({
    id: genId('tm'),
    ticketId,
    senderType: sender.type,
    senderId: sender.id,
    senderName: sender.name,
    content,
  });
  await db().update(tickets).set({ status: sender.type === 'admin' ? 'pending_user' : 'open', updatedAt: new Date(), adminId: sender.type === 'admin' ? sender.id : ticket.adminId }).where(eq(tickets.id, ticketId));
  const message: TicketMessageDTO = { id: genId('tm'), ticketId, senderType: sender.type, senderName: sender.name, content, createdAt: new Date().toISOString() };
  if (sender.type === 'admin') {
    await notifyUser(ticket.userId, 'ticket', '工单新回复', `您的工单 ${ticket.ticketNo} 有新的客服回复。`, ticket.orderId);
  }
  return message;
}

export async function closeTicket(ticketId: string): Promise<void> {
  const [ticket] = await db().select().from(tickets).where(eq(tickets.id, ticketId));
  if (!ticket) throw new ApiError(ERROR_CODES.TICKET_INVALID);
  await db().update(tickets).set({ status: 'closed', updatedAt: new Date() }).where(eq(tickets.id, ticketId));
}

export async function listUserTickets(userId: string, opts: { page: number; pageSize: number; status?: string }) {
  const conditions = [eq(tickets.userId, userId)];
  if (opts.status) conditions.push(eq(tickets.status, opts.status as never));
  const where = and(...conditions);
  const rows = await db().select().from(tickets).where(where).orderBy(desc(tickets.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(tickets).where(where);
  return { items: rows.map(toTicketDTO), total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}

function toTicketDTO(row: typeof tickets.$inferSelect): TicketDTO {
  return { ...row, type: String(row.type), createdAt: row.createdAt.toISOString() };
}

export async function getTicketDetail(ticketId: string, userId?: string): Promise<TicketDTO> {
  const conditions = [eq(tickets.id, ticketId)];
  if (userId) conditions.push(eq(tickets.userId, userId));
  const [ticket] = await db().select().from(tickets).where(and(...conditions));
  if (!ticket) throw new ApiError(ERROR_CODES.TICKET_INVALID);
  const messages = await db().select().from(ticketMessages).where(eq(ticketMessages.ticketId, ticketId)).orderBy(ticketMessages.createdAt);
  return {
    ...ticket,
    createdAt: ticket.createdAt.toISOString(),
    messages: messages.map((m) => ({ id: m.id, ticketId: m.ticketId, senderType: m.senderType as 'user' | 'admin', senderName: m.senderName, content: m.content, createdAt: m.createdAt.toISOString() })),
  };
}

export async function adminListTickets(opts: { page: number; pageSize: number; status?: string; q?: string }) {
  const conditions = [];
  if (opts.status) conditions.push(eq(tickets.status, opts.status as never));
  if (opts.q) conditions.push(sql`${tickets.title} ILIKE ${`%${opts.q}%`}`);
  const where = conditions.length ? and(...conditions) : undefined;
  const rows = await db().select().from(tickets).where(where).orderBy(desc(tickets.createdAt)).limit(opts.pageSize).offset((opts.page - 1) * opts.pageSize);
  const [cnt] = await db().select({ c: sql<number>`count(*)::int` }).from(tickets).where(where);
  return { items: rows.map(toTicketDTO), total: Number(cnt?.c ?? 0), page: opts.page, pageSize: opts.pageSize };
}
