
import type { Request, Response, NextFunction } from "express";
import {
    adjustProductStockSchema,
    createProductSchema,
    getProductsQuerySchema,
    productIdSchema,
    updateProductSchema
} from "./product.validator.js";
import {
    adjustProductStock,
    archiveProduct,
    unarchiveProduct,
    createProduct,
    getProductById,
    getProducts,
    updateProduct,
    InsufficientProductStockError,
    ProductNotFoundError,
    ProductStockLimitError,
    ProductPlanLimitError,
    getProductStockHistory,
    getLatestStockAddition
} from "./product.service.js";

export async function createProductController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = createProductSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validation.error.flatten(),
            });
        }

        const businessId = req.businessContext!.businessId;

        const product = await createProduct(
            businessId,
            validation.data,
            req.authUser!.id,
        );

        return res.status(201).json({
            success: true,
            message: "Product created successfully",
            data: product,
        });
    } catch (error) {
        if (error instanceof ProductPlanLimitError) {
            return res.status(403).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
}


export async function getProductsController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const validation = getProductsQuerySchema.safeParse(req.query);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid query parameters",
                errors: validation.error.flatten(),
            });
        }

        const businessId = req.businessContext!.businessId;

        const result = await getProducts(
            businessId,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Products retrieved successfully",
            data: result.products,
            pagination: result.pagination,
        });
    } catch (error) {
        next(error);
    }
}

export async function adjustProductStockController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    const productId = productIdSchema.safeParse(req.params.productId);
    if (!productId.success) {
        return res.status(400).json({
            success: false,
            message: "Invalid product ID",
            errors: productId.error.flatten(),
        });
    }

    const validation = adjustProductStockSchema.safeParse(req.body);
    if (!validation.success) {
        return res.status(400).json({
            success: false,
            message: "Invalid stock adjustment",
            errors: validation.error.flatten(),
        });
    }

    try {
        if (!req.authUser) {
            return res.status(401).json({
                success: false,
                message: "Authentication required",
            });
        }

        const product = await adjustProductStock(
            req.businessContext!.businessId,
            productId.data,
            validation.data,
            req.authUser.id,
        );
        return res.status(200).json({
            success: true,
            message: "Product stock adjusted successfully",
            data: product,
        });
    } catch (error) {
        if (error instanceof ProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }
        if (error instanceof InsufficientProductStockError) {
            return res.status(409).json({
                success: false,
                message: error.message,
            });
        }
        if (error instanceof ProductStockLimitError) {
            return res.status(400).json({
                success: false,
                message: error.message,
            });
        }
        return next(error);
    }
}

export async function getProductByIdController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const productId = productIdSchema.safeParse(req.params.productId);

        if (!productId.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productId.error.flatten(),
            });
        }

        const product = await getProductById(
            req.businessContext!.businessId,
            productId.data,
        );

        return res.status(200).json({
            success: true,
            message: "Product retrieved successfully",
            data: product,
        });
    } catch (error) {
        if (error instanceof ProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
}

export async function updateProductController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const productId = productIdSchema.safeParse(req.params.productId);

        if (!productId.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productId.error.flatten(),
            });
        }

        const validation = updateProductSchema.safeParse(req.body);

        if (!validation.success) {
            return res.status(400).json({
                success: false,
                message: "Validation failed",
                errors: validation.error.flatten(),
            });
        }

        const product = await updateProduct(
            req.businessContext!.businessId,
            productId.data,
            validation.data,
        );

        return res.status(200).json({
            success: true,
            message: "Product updated successfully",
            data: product,
        });
    } catch (error) {
        if (error instanceof ProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
}

export async function archiveProductController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const productId = productIdSchema.safeParse(req.params.productId);

        if (!productId.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productId.error.flatten(),
            });
        }

        const result = await archiveProduct(
            req.businessContext!.businessId,
            productId.data,
        );

        return res.status(200).json({
            success: true,
            message: "Product archived successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof ProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
}

export async function unarchiveProductController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const productId = productIdSchema.safeParse(req.params.productId);

        if (!productId.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productId.error.flatten(),
            });
        }

        const result = await unarchiveProduct(
            req.businessContext!.businessId,
            productId.data,
        );

        return res.status(200).json({
            success: true,
            message: "Product unarchived successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof ProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: error.message,
            });
        }

        next(error);
    }
}

export async function getProductStockHistoryController(
    req: Request,
    res: Response,
) {
    try {
        const productId = productIdSchema.safeParse(req.params.productId);

        if (!productId.success) {
            return res.status(400).json({
                success: false,
                message: "Invalid product ID",
                errors: productId.error.flatten().fieldErrors,
            });
        }

        const result = await getProductStockHistory(
            req.businessContext!.businessId,
            productId.data,
        );

        return res.status(200).json({
            success: true,
            message: "Product stock history retrieved successfully",
            data: result,
        });
    } catch (error) {
        if (error instanceof ProductNotFoundError) {
            return res.status(404).json({
                success: false,
                message: "Product not found",
            });
        }

        console.error("Get product stock history error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to retrieve product stock history",
        });
    }
}

export async function getLatestStockAdditionController(
    req: Request,
    res: Response,
    next: NextFunction,
) {
    try {
        const result = await getLatestStockAddition(
            req.businessContext!.businessId,
        );

        return res.status(200).json({
            success: true,
            message: "Latest stock addition retrieved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
}


