import { httpClient, type AgroHttpClient } from '../httpClient';
import type {
  AccountDeletePayload,
  AuthProvidersResponse,
  GoogleLoginPayload,
  LoginPayload,
  MessageResponse,
  PasswordChangePayload,
  PasswordRecoveryConfirmPayload,
  PasswordRecoveryPayload,
  ProfilePatchPayload,
  ProfileResponse,
  RegisterPayload,
  ResendVerificationPayload,
  SessionResponse,
  VerifyEmailPayload,
} from '../types';

export function createAuthApi(client: AgroHttpClient = httpClient) {
  return {
    getAuthProviders(): Promise<AuthProvidersResponse> {
      return client.request<AuthProvidersResponse>('/api/v1/auth/providers', {
        method: 'GET',
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    login(payload: LoginPayload): Promise<SessionResponse> {
      return client.request<SessionResponse>('/api/v1/auth/login', {
        method: 'POST',
        body: payload,
        credentials: 'include',
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    loginWithGoogle(payload: GoogleLoginPayload): Promise<SessionResponse> {
      return client.request<SessionResponse>('/api/v1/auth/google', {
        method: 'POST',
        body: payload,
        credentials: 'include',
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    register(payload: RegisterPayload): Promise<ProfileResponse> {
      return client.request<ProfileResponse>('/api/v1/auth/register', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    verifyEmail(payload: VerifyEmailPayload): Promise<MessageResponse> {
      return client.request<MessageResponse>('/api/v1/auth/verify-email', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    resendVerification(payload: ResendVerificationPayload): Promise<MessageResponse> {
      return client.request<MessageResponse>('/api/v1/auth/resend-verification', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    logout(csrfToken: string): Promise<void> {
      return client.request<void>('/api/v1/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
        skipAutoRefresh: true,
      });
    },

    logoutAll(): Promise<void> {
      return client.request<void>('/api/v1/auth/logout-all', {
        method: 'POST',
        credentials: 'include',
        skipAutoRefresh: true,
      });
    },

    getProfile(): Promise<ProfileResponse> {
      return client.request<ProfileResponse>('/api/v1/profile', {
        method: 'GET',
      });
    },

    updateProfile(payload: ProfilePatchPayload): Promise<ProfileResponse> {
      return client.request<ProfileResponse>('/api/v1/profile', {
        method: 'PATCH',
        body: payload,
      });
    },

    changePassword(payload: PasswordChangePayload): Promise<MessageResponse> {
      return client.request<MessageResponse>('/api/v1/profile/password', {
        method: 'PUT',
        body: payload,
        credentials: 'include',
        skipAutoRefresh: true,
      });
    },

    deleteAccount(payload: AccountDeletePayload): Promise<void> {
      return client.request<void>('/api/v1/profile/delete', {
        method: 'POST',
        body: payload,
        credentials: 'include',
        skipAutoRefresh: true,
      });
    },

    requestPasswordRecovery(payload: PasswordRecoveryPayload): Promise<MessageResponse> {
      return client.request<MessageResponse>('/api/v1/auth/password-recovery', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },

    confirmPasswordRecovery(payload: PasswordRecoveryConfirmPayload): Promise<MessageResponse> {
      return client.request<MessageResponse>('/api/v1/auth/password-recovery/confirm', {
        method: 'POST',
        body: payload,
        skipAuth: true,
        skipAutoRefresh: true,
      });
    },
  };
}

export const authApi = createAuthApi(httpClient);
