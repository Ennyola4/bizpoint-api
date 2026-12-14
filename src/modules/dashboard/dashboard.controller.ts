import type { Request, Response, NextFunction } from "express";

import { dashboardQuerySchema } from "./dashboard.validator.js";
import { getDashboard } from "./dashboard.service.js";

// ==========================================
// DASHBOARD
// ==========================================

export async function getDashboardController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = dashboardQuerySchema.safeParse(
            req.query,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid dashboard query parameters",
                errors: validation.error.flatten(),
            });
        }

        const result = await getDashboard(
            req.businessContext!.businessId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Dashboard data retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}
