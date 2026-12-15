
import { z } from "zod";

// ==========================================
// CREATE EMPLOYEE INVITATION
// ==========================================

export const createEmployeeInvitationSchema = z.object({
    email: z
        .string()
        .trim()
        .email("Please provide a valid email address")
        .max(254, "Email address cannot exceed 254 characters")
        .transform((value) => value.toLowerCase()),

    roleId: z
        .string()
        .uuid("Please provide a valid role ID"),
});

// ==========================================
// ACCEPT EMPLOYEE INVITATION
// ==========================================

export const acceptEmployeeInvitationSchema = z
    .object({
        token: z
            .string()
            .min(1, "Invitation token is required"),

        fullName: z
            .string()
            .trim()
            .min(2, "Full name must contain at least 2 characters")
            .max(100, "Full name cannot exceed 100 characters")
            .optional(),

        password: z
            .string()
            .min(8, "Password must contain at least 8 characters")
            .max(72, "Password cannot exceed 72 characters")
            .optional(),

        confirmPassword: z
            .string()
            .optional(),
    })
    .refine(
        (data) => {
            const hasFullName = Boolean(data.fullName);
            const hasPassword = Boolean(data.password);
            const hasConfirmPassword = Boolean(data.confirmPassword);

            if (!hasFullName && !hasPassword && !hasConfirmPassword) {
                return true;
            }

            return hasFullName && hasPassword && hasConfirmPassword;
        },
        {
            message: "New accounts require a full name, password and password confirmation",
            path: ["fullName"],
        },
    )
    .refine(
        (data) => {
            if (!data.password && !data.confirmPassword) {
                return true;
            }

            return data.password === data.confirmPassword;
        },
        {
            message: "Passwords do not match",
            path: ["confirmPassword"],
        },
    );

// ==========================================
// UPDATE EMPLOYEE MEMBERSHIP STATUS
// ==========================================

export const updateEmployeeStatusSchema = z.object({
    status: z.enum(
        ["ACTIVE", "SUSPENDED", "REMOVED"],
        {
            message: "Status must be ACTIVE, SUSPENDED or REMOVED",
        },
    ),
});

// ==========================================
// TYPESCRIPT TYPES
// ==========================================

export type CreateEmployeeInvitationInput = z.infer<
    typeof createEmployeeInvitationSchema
>;

export type AcceptEmployeeInvitationInput = z.infer<
    typeof acceptEmployeeInvitationSchema
>;

export type UpdateEmployeeStatusInput = z.infer<
    typeof updateEmployeeStatusSchema
>;
