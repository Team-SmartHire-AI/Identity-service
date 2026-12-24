export const API_ROUTES = {
  HEALTH: '/health',
  FAVICON: '/favicon.ico',
  API_V1_PREFIX: '/api/v1',
  AUTH_PREFIX: '/auth',
  AUTH_REGISTER: '/register',
  AUTH_LOGIN: '/login',
  AUTH_VERIFY_OTP: '/verify-otp',
  AUTH_RESEND_OTP: '/resend-otp',
  AUTH_FORGOT_PASSWORD: '/forgot-password',
  AUTH_RESET_PASSWORD: '/reset-password',
  AUTH_REFRESH: '/refresh',
  AUTH_LOGOUT: '/logout',
} as const;
