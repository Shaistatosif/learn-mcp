import { z } from "zod";

export const greetSchema = z.object({
  name: z.string().min(1, "Name is required"),
});

export type GreetInput = z.infer<typeof greetSchema>;

export const greet = {
  name: "greet",
  description: "Returns a friendly greeting. Use this tool when the user wants to be greeted by name.",
  input_schema: {
    type: "object",
    properties: {
      name: {
        type: "string",
        description: "The name of the person to greet",
      },
    },
    required: ["name"],
    additionalProperties: false,
  },
};

export const getTimeSchema = z.object({
  timezone: z.string().optional().default("UTC"),
});

export type GetTimeInput = z.infer<typeof getTimeSchema>;

export const getTime = {
  name: "get_time",
  description: "Returns the current time, optionally in a given IANA timezone (e.g. Asia/Karachi, America/New_York). Use this tool to find out the current time.",
  input_schema: {
    type: "object",
    properties: {
      timezone: {
        type: "string",
        description: "Optional IANA timezone string (e.g. UTC, Asia/Karachi, America/New_York). Defaults to UTC.",
      },
    },
    required: [],
    additionalProperties: false,
  },
};
