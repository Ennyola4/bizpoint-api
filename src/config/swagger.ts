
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
        url: "http://localhost:5000",
        description: "Local development server",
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
        name: "Category",
        description: "Category management for individual businesses",
      },
      {
        name: "Transactions",
        description:
          "Income, expenses, transaction history and financial category management for individual businesses",
      },
    ],
  },

  apis: ["./src/**/*.ts"],
};

const swaggerSpec = swaggerJsdoc(options);

export default swaggerSpec;
