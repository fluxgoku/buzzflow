export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  is_active: boolean;
  is_email_verified: boolean;
  created_at: string;
  updated_at: string;
}

export type WorkspaceRole = "owner" | "admin" | "member";

export interface AuthWorkspace {
  id: string;
  name: string;
  slug: string;
  plan: string;
  role: WorkspaceRole;
}

export interface AuthMeResponse {
  user: AuthUser;
  workspaces: AuthWorkspace[];
}

export interface AuthMessageResponse {
  message: string;
  email_delivery?: "sent" | "unconfigured" | string | null;
  requires_verification?: boolean | null;
  cooldown_seconds?: number | null;
}

export interface LoginPayload {
  email: string;
  password: string;
  remember_me: boolean;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
}

export interface VerifyEmailPayload {
  email: string;
  code: string;
}

export interface ResendOtpPayload {
  email: string;
}

export interface ForgotPasswordPayload {
  email: string;
}

export interface ResetPasswordPayload {
  token: string;
  new_password: string;
  confirm_password: string;
}

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "disabled";
