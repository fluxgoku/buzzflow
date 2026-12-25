import { createApiClient } from "@/services/api-client";
import type {
  AuthMeResponse,
  AuthMessageResponse,
  ForgotPasswordPayload,
  LoginPayload,
  RegisterPayload,
  ResendOtpPayload,
  ResetPasswordPayload,
  VerifyEmailPayload,
} from "../types";

/**
 * Dedicated auth client reusing the repository's single `createApiClient` factory.
 * Sends HttpOnly session cookies (`credentials: "include"`) and never touches
 * localStorage or sessionStorage for authentication tokens.
 */
const authClient = createApiClient({
  credentials: "include",
});

const CSRF_HEADER = { "X-Requested-With": "BuzzFlow" };

export const authService = {
  register(payload: RegisterPayload) {
    return authClient.post<AuthMessageResponse>("/auth/register", payload, {
      headers: CSRF_HEADER,
    });
  },

  verifyEmail(payload: VerifyEmailPayload) {
    return authClient.post<AuthMessageResponse>("/auth/verify-email", payload, {
      headers: CSRF_HEADER,
    });
  },

  resendOtp(payload: ResendOtpPayload) {
    return authClient.post<AuthMessageResponse>("/auth/resend-otp", payload, {
      headers: CSRF_HEADER,
    });
  },

  login(payload: LoginPayload) {
    return authClient.post<AuthMeResponse>("/auth/login", payload, {
      headers: CSRF_HEADER,
    });
  },

  logout() {
    return authClient.post<AuthMessageResponse>("/auth/logout", undefined, {
      headers: CSRF_HEADER,
    });
  },

  getMe() {
    return authClient.get<AuthMeResponse>("/auth/me", {
      headers: CSRF_HEADER,
    });
  },

  forgotPassword(payload: ForgotPasswordPayload) {
    return authClient.post<AuthMessageResponse>("/auth/forgot-password", payload, {
      headers: CSRF_HEADER,
    });
  },

  resetPassword(payload: ResetPasswordPayload) {
    return authClient.post<AuthMessageResponse>("/auth/reset-password", payload, {
      headers: CSRF_HEADER,
    });
  },
};
