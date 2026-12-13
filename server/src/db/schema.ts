import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";

const createdAt = () => integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`);

export const banks = sqliteTable("banks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: createdAt(),
});
export const topics = sqliteTable("topics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bankId: integer("bank_id").notNull().references(() => banks.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
}, t => [unique().on(t.bankId, t.name)]);
export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  bankId: integer("bank_id").notNull().references(() => banks.id, { onDelete: "cascade" }),
  topicId: integer("topic_id").notNull().references(() => topics.id, { onDelete: "cascade" }),
  type: text("type", { enum: ["single", "multi", "numeric"] }).notNull(),
  level: text("level", { enum: ["essentiel", "approfondi"] }).notNull().default("essentiel"),
  text: text("text").notNull(),
  instruction: text("instruction"),
  tableMd: text("table_md"),
  explanation: text("explanation"),
  numericAnswer: real("numeric_answer"),
  numericTolerance: real("numeric_tolerance"),
  numericDecimals: integer("numeric_decimals"),
  position: integer("position").notNull().default(0),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: createdAt(),
}, t => [index("questions_bank_topic_idx").on(t.bankId, t.topicId, t.active)]);
export const choices = sqliteTable("choices", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  questionId: integer("question_id").notNull().references(() => questions.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  isCorrect: integer("is_correct", { mode: "boolean" }).notNull(),
  position: integer("position").notNull().default(0),
}, t => [index("choices_question_idx").on(t.questionId)]);
