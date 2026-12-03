import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { project, user } from "./schema";

export const clientIdentity = sqliteTable("client_identity", {
  number: integer("number").primaryKey({ autoIncrement: true }),
  userId: text("userId").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
});
export const messageConversation = sqliteTable("message_conversation", {
  id: text("id").primaryKey().notNull(),
  clientId: text("clientId").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
});
export const chatMessage = sqliteTable("chat_message", {
  sequence: integer("sequence").primaryKey({ autoIncrement: true }),
  id: text("id").notNull().unique(),
  conversationId: text("conversationId").notNull().references(() => messageConversation.id, { onDelete: "cascade" }),
  senderId: text("senderId").references(() => user.id, { onDelete: "set null" }),
  senderRole: text("senderRole", { enum: ["admin", "client"] }).notNull(),
  content: text("content").notNull(),
  replyId: text("replyId").references((): AnySQLiteColumn => chatMessage.id, { onDelete: "set null" }),
  projectId: text("projectId").references(() => project.id, { onDelete: "set null" }),
  createdAt: integer("createdAt").notNull().default(sql`(unixepoch())`),
  editedAt: integer("editedAt"), deletedAt: integer("deletedAt"), notifiedAt: integer("notifiedAt"),
}, (t) => [index("chat_message_conversation_idx").on(t.conversationId, t.sequence), index("chat_message_outbox_idx").on(t.notifiedAt,t.sequence)]);
// Staff membership follows the live admin role. Each participant has independent receipts and preferences.
export const chatParticipant = sqliteTable("chat_participant", {
  conversationId: text("conversationId").notNull().references(() => messageConversation.id, { onDelete: "cascade" }),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  delivered: integer("delivered").notNull().default(0), read: integer("read").notNull().default(0),
  pinned: integer("pinned").notNull().default(0), muted: integer("muted").notNull().default(0), archived: integer("archived").notNull().default(0),
}, (t) => [primaryKey({columns:[t.conversationId,t.userId]}), index("chat_participant_user_idx").on(t.userId)]);
export const chatAttachment = sqliteTable("chat_attachment", {
  messageId: text("messageId").primaryKey().notNull().references(() => chatMessage.id, { onDelete: "cascade" }),
  key: text("key").notNull().unique(), name: text("name").notNull(), mime: text("mime").notNull(), bytes: integer("bytes").notNull(),
});
export const chatReaction = sqliteTable("chat_reaction", {
  messageId: text("messageId").notNull().references(() => chatMessage.id, { onDelete: "cascade" }),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  emoji: text("emoji").notNull(),
}, (t) => [primaryKey({columns:[t.messageId,t.userId]}), uniqueIndex("chat_reaction_user_message_idx").on(t.userId,t.messageId)]);
