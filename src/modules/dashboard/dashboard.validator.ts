import { z } from "zod";

export const dashboardQuerySchema = z.object({
    period: z.coerce
        .number()
        .int()
        .refine(
            (value) => [1, 7, 30].includes(value),
            {
                message: "Period must be 1 (today), 7 (this week), or 30 (this month)",
            },
        )
        .default(1),
});

export type DashboardQueryInput = z.infer<
    typeof dashboardQuerySchema
>;
