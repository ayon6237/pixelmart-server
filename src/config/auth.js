import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { getDB } from "./db.js";

let authInstance = null;

export function getAuth() {
  if (authInstance) return authInstance;

  const db = getDB();
  const isProd = process.env.NODE_ENV === "production";

  authInstance = betterAuth({
    database: mongodbAdapter(db),
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL || "http://localhost:5000",
    trustedOrigins: [
      "http://localhost:3000",
      process.env.CLIENT_URL,
    ].filter(Boolean),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 6,
    },
    socialProviders: {
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID || "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
        enabled: Boolean(
          process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
        ),
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "buyer",
          input: false, // Prevents client from setting admin/seller on register
        },
        accountStatus: {
          type: "string",
          required: false,
          defaultValue: "active",
          input: false, // Prevents client from unblocking themselves
        },
        phone: {
          type: "string",
          required: false,
          defaultValue: "",
        },
        bio: {
          type: "string",
          required: false,
          defaultValue: "",
        },
        wishlist: {
          type: "string[]",
          required: false,
          defaultValue: [],
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // 1 day
    },
    advanced: {
      useSecureCookies: process.env.NODE_ENV === "production",
    defaultCookieAttributes: {
      sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
      secure: process.env.NODE_ENV === "production",
      httpOnly: true,
      path: "/",
    },
    },
  });

  return authInstance;
}