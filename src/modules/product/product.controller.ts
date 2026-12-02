
import type { Request, Response, NextFunction } from "express";
import { createProductSchema } from "./product.validator.js";
import { createProduct } from "./product.service.js";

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

    const product = await createProduct(businessId, validation.data);

    return res.status(201).json({
      success: true,
      message: "Product created successfully",
      data: product,
    });
  } catch (error) {
    next(error);
  }
}
