
import prisma from "../config/prisma.js";

const permissions = [
  // Business
  { code: "business.read", description: "View business information" },
  { code: "business.update", description: "Update business information" },

  // Users and roles
  { code: "users.manage", description: "Manage business users" },
  { code: "roles.manage", description: "Manage roles and permissions" },

  // Products
  { code: "products.create", description: "Create products" },
  { code: "products.read", description: "View products" },
  { code: "products.update", description: "Update products" },
  { code: "products.delete", description: "Archive products" },

  // Inventory
  { code: "inventory.read", description: "View inventory" },
  { code: "inventory.adjust", description: "Adjust stock quantities" },

  // Sales and POS
  { code: "sales.create", description: "Process sales" },
  { code: "sales.read", description: "View sales" },
  { code: "sales.refund", description: "Process refunds" },

  // Customers
  { code: "customers.manage", description: "Manage customers (legacy permission)" },
  { code: "customers.create", description: "Register customers" },
  { code: "customers.read", description: "View customers" },
  { code: "customers.update", description: "Update customer details" },
  { code: "customers.deactivate", description: "Deactivate customers" },
  { code: "customers.reactivate", description: "Reactivate customers" },
  { code: "customers.credit-limit.update", description: "Set and update customer credit limits" },
{ code: "customers.repayments.create", description: "Record customer debt repayments" },

  // Suppliers and purchases
  { code: "suppliers.manage", description: "Manage suppliers" },
  { code: "purchases.manage", description: "Manage purchases" },

  // Expenses
  { code: "expenses.manage", description: "Manage business expenses" },

  // Transactions
  { code: "transactions.create", description: "Create income and expense transactions" },
  { code: "transactions.reverse", description: "Reverse financial transactions" },
  { code: "transactions.read", description: "View business transactions" },
  { code: "transactions.manage", description: "Manage transaction categories" },

  // Reports
  { code: "reports.view", description: "View business reports" },

  // Subscriptions
  { code: "subscriptions.manage", description: "Manage subscriptions and billing" },
];

const transactionPermissionCodes = [
  "transactions.create",
  "transactions.read",
  "transactions.manage",
  "transactions.reverse",
];

const customerPermissionCodes = [
  "customers.create",
  "customers.read",
  "customers.update",
  "customers.deactivate",
  "customers.reactivate",
  "customers.credit-limit.update",
 "customers.repayments.create",
];

const customerPermissionsByRole: Record<string, string[]> = {
  Owner: customerPermissionCodes,
  Manager: customerPermissionCodes,
  Cashier: [
    "customers.create",
    "customers.read",
    "customers.update",
    "customers.repayments.create",
  ],
};

async function main() {
  console.log("Seeding BizPoint permissions...");

  for (const permission of permissions) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      update: { description: permission.description },
      create: permission,
    });
  }

  console.log(`Successfully seeded ${permissions.length} permissions.`);

  // Assign Customer permissions to existing business roles.
  console.log("Updating Customer role permissions...");

  const customerPermissions = await prisma.permission.findMany({
    where: {
      code: { in: customerPermissionCodes },
    },
  });

  if (customerPermissions.length !== customerPermissionCodes.length) {
    throw new Error("One or more Customer permissions are missing.");
  }

  const customerPermissionMap = new Map(
    customerPermissions.map((permission) => [
      permission.code,
      permission.id,
    ]),
  );

  const customerRoles = await prisma.role.findMany({
    where: {
      isSystem: true,
      name: { in: ["Owner", "Manager", "Cashier"] },
    },
    select: {
      id: true,
      name: true,
    },
  });

  let customerAssignments = 0;


  // Remove the legacy Customer permission from Manager and Cashier.
  const legacyCustomerPermission = await prisma.permission.findUnique({
    where: { code: "customers.manage" },
    select: { id: true },
  });

  if (legacyCustomerPermission) {
    const legacyRoles = customerRoles.filter(
      (role) => role.name === "Manager" || role.name === "Cashier",
    );

    for (const role of legacyRoles) {
      await prisma.rolePermission.deleteMany({
        where: {
          roleId: role.id,
          permissionId: legacyCustomerPermission.id,
        },
      });
    }
  }


  for (const role of customerRoles) {
    const codes = customerPermissionsByRole[role.name];

    if (!codes) continue;

    const result = await prisma.rolePermission.createMany({
      data: codes.map((code) => {
        const permissionId = customerPermissionMap.get(code);

        if (!permissionId) {
          throw new Error(`Customer permission not found: ${code}`);
        }

        return {
          roleId: role.id,
          permissionId,
        };
      }),
      skipDuplicates: true,
    });

    customerAssignments += result.count;

    console.log(
      `${role.name}: ${result.count} new Customer permissions assigned.`,
    );
  }

  // Preserve the existing transaction permission assignments.
  console.log("Updating existing Owner and Manager transaction permissions...");

  const [transactionPermissions, transactionRoles] = await Promise.all([
    prisma.permission.findMany({
      where: {
        code: { in: transactionPermissionCodes },
      },
    }),

    prisma.role.findMany({
      where: {
        isSystem: true,
        name: { in: ["Owner", "Manager"] },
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

  let transactionAssignments = 0;

  for (const role of transactionRoles) {
    const result = await prisma.rolePermission.createMany({
      data: transactionPermissions.map((permission) => ({
        roleId: role.id,
        permissionId: permission.id,
      })),
      skipDuplicates: true,
    });

    transactionAssignments += result.count;

    console.log(
      `${role.name}: ${result.count} new transaction permissions assigned.`,
    );
  }

  console.log("Permission seeding completed.");
  console.log(`Customer assignments created: ${customerAssignments}`);
  console.log(`Transaction assignments created: ${transactionAssignments}`);
}

main()
  .catch((error) => {
    console.error("Permission seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
