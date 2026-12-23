export const appConfig = {
  appName: "BuzzFlow",
  apiBaseUrl: process.env.NEXT_PUBLIC_API_URL ?? "",
  useMockData: process.env.NEXT_PUBLIC_USE_MOCK_DATA !== "false",
} as const;
