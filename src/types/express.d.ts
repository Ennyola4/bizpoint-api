
export {};

declare global {
  namespace Express {
    interface Request {
      authUser?: {
        id: string;
        email: string;
        fullName: string;
      };

      businessContext?: {
        businessId: string;
        businessName: string;
        membershipId: string;
        roleId: string;
        roleName: string;
      };
    }
  }
}
