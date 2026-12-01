
import prisma from "../config/prisma.js";

const roleDefinitions = [
  {
    name: "Owner",
    description: "Full access to all business operations",
    isSystem: true,
    permissions: ["*"],
  },
  {
    name: "Manager",
    description: "Manages daily business operations",
    isSystem: true,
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
      "customers.manage",
      "suppliers.manage",
      "purchases.manage",
      "expenses.manage",
      "reports.view",
    ],
  },
  {
    name: "Cashier",
    description: "Processes customer sales",
    isSystem: true,
    permissions: [
      "products.read",
      "inventory.read",
      "sales.create",
      "sales.read",
      "customers.manage",
    ],
  },
  {
    name: "Inventory Clerk",
    description: "Manages products and inventory",
    isSystem: true,
    permissions: [
      "products.create",
      "products.read",
      "products.update",
      "inventory.read",
      "inventory.adjust",
      "suppliers.manage",
      "purchases.manage",
    ],
  },
];

async function main() {
  // Roles belong to individual businesses.
  // This script only seeds permission definitions.
  console.log(
    "Default role definitions are ready for business onboarding."
  );

  console.log(
    roleDefinitions.map(({ name, permissions }) => ({
      role: name,
      permissions: permissions.length,
    }))
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
