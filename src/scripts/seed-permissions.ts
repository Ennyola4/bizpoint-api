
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
    `Successfully seeded ${permissions.length} permissions.`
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
