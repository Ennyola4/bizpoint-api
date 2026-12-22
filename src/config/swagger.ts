
import swaggerJsdoc from "swagger-jsdoc";

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: "3.0.0",

    info: {
      title: "BizPoint API",
      version: "1.0.0",
      description:
        "API documentation for BizPoint, a business management platform for Nigerian retail shops and mini-marts.",
      contact: {
        name: "BizPoint API Support",
      },
    },


    servers: [
      {
        url:
          process.env.NODE_ENV === "production"
            ? "https://bizpoint-api.onrender.com"
            : "http://localhost:5000",
        description:
          process.env.NODE_ENV === "production"
            ? "Production server"
            : "Local development server",
      },
    ],


    components: {
      securitySchemes: {
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "bizpoint_session",
          description: "Authentication using the BizPoint session cookie.",
        },
      },
    },

    tags: [
      {
        name: "Health",
        description: "API health checks",
      },
      {
        name: "Database",
        description: "Database connectivity checks",
      },
      {
        name: "Authentication",
        description: "User authentication and session management",
      },
      {
        name: "Business",
        description: "Business registration and management",
      },

      {
        name: "Employees",
        description:
          "Business employee management, staff invitations, roles     and membership status",
      },

      {
        name: "Category",
        description: "Category management for individual businesses",
      },
      {
        name: "Transactions",
        description:
          "Income, expenses, transaction history and financial category management for individual businesses",
      },
      {
        name: "Price Guard",
        description:
          "Supplier cost tracking, selling price protection, target margins and price suggestions for individual businesses",
      },
      {
        name: "Reports",
        description:
          "Business sales, profitability, inventory valuation, customer debt, expenses and staff performance reports",
      },
      {
        name: "Dashboard",
        description:
          "Business dashboard KPIs, sales overview and current outstanding customer credit",
      },
    ],
  },

  apis: ["./src/**/*.ts"],
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;
