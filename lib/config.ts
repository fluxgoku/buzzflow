export const appConfig = {
  appName: "BuzzFlow",
  apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
  useMockData: process.env.NEXT_PUBLIC_USE_MOCK_DATA !== "false",
  authEnabled:
    process.env.NEXT_PUBLIC_AUTH_ENABLED === "true" ||
    Boolean(process.env.NEXT_PUBLIC_API_URL),
  sessionCookieName: "buzzflow_session",
} as const;
