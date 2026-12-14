
import type { RequestHandler } from "express";

import {
    getPriceGuard,
    updatePriceGuardSettings,
    recordSupplierCost,
    getProductCostHistory,
    updateProductSellingPrice,
    applyAllPriceSuggestions,
    PriceGuardProductNotFoundError,
    InvalidPriceGuardOperationError,
    PriceGuardSettingsNotFoundError,
} from "./priceGuard.service.js";

import {
    updatePriceGuardSettingsSchema,
    recordSupplierCostSchema,
    updateProductSellingPriceSchema,
    priceGuardProductIdSchema,
} from "./priceGuard.validator.js";

// ==========================================
// GET PRICE GUARD DASHBOARD
// ==========================================

export const getPriceGuardController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;

        const result = await getPriceGuard(businessId);

        return res.status(200).json({
            success: true,
            message: "Price Guard data retrieved successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof PriceGuardSettingsNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

// ==========================================
// UPDATE PRICE GUARD SETTINGS
// ==========================================

export const updatePriceGuardSettingsController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const validation = updatePriceGuardSettingsSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid Price Guard settings",
                errors: validation.error.flatten(),
            });
        }

        const businessId = req.businessContext!.businessId;
        const actorUserId = req.authUser!.id;

        const result = await updatePriceGuardSettings(
            businessId,
            actorUserId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Price Guard settings updated successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof PriceGuardSettingsNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

// ==========================================
// RECORD SUPPLIER COST CHANGE
// ==========================================

export const recordSupplierCostController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const productIdValidation = priceGuardProductIdSchema.safeParse({
            productId: req.params.productId,
        });

        if (!productIdValidation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productIdValidation.error.flatten(),
            });
        }

        const validation = recordSupplierCostSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid supplier cost information",
                errors: validation.error.flatten(),
            });
        }

        const businessId = req.businessContext!.businessId;
        const actorUserId = req.authUser!.id;

        const result = await recordSupplierCost(
            businessId,
            productIdValidation.data.productId,
            actorUserId,
            validation.data,
        );

        return res.status(201).json({
            success: true,
            message: "Supplier cost recorded successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof PriceGuardProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof InvalidPriceGuardOperationError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

// ==========================================
// GET PRODUCT SUPPLIER COST HISTORY
// ==========================================

export const getProductCostHistoryController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const productIdValidation = priceGuardProductIdSchema.safeParse({
            productId: req.params.productId,
        });

        if (!productIdValidation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productIdValidation.error.flatten(),
            });
        }

        const businessId = req.businessContext!.businessId;

        const result = await getProductCostHistory(
            businessId,
            productIdValidation.data.productId,
        );

        return res.status(200).json({
            success: true,
            message: "Product supplier cost history retrieved successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof PriceGuardProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

// ==========================================
// UPDATE PRODUCT SELLING PRICE
// ==========================================

export const updateProductSellingPriceController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const productIdValidation = priceGuardProductIdSchema.safeParse({
            productId: req.params.productId,
        });

        if (!productIdValidation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productIdValidation.error.flatten(),
            });
        }

        const validation = updateProductSellingPriceSchema.safeParse(
            req.body,
        );

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid selling price information",
                errors: validation.error.flatten(),
            });
        }

        const businessId = req.businessContext!.businessId;
        const actorUserId = req.authUser!.id;

        const result = await updateProductSellingPrice(
            businessId,
            productIdValidation.data.productId,
            actorUserId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Product selling price updated successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof PriceGuardProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof InvalidPriceGuardOperationError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof PriceGuardSettingsNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};

// ==========================================
// APPLY ALL PRICE SUGGESTIONS
// ==========================================

export const applyAllPriceSuggestionsController: RequestHandler = async (
    req,
    res,
    next,
) => {
    try {
        const businessId = req.businessContext!.businessId;
        const actorUserId = req.authUser!.id;

        const result = await applyAllPriceSuggestions(
            businessId,
            actorUserId,
        );

        return res.status(200).json({
            success: true,
            message: "Price suggestions applied successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof PriceGuardSettingsNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        if (error instanceof InvalidPriceGuardOperationError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }

        return next(error);
    }
};
