
import prisma from "../config/prisma.js";

const permissions = [
  // Business
  {
    code: "business.read",
    description: "View business information",
  },
  {
    code: "business.update",
    description: "Update business information",
  },

  // Users and roles
  {
    code: "users.manage",
    description: "Manage business users",
  },
  {
    code: "roles.manage",
    description: "Manage roles and permissions",
  },

  // Products
  {
    code: "products.create",
    description: "Create products",
  },
  {
    code: "products.read",
    description: "View products",
  },
  {
    code: "products.update",
    description: "Update products",
  },
  {
    code: "products.delete",
    description: "Archive products",
  },

  // Inventory
  {
    code: "inventory.read",
    description: "View inventory",
  },
  {
    code: "inventory.adjust",
    description: "Adjust stock quantities",
  },

  // Sales and POS
  {
    code: "sales.create",
    description: "Process sales",
  },
  {
    code: "sales.read",
    description: "View sales",
  },
  {
    code: "sales.refund",
    description: "Process refunds",
  },

  // Customers
  {
    code: "customers.manage",
    description: "Manage customers",
  },

  // Suppliers and purchases
  {
    code: "suppliers.manage",
    description: "Manage suppliers",
  },
  {
    code: "purchases.manage",
    description: "Manage purchases",
  },

  // Expenses
  {
    code: "expenses.manage",
    description: "Manage business expenses",
  },

  // Transactions
  {
    code: "transactions.create",
    description: "Create income and expense transactions",
  },
  {
    code: "transactions.reverse",
    description: "Reverse financial transactions",
  },
  {
    code: "transactions.read",
    description: "View business transactions",
  },
  {
    code: "transactions.manage",
    description: "Manage transaction categories",
  },

  // Reports
  {
    code: "reports.view",
    description: "View business reports",
  },

  // Subscriptions
  {
    code: "subscriptions.manage",
    description: "Manage subscriptions and billing",
  },
];

const transactionPermissionCodes = [
  "transactions.create",
  "transactions.read",
  "transactions.manage",
  "transactions.reverse",
];

async function main() {
  console.log("Seeding BizPoint permissions...");

  for (const permission of permissions) {
    await prisma.permission.upsert({
      where: {
        code: permission.code,
      },
      update: {
        description: permission.description,
      },
      create: permission,
    });
  }

  console.log(
    `Successfully seeded ${permissions.length} permissions.`,
  );

  console.log("Updating existing Owner and Manager roles...");

  const [transactionPermissions, existingRoles] = await Promise.all([
    prisma.permission.findMany({
      where: {
        code: {
          in: transactionPermissionCodes,
        },
      },
    }),

    prisma.role.findMany({
      where: {
        isSystem: true,
        name: {
          in: ["Owner", "Manager"],
        },
      },
      select: {
        id: true,
        name: true,
      },
    }),
  ]);

  if (transactionPermissions.length !== transactionPermissionCodes.length) {
    throw new Error("One or more transaction permissions are missing.");
  }

  let assignments = 0;

  for (const role of existingRoles) {
    const result = await prisma.rolePermission.createMany({
      data: transactionPermissions.map((permission) => ({
        roleId: role.id,
        permissionId: permission.id,
      })),
      skipDuplicates: true,
    });

    assignments += result.count;

    console.log(
      `${role.name}: ${result.count} new transaction permissions assigned.`,
    );
  }

  console.log(
    `Role permission update complete. ${assignments} new assignments created.`,
  );
}

main()
  .catch((error) => {
    console.error("Permission seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
