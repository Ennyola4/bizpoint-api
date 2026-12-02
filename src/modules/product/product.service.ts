
import prisma  from "../../config/prisma.js";
import type { CreateProductInput } from "./product.validator.js";

function toKobo(amount: number): bigint {
  if (!Number.isFinite(amount) || !Number.isSafeInteger(amount * 100)) {
    throw new Error("Invalid price amount");
  }

  return BigInt(Math.round(amount * 100));
}

function generateSku(): string {
  return `SKU-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export async function createProduct(
  businessId: string,
  input: CreateProductInput,
) {
  const category = await prisma.category.findFirst({
    where: {
      id: input.categoryId,
      businessId,
      isActive: true,
    },
  });

  if (!category) {
    throw new Error("Selected category was not found or is inactive");
  }

  const sku = input.sku || generateSku();

  try {
    return await prisma.product.create({
      data: {
        businessId,
        categoryId: input.categoryId,
        name: input.name,
        sku,
        sellingPriceKobo: toKobo(input.sellingPrice),
        costPriceKobo:
          input.costPrice !== undefined
            ? toKobo(input.costPrice)
            : null,
        stockQuantity: input.openingStock,
        lowStockLevel: input.lowStockLevel,
      },
      include: {
        category: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    });
  } catch (error: unknown) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      throw new Error("A product with this SKU already exists");
    }

    throw error;
  }
}
