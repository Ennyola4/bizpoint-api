
import prisma from "./src/config/prisma.js";

async function main() {
  const roles = await prisma.role.findMany({
    where: {
      isSystem: true,
    },
    select: {
      name: true,
      businessId: true,
      permissions: {
        select: {
          permission: {
            select: {
              code: true,
            },
          },
        },
      },
    },
    orderBy: [
      { businessId: "asc" },
      { name: "asc" },
    ],
  });

  for (const role of roles) {
    const codes = role.permissions
      .map((item) => item.permission.code)
      .filter((code) => code.startsWith("customers."))
      .sort();

    console.log(
      `${role.name} | ${role.businessId} | ${codes.join(", ")}`,
    );
  }
}

main()
  .catch(console.error)
  .finally(async () => {
    await prisma.$disconnect();
  });
