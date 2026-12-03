// Input checks for every API request body.

import { z } from "zod";
import { PRIORITIES, ROLES, STATUSES } from "./types";

const id = z.number().int().positive();

export const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, "That date does not exist")
  .refine((v) => v > "1900-01-01" && v < "9999-01-01", "That date is out of range");

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email").max(200),
  password: z.string().min(1, "Enter your password").max(200),
});

export const createTicketSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(250),
  description: z.string().max(20000).nullish(),
  priority: z.enum(PRIORITIES).default("Medium"),
  categoryId: id.nullish(),
  assigneeId: id.nullish(),
  dueDate: dateOnly.nullish(),
  parentId: id.nullish(),
});

export const updateTicketSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(250).optional(),
  description: z.string().max(20000).nullable().optional(),
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  categoryId: id.nullable().optional(),
  assigneeId: id.nullable().optional(),
  dueDate: dateOnly.nullable().optional(),
});

export const commentSchema = z.object({
  body: z.string().trim().min(1, "Write something first").max(5000),
});

export const manualTimeSchema = z.object({
  minutes: z.number().int().min(1, "Enter at least 1 minute").max(24 * 60, "That is more than a day"),
  note: z.string().max(250).nullish(),
});

export const startTimerSchema = z.object({ ticketId: id });

export const createUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().toLowerCase().max(200).pipe(z.email("Enter a valid email")),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  role: z.enum(ROLES),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(8, "Use at least 8 characters").max(200).optional(),
});

export const createCategorySchema = z.object({ name: z.string().trim().min(1, "Name is required").max(80) });

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  defaultAssigneeId: id.nullable().optional(),
});

export const toggleRuleSchema = z.object({ code: z.string().min(1).max(60), isEnabled: z.boolean() });

export const reportRangeSchema = z.object({ from: dateOnly, to: dateOnly });
