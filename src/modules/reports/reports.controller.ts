
import type { Request, Response, NextFunction } from "express";

import { reportDateQuerySchema } from "./reports.validator.js";
import {
    getSalesSummary,
    getProfitAndLoss,
    getStockValuation,
    getDebtorsAgeing,
    getExpenseReport,
    getSalesByStaff,
    getSalesByCategory,
} from "./reports.service.js";

// ==========================================
// SALES SUMMARY
// ==========================================

export async function getSalesSummaryController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = reportDateQuerySchema.safeParse(
            req.query,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid report query parameters",
                errors: validation.error.flatten(),
            });
        }

        const result = await getSalesSummary(
            req.businessContext!.businessId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Sales summary retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// PROFIT AND LOSS
// ==========================================

export async function getProfitAndLossController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = reportDateQuerySchema.safeParse(
            req.query,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid report query parameters",
                errors: validation.error.flatten(),
            });
        }

        const result = await getProfitAndLoss(
            req.businessContext!.businessId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Profit and loss report retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}



// STOCK VALUATION

export async function getStockValuationController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const result = await getStockValuation(
            req.businessContext!.businessId,
        );

        return res.status(200).json({
            success: true,
            message: "Stock valuation report retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}



// ==========================================
// DEBTORS AGEING
// ==========================================

export async function getDebtorsAgeingController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const result = await getDebtorsAgeing(
            req.businessContext!.businessId,
        );

        return res.status(200).json({
            success: true,
            message: "Debtors ageing report retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}


export async function getExpenseReportController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const parsed = reportDateQuerySchema.safeParse(req.query);

        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid report date filters",
                errors: parsed.error.flatten(),
            });
        }

        const result = await getExpenseReport(
            req.businessContext!.businessId,
            parsed.data,
        );

        return res.status(200).json({
            success: true,
            message: "Expense report retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}



export async function getSalesByStaffController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const parsed = reportDateQuerySchema.safeParse(req.query);

        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid report date filters",
                errors: parsed.error.flatten(),
            });
        }

        const result = await getSalesByStaff(
            req.businessContext!.businessId,
            parsed.data,
        );

        return res.status(200).json({
            success: true,
            message: "Sales by staff report retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// SALES BY CATEGORY
// ==========================================

export async function getSalesByCategoryController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const parsed = reportDateQuerySchema.safeParse(req.query);

        if (!parsed.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid report date filters",
                errors: parsed.error.flatten(),
            });
        }

        const result = await getSalesByCategory(
            req.businessContext!.businessId,
            parsed.data,
        );

        return res.status(200).json({
            success: true,
            message: "Sales by category report retrieved successfully",
            data: result,
        });
    } catch (error) {
        return next(error);
    }
}




