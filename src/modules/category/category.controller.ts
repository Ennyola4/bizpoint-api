
import type { RequestHandler } from "express";
import {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  deactivateCategory,
} from "./category.service.js";

import {
  createCategorySchema,
  updateCategorySchema,
} from "./category.validator.js";

// ==========================================
// CREATE CATEGORY
// ==========================================

export const createCategoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;

    const validation = createCategorySchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid category information",
        errors: validation.error.flatten(),
      });
    }

    const category = await createCategory(
      businessId,
      validation.data,
    );

    return res.status(201).json({
      success: true,
      message: "Category created successfully",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// GET ALL CATEGORIES
// ==========================================

export const getCategoriesController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;

    const categories = await getCategories(businessId);

    return res.status(200).json({
      success: true,
      message: "Categories retrieved successfully",
      data: categories,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// GET ONE CATEGORY
// ==========================================

export const getCategoryByIdController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;
    const categoryId = req.params.categoryId;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const category = await getCategoryById(
      businessId,
      categoryId,
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Category retrieved successfully",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// UPDATE CATEGORY
// ==========================================

export const updateCategoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;
    const categoryId = req.params.categoryId;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const validation = updateCategorySchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid category information",
        errors: validation.error.flatten(),
      });
    }

    const category = await updateCategory(
      businessId,
      categoryId,
      validation.data,
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Category updated successfully",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// DEACTIVATE CATEGORY
// ==========================================

export const deactivateCategoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;
    const categoryId = req.params.categoryId;

    if (typeof categoryId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid category ID",
      });
    }

    const category = await deactivateCategory(
      businessId,
      categoryId,
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Category deactivated successfully",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};
