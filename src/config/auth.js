import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { getDB } from "./db.js";

let authInstance = null;

const cleanUrl = (url) => (url || "").trim().replace(/\/+$/, "");

export function getAuth() {
  if (authInstance) return authInstance;

  const db = getDB();
  const isProd =
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_URL);

  const clientOrigins = (process.env.CLIENT_URL || "")
    .split(",")
    .map(cleanUrl)
    .filter(Boolean);

  const baseURL =
    cleanUrl(process.env.BETTER_AUTH_URL) ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${cleanUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL)}`
      : "http://localhost:5000");

  const googleClientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const googleClientSecret = (process.env.GOOGLE_CLIENT_SECRET || "").trim();
  const hasGoogleOAuth = Boolean(googleClientId && googleClientSecret);

  authInstance = betterAuth({
    database: mongodbAdapter(db),
    secret: (process.env.BETTER_AUTH_SECRET || "").trim(),
    baseURL,
    trustedOrigins: [
      ...new Set(["http://localhost:3000", ...clientOrigins]),
    ],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 6,
    },
    socialProviders: hasGoogleOAuth
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : {},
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
      useSecureCookies: isProd,
      defaultCookieAttributes: {
        sameSite: isProd ? "none" : "lax",
        secure: isProd,
        httpOnly: true,
        path: "/",
      },
    },
  });

  return authInstance;
}