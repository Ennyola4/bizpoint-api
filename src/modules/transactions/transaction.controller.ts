
import type { RequestHandler } from "express";

import {
  createTransaction,
  getTransactions,
  getTransactionById,
  reverseTransaction,
  createTransactionCategory,
  getTransactionCategories,
  updateTransactionCategory,
  deactivateTransactionCategory,
  TransactionCategoryConflictError,
  InvalidTransactionCategoryError,
  TransactionAlreadyReversedError,
  TransactionReversalNotAllowedError,
} from "./transaction.service.js";

import {
  createTransactionSchema,
  getTransactionsQuerySchema,
  createTransactionCategorySchema,
  updateTransactionCategorySchema,
} from "./transaction.validator.js";

// ==========================================
// CREATE TRANSACTION
// ==========================================

export const createTransactionController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;
    const actorUserId = req.authUser!.id;

    const validation = createTransactionSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction information",
        errors: validation.error.flatten(),
      });
    }

    const transaction = await createTransaction(
      businessId,
      actorUserId,
      validation.data,
    );

    return res.status(201).json({
      success: true,
      message: "Transaction created successfully",
      data: transaction,
    });
  } catch (error) {
    if (error instanceof InvalidTransactionCategoryError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  }
};

// ==========================================
// GET ALL TRANSACTIONS
// ==========================================

export const getTransactionsController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;

    const validation = getTransactionsQuerySchema.safeParse(req.query);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction query parameters",
        errors: validation.error.flatten(),
      });
    }

    const result = await getTransactions(
      businessId,
      validation.data,
    );

    return res.status(200).json({
      success: true,
      message: "Transactions retrieved successfully",
      data: result.transactions,
      pagination: result.pagination,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// GET ONE TRANSACTION
// ==========================================

export const getTransactionByIdController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;
    const transactionId = req.params.transactionId;

    if (typeof transactionId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction ID",
      });
    }

    const transaction = await getTransactionById(
      businessId,
      transactionId,
    );

    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transaction retrieved successfully",
      data: transaction,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// REVERSE TRANSACTION
// ==========================================

export const reverseTransactionController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;
    const actorUserId = req.authUser!.id;
    const transactionId = req.params.transactionId;

    if (typeof transactionId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction ID",
      });
    }

    const reversal = await reverseTransaction(
      businessId,
      transactionId,
      actorUserId,
    );

    if (!reversal) {
      return res.status(404).json({
        success: false,
        message: "Transaction not found",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Transaction reversed successfully",
      data: reversal,
    });
  } catch (error) {
    if (error instanceof TransactionAlreadyReversedError) {
      return res.status(409).json({
        success: false,
        message: error.message,
      });
    }

    if (error instanceof TransactionReversalNotAllowedError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  }
};

// ==========================================
// CREATE TRANSACTION CATEGORY
// ==========================================

export const createTransactionCategoryController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;

    const validation = createTransactionCategorySchema.safeParse(
      req.body,
    );

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction category information",
        errors: validation.error.flatten(),
      });
    }

    const category = await createTransactionCategory(
      businessId,
      validation.data,
    );

    return res.status(201).json({
      success: true,
      message: "Transaction category created successfully",
      data: category,
    });
  } catch (error) {
    if (error instanceof TransactionCategoryConflictError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  }
};

// ==========================================
// GET TRANSACTION CATEGORIES
// ==========================================

export const getTransactionCategoriesController: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const businessId = req.businessContext!.businessId;

    const categories = await getTransactionCategories(businessId);

    return res.status(200).json({
      success: true,
      message: "Transaction categories retrieved successfully",
      data: categories,
    });
  } catch (error) {
    next(error);
  }
};

// ==========================================
// UPDATE TRANSACTION CATEGORY
// ==========================================

export const updateTransactionCategoryController: RequestHandler = async (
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
        message: "Invalid transaction category ID",
      });
    }

    const validation = updateTransactionCategorySchema.safeParse(
      req.body,
    );

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction category information",
        errors: validation.error.flatten(),
      });
    }

    const category = await updateTransactionCategory(
      businessId,
      categoryId,
      validation.data,
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Transaction category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transaction category updated successfully",
      data: category,
    });
  } catch (error) {
    if (error instanceof TransactionCategoryConflictError) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    next(error);
  }
};

// ==========================================
// DEACTIVATE TRANSACTION CATEGORY
// ==========================================

export const deactivateTransactionCategoryController: RequestHandler = async (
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
        message: "Invalid transaction category ID",
      });
    }

    const category = await deactivateTransactionCategory(
      businessId,
      categoryId,
    );

    if (!category) {
      return res.status(404).json({
        success: false,
        message: "Transaction category not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transaction category deactivated successfully",
      data: category,
    });
  } catch (error) {
    next(error);
  }
};
