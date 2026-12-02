
import prisma from "../../config/prisma.js";
import type {
  CreateCategoryInput,
  UpdateCategoryInput,
} from "./category.validator.js";

// ==========================================
// CREATE CATEGORY
// ==========================================

export async function createCategory(
  businessId: string,
  input: CreateCategoryInput,
) {
  try {
    return await prisma.category.create({
      data: {
        businessId,
        name: input.name,
        description: input.description,
      },
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new Error("A category with this name already exists");
    }

    throw error;
  }
}

// ==========================================
// GET ALL CATEGORIES
// ==========================================

export async function getCategories(businessId: string) {
  return prisma.category.findMany({
    where: {
      businessId,
    },
    orderBy: {
      name: "asc",
    },
    include: {
      _count: {
        select: {
          products: true,
        },
      },
    },
  });
}

// ==========================================
// GET ONE CATEGORY
// ==========================================

export async function getCategoryById(
  businessId: string,
  categoryId: string,
) {
  return prisma.category.findFirst({
    where: {
      id: categoryId,
      businessId,
    },
    include: {
      _count: {
        select: {
          products: true,
        },
      },
    },
  });
}

// ==========================================
// UPDATE CATEGORY
// ==========================================

export async function updateCategory(
  businessId: string,
  categoryId: string,
  input: UpdateCategoryInput,
) {
  try {
    const result = await prisma.category.updateMany({
      where: {
        id: categoryId,
        businessId,
      },
      data: input,
    });

    if (result.count === 0) {
      return null;
    }

    return await getCategoryById(businessId, categoryId);
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new Error("A category with this name already exists");
    }

    throw error;
  }
}

// ==========================================
// DEACTIVATE CATEGORY
// ==========================================

export async function deactivateCategory(
  businessId: string,
  categoryId: string,
) {
  const result = await prisma.category.updateMany({
    where: {
      id: categoryId,
      businessId,
    },
    data: {
      isActive: false,
    },
  });

  if (result.count === 0) {
    return null;
  }

  return getCategoryById(businessId, categoryId);
}
