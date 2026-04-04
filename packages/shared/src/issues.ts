import { z } from "zod";

export const issueStatusSchema = z.enum(["open", "done"]);

export const issueSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  bodyMarkdown: z.string(),
  status: issueStatusSchema,
  createdAt: z.string().min(1),
});

export const issuesFileSchema = z.object({
  issues: z.array(issueSchema),
});

export type IssueStatus = z.infer<typeof issueStatusSchema>;
export type Issue = z.infer<typeof issueSchema>;
export type IssuesFile = z.infer<typeof issuesFileSchema>;
