
import type { Request, Response, NextFunction } from "express";

import {
    createSaleSchema,
    getSalesQuerySchema,
    saleIdSchema,
} from "./sales.validator.js";

import {
    createSale,
    getSales,
    getSaleById,
    SaleProductNotFoundError,
    InsufficientSaleStockError,
    SaleNotFoundError,
    SaleCustomerNotFoundError,
    SaleCustomerInactiveError,
    SaleCreditLimitExceededError,
    SaleDueDateRequiredError,
    WalkInCreditNotAllowedError,
    SalePaymentAmountExceededError,
} from "./sales.service.js";

// ==========================================
// CREATE SALE
// ==========================================

export async function createSaleController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        if (!req.authUser) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        const validation = createSaleSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validation.error.flatten(),
            });
        }

        const sale = await createSale(
            req.businessContext!.businessId,
            req.authUser.id,
            validation.data,
        );

        return res.status(201).json({
            success: true,
            message: "Sale created successfully",
            data: sale,
        });
    } catch (error) {
        if (
            error instanceof SaleProductNotFoundError ||
            error instanceof SaleCustomerNotFoundError
        ) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (
            error instanceof InsufficientSaleStockError ||
            error instanceof SaleCustomerInactiveError ||
            error instanceof SaleCreditLimitExceededError
        ) {
            return res.status(409).json({
                success: false,
                message: error.message,
                ...(error instanceof SaleCreditLimitExceededError
                    ? {
                        availableCredit:
                            Number(error.availableCreditKobo) / 100,
                        requestedCredit:
                            Number(error.requestedCreditKobo) / 100,
                    }
                    : {}),
            });
        }

        if (
            error instanceof SaleDueDateRequiredError ||
            error instanceof WalkInCreditNotAllowedError ||
            error instanceof SalePaymentAmountExceededError
        ) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
}

// ==========================================
// GET SALES
// ==========================================

export async function getSalesController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = getSalesQuerySchema.safeParse(req.query);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid query parameters",
                errors: validation.error.flatten(),
            });
        }

        const result = await getSales(
            req.businessContext!.businessId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Sales retrieved successfully",
            data: result.sales,
            pagination: result.pagination,
        });
    } catch (error) {
        return next(error);
    }
}

// ==========================================
// GET SALE BY ID
// ==========================================

export async function getSaleByIdController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = saleIdSchema.safeParse(req.params.saleId);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid sale ID",
                errors: validation.error.flatten(),
            });
        }

        const sale = await getSaleById(
            req.businessContext!.businessId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Sale retrieved successfully",
            data: sale,
        });
    } catch (error) {
        if (error instanceof SaleNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
}
