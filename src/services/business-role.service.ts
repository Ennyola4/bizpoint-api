
import { Prisma } from "../../generated/prisma/client.js";

const defaultRoles = [
  {
    name: "Owner",
    description: "Full access to all business features",
    permissions: ["*"],
    isSystem: true,
  },
  {
    name: "Manager",
    description: "Manages daily business operations",
    permissions: [
      "business.read",
      "products.create",
      "products.read",
      "products.update",
      "inventory.read",
      "inventory.adjust",
      "sales.create",
      "sales.read",
      "sales.refund",

      // Customers
      "customers.create",
      "customers.read",
      "customers.update",
      "customers.deactivate",
      "customers.reactivate",
      "customers.credit-limit.update",
      "customers.repayments.create",

      // Suppliers and purchases
      "suppliers.manage",
      "purchases.manage",

      // Expenses and reports
      "expenses.manage",
      "reports.view",
      "reports.read",
      "reports.export",

      // Transactions
      "transactions.create",
      "transactions.read",
      "transactions.manage",
      "transactions.reverse",

      // Price Guard
      "price-guard.read",
      "price-guard.settings.update",
      "price-guard.cost.update",
      "price-guard.prices.update",
    ],
    isSystem: true,
  },
  {
    name: "Cashier",
    description: "Handles sales and customer transactions",
    permissions: [
      "products.read",
      "inventory.read",
      "sales.create",
      "sales.read",

      // Customers
      "customers.create",
      "customers.read",
      "customers.update",
      "customers.repayments.create",

      // Price Guard
      "price-guard.read",
    ],
    isSystem: true,
  },
  {
    name: "Inventory Clerk",
    description: "Manages products and inventory",
    permissions: [
      "products.create",
      "products.read",
      "products.update",
      "inventory.read",
      "inventory.adjust",
      "suppliers.manage",
      "purchases.manage",

      // Price Guard
      "price-guard.read",
    ],
    isSystem: true,
  },
];

export async function createDefaultBusinessRoles(
  tx: Prisma.TransactionClient,
  businessId: string,
) {
  const permissions = await tx.permission.findMany();

  const permissionMap = new Map(
    permissions.map((permission) => [permission.code, permission.id]),
  );

  const createdRoles = [];

  for (const roleDefinition of defaultRoles) {
    const role = await tx.role.create({
      data: {
        businessId,
        name: roleDefinition.name,
        description: roleDefinition.description,
        isSystem: roleDefinition.isSystem,
      },
    });

    const selectedPermissions = roleDefinition.permissions.includes("*")
      ? permissions
      : roleDefinition.permissions.map((code) => {
        const permissionId = permissionMap.get(code);

        if (!permissionId) {
          throw new Error(`Permission not found: ${code}`);
        }

        return { id: permissionId };
      });

    if (selectedPermissions.length > 0) {
      await tx.rolePermission.createMany({
        data: selectedPermissions.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
        })),
      });
    }

    createdRoles.push(role);
  }

  return createdRoles;
}
