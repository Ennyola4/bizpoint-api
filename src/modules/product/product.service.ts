
import { Prisma } from "../../../generated/prisma/client.js";
import prisma from "../../config/prisma.js";
import type {
    AdjustProductStockInput,
    CreateProductInput,
    UpdateProductInput,
    getProductsQuerySchema
} from "./product.validator.js";

type GetProductsQuery = import("zod").infer<typeof getProductsQuerySchema>;

const MAX_STOCK_QUANTITY = 2_147_483_647;


export class ProductPlanLimitError extends Error {
    constructor(
        public readonly limit: number,
        public readonly planName: string,
    ) {
        super(
            `This business has reached its ${limit}-product limit on the ${planName} plan. Upgrade your subscription to add more products.`,
        );
        this.name = "ProductPlanLimitError";
    }
}
export class ProductNotFoundError extends Error {
    constructor() {
        super("Product not found");
        this.name = "ProductNotFoundError";
    }
}

export class InsufficientProductStockError extends Error {
    constructor(public readonly available: number) {
        super(`Only ${available} units are currently in stock`);
        this.name = "InsufficientProductStockError";
    }
}

export class ProductStockLimitError extends Error {
    constructor() {
        super("Stock quantity exceeds the maximum supported value");
        this.name = "ProductStockLimitError";
    }
}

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
    actorUserId: string,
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

    const business = await prisma.business.findUnique({
        where: { id: businessId },
        select: {
            defaultLowStockLevel: true,
        },
    });

    if (!business) {
        throw new Error("Business not found");
    }

    const sku = input.sku || generateSku();

    try {
        const product = await (async () => {
            for (let attempt = 1; attempt <= 3; attempt++) {
                try {
                    return await prisma.$transaction(
                        async (tx) => {
                            const businessPlan = await tx.business.findUnique({
                                where: { id: businessId },
                                select: {
                                    account: {
                                        select: {
                                            subscription: {
                                                select: {
                                                    plan: {
                                                        select: {
                                                            name: true,
                                                            productLimit: true,
                                                        },
                                                    },
                                                },
                                            },
                                        },
                                    },
                                },
                            });

                            const plan = businessPlan?.account.subscription?.plan;

                            if (!plan) {
                                throw new Error("Business subscription plan not found");
                            }

                            if (plan.productLimit !== null) {
                                const activeProductCount = await tx.product.count({
                                    where: {
                                        businessId,
                                        status: "ACTIVE",
                                    },
                                });

                                if (activeProductCount >= plan.productLimit) {
                                    throw new ProductPlanLimitError(
                                        plan.productLimit,
                                        plan.name,
                                    );
                                }
                            }

                            const createdProduct = await tx.product.create({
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
                                    lowStockLevel:
                                        input.lowStockLevel ?? business.defaultLowStockLevel,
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

                            if (input.openingStock > 0) {
                                await tx.stockMovement.create({
                                    data: {
                                        businessId,
                                        productId: createdProduct.id,
                                        actorUserId,
                                        type: "ADD",
                                        previousStock: 0,
                                        quantity: input.openingStock,
                                        newStock: input.openingStock,
                                        reason: "Opening stock",
                                    },
                                });
                            }

                            return createdProduct;
                        },
                        {
                            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
                        },
                    );
                } catch (error: unknown) {
                    const isTransactionConflict =
                        typeof error === "object" &&
                        error !== null &&
                        "code" in error &&
                        error.code === "P2034";

                    if (isTransactionConflict && attempt < 3) {
                        continue;
                    }

                    throw error;
                }
            }

            throw new Error("Product creation could not be completed. Please try again.");
        })();

        const {
            sellingPriceKobo,
            costPriceKobo,
            ...productData
        } = product;

        return {
            ...productData,
            sellingPrice: Number(sellingPriceKobo) / 100,
            costPrice:
                costPriceKobo !== null
                    ? Number(costPriceKobo) / 100
                    : null,
        };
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
export async function getProducts(
    businessId: string,
    query: GetProductsQuery,
) {
    const { search, categoryId, status, page, limit } = query;

    const where = {
        businessId,
        ...(categoryId ? { categoryId } : {}),
        ...(status ? { status } : {}),
        ...(search
            ? {
                OR: [
                    { name: { contains: search, mode: "insensitive" as const } },
                    { sku: { contains: search, mode: "insensitive" as const } },
                ],
            }
            : {}),
    };

    const [products, total] = await prisma.$transaction([
        prisma.product.findMany({
            where,
            include: {
                category: {
                    select: {
                        id: true,
                        name: true,
                    },
                },
            },
            orderBy: {
                createdAt: "desc",
            },
            skip: (page - 1) * limit,
            take: limit,
        }),
        prisma.product.count({ where }),
    ]);

    return {
        products: products.map((product) => {
            const { sellingPriceKobo, costPriceKobo, ...productData } = product;

            return {
                ...productData,
                sellingPrice: Number(sellingPriceKobo) / 100,
                costPrice:
                    costPriceKobo !== null
                        ? Number(costPriceKobo) / 100
                        : null,
            };
        }),
        pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        },
    };
}

export async function adjustProductStock(
    businessId: string,
    productId: string,
    input: AdjustProductStockInput,
    actorUserId: string,
) {
    return prisma.$transaction(async (tx) => {
        const existingProduct = await tx.product.findFirst({
            where: {
                id: productId,
                businessId,
            },
            select: {
                id: true,
                stockQuantity: true,
            },
        });

        if (!existingProduct) {
            throw new ProductNotFoundError();
        }

        const previousStock = existingProduct.stockQuantity;

        let newStock: number;

        if (input.operation === "ADD") {
            newStock = previousStock + input.quantity;

            if (newStock > MAX_STOCK_QUANTITY) {
                throw new ProductStockLimitError();
            }
        } else if (input.operation === "REMOVE") {
            newStock = previousStock - input.quantity;

            if (newStock < 0) {
                throw new InsufficientProductStockError(previousStock);
            }
        } else {
            newStock = input.quantity;
        }

        const updateResult = await tx.product.updateMany({
            where: {
                id: productId,
                businessId,
                stockQuantity: previousStock,
            },
            data: {
                stockQuantity: newStock,
            },
        });

        if (updateResult.count === 0) {
            throw new Error(
                "Stock changed during this operation. Please try again.",
            );
        }

        await tx.stockMovement.create({
            data: {
                businessId,
                productId,
                actorUserId,
                type: input.operation,
                previousStock,
                quantity: input.quantity,
                newStock,
                reason: input.reason || null,
            },
        });

        const product = await tx.product.findFirst({
            where: {
                id: productId,
                businessId,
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

        if (!product) {
            throw new ProductNotFoundError();
        }

        const {
            sellingPriceKobo,
            costPriceKobo,
            ...productData
        } = product;

        return {
            ...productData,
            sellingPrice: Number(sellingPriceKobo) / 100,
            costPrice:
                costPriceKobo !== null
                    ? Number(costPriceKobo) / 100
                    : null,
        };
    });
}

export async function getProductById(
    businessId: string,
    productId: string,
) {
    const product = await prisma.product.findFirst({
        where: {
            id: productId,
            businessId,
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

    if (!product) {
        throw new ProductNotFoundError();
    }

    const { sellingPriceKobo, costPriceKobo, ...productData } = product;

    return {
        ...productData,
        sellingPrice: Number(sellingPriceKobo) / 100,
        costPrice:
            costPriceKobo !== null
                ? Number(costPriceKobo) / 100
                : null,
    };
}

export async function updateProduct(
    businessId: string,
    productId: string,
    input: UpdateProductInput,
) {
    const existingProduct = await prisma.product.findFirst({
        where: {
            id: productId,
            businessId,
        },
    });

    if (!existingProduct) {
        throw new ProductNotFoundError();
    }

    if (input.categoryId) {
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
    }

    const data = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.sku !== undefined ? { sku: input.sku || null } : {}),
        ...(input.categoryId !== undefined
            ? { categoryId: input.categoryId }
            : {}),
        ...(input.lowStockLevel !== undefined
            ? { lowStockLevel: input.lowStockLevel }
            : {}),
    };

    try {
        const updateResult = await prisma.product.updateMany({
            where: {
                id: productId,
                businessId,
            },
            data,
        });

        if (updateResult.count === 0) {
            throw new ProductNotFoundError();
        }

        const product = await prisma.product.findFirst({
            where: {
                id: productId,
                businessId,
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

        if (!product) {
            throw new ProductNotFoundError();
        }

        const {
            sellingPriceKobo,
            costPriceKobo,
            ...productData
        } = product;

        return {
            ...productData,
            sellingPrice: Number(sellingPriceKobo) / 100,
            costPrice:
                costPriceKobo !== null
                    ? Number(costPriceKobo) / 100
                    : null,
        };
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

export async function archiveProduct(
    businessId: string,
    productId: string,
) {
    const result = await prisma.product.updateMany({
        where: {
            id: productId,
            businessId,
            status: "ACTIVE",
        },
        data: {
            status: "ARCHIVED",
        },
    });

    if (result.count === 0) {
        const existingProduct = await prisma.product.findFirst({
            where: {
                id: productId,
                businessId,
            },
            select: {
                id: true,
            },
        });

        if (!existingProduct) {
            throw new ProductNotFoundError();
        }

        throw new Error("Product is already archived");
    }

    return {
        id: productId,
        status: "ARCHIVED" as const,
    };
}

export async function unarchiveProduct(
    businessId: string,
    productId: string,
) {
    const result = await prisma.product.updateMany({
        where: {
            id: productId,
            businessId,
            status: "ARCHIVED",
        },
        data: {
            status: "ACTIVE",
        },
    });

    if (result.count === 0) {
        const existingProduct = await prisma.product.findFirst({
            where: {
                id: productId,
                businessId,
            },
            select: {
                id: true,
                status: true,
            },
        });

        if (!existingProduct) {
            throw new ProductNotFoundError();
        }

        throw new Error("Product is already active");
    }

    return {
        id: productId,
        status: "ACTIVE" as const,
    };
}

export async function getProductStockHistory(
    businessId: string,
    productId: string,
) {
    const product = await prisma.product.findFirst({
        where: {
            id: productId,
            businessId,
        },
        select: {
            id: true,
        },
    });

    if (!product) {
        throw new ProductNotFoundError();
    }

    const movements = await prisma.stockMovement.findMany({
        where: {
            businessId,
            productId,
        },
        orderBy: {
            createdAt: "desc",
        },
        include: {
            actor: {
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                },
            },
        },
    });

    return movements;
}

export async function getLatestStockAddition(businessId: string) {
    return prisma.stockMovement.findFirst({
        where: {
            businessId,
            type: "ADD",
        },
        orderBy: {
            createdAt: "desc",
        },
        include: {
            product: {
                select: {
                    name: true,
                },
            },
            actor: {
                select: {
                    id: true,
                    fullName: true,
                    email: true,
                },
            },
        },
    });
}


