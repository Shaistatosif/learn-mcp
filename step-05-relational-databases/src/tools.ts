import { z } from "zod";

export const listNotesSchema = z.object({
  limit: z.number().int().positive().optional().default(20),
});

export type ListNotesInput = z.infer<typeof listNotesSchema>;

export const getNoteSchema = z.object({
  id: z.string().min(1, "Note ID is required"),
});

export type GetNoteInput = z.infer<typeof getNoteSchema>;

export const createNoteSchema = z.object({
  title: z.string().min(1, "Title is required").max(100),
  text: z.string().min(1, "Note text is required"),
});

export type CreateNoteInput = z.infer<typeof createNoteSchema>;

export const deleteNoteSchema = z.object({
  id: z.string().min(1, "Note ID is required"),
});

export type DeleteNoteInput = z.infer<typeof deleteNoteSchema>;