UPDATE "plans"
SET
  "priceGuardEnabled" = false,
  "customerCreditEnabled" = false,
  "reportExportEnabled" = false,
  "advancedReportsEnabled" = false,
  "earlyAccessEnabled" = false
WHERE "code" = 'FREE';

UPDATE "plans"
SET
  "priceGuardEnabled" = true,
  "customerCreditEnabled" = true,
  "reportExportEnabled" = true,
  "advancedReportsEnabled" = false,
  "earlyAccessEnabled" = false
WHERE "code" IN ('GROWTH', 'BUSINESS');

UPDATE "plans"
SET
  "priceGuardEnabled" = true,
  "customerCreditEnabled" = true,
  "reportExportEnabled" = true,
  "advancedReportsEnabled" = true,
  "earlyAccessEnabled" = true
WHERE "code" = 'ELITE';