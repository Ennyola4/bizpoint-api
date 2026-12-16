import prisma from "./src/config/prisma.ts";

const businesses = await prisma.business.findMany({
  select: { id: true, name: true },
  orderBy: { createdAt: "asc" },
});

const users = await prisma.user.findMany({
  select: { id: true, fullName: true, email: true },
});

const audits = await prisma.auditLog.findMany({
  where: {
    action: { in: ["BUSINESS_REGISTERED", "BUSINESS_CREATED"] },
  },
  select: { businessId: true, actorUserId: true },
});

const auditByBusiness = new Map(
  audits.map((audit) => [audit.businessId, audit.actorUserId])
);

console.log("\nALL BUSINESSES:");
console.table(
  businesses.map((business) => ({
    businessId: business.id,
    businessName: business.name,
    creatorUserId: auditByBusiness.get(business.id) ?? "NO CREATION AUDIT",
  }))
);

console.log("\nALL USERS:");
console.table(users);

console.log("\nBUSINESS COUNTS:");
console.log({
  totalBusinesses: businesses.length,
  businessesWithCreationAudit: businesses.filter((b) => auditByBusiness.has(b.id)).length,
  businessesWithoutCreationAudit: businesses.filter((b) => !auditByBusiness.has(b.id)).length,
});

await prisma.$disconnect();
