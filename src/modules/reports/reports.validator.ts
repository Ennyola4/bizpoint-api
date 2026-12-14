
import { z } from "zod";

// ==========================================
// REPORT DATE FILTERS
// ==========================================

export const reportDateQuerySchema = z.object({
    startDate: z
        .string()
        .datetime({ message: "Invalid start date" })
        .optional(),

    endDate: z
        .string()
        .datetime({ message: "Invalid end date" })
        .optional(),
}).refine(
    (data) => {
        if (data.startDate && data.endDate) {
            return new Date(data.startDate) <= new Date(data.endDate);
        }

        return true;
    },
    {
        message: "Start date cannot be later than end date",
        path: ["startDate"],
    },
).refine(
    (data) => {
        if (data.startDate && data.endDate) {
            const difference =
                new Date(data.endDate).getTime() -
                new Date(data.startDate).getTime();

            return difference <= 366 * 24 * 60 * 60 * 1000;
        }

        return true;
    },
    {
        message: "Report date range cannot exceed 366 days",
        path: ["endDate"],
    },
);

// ==========================================
// TYPES
// ==========================================

export type ReportDateQueryInput = z.infer<
    typeof reportDateQuerySchema
>;
