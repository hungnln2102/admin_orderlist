const DEFAULT_ADMIN_API_BASE_URL = "https://admin.mavrykpremium.com";

export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL || DEFAULT_ADMIN_API_BASE_URL;
