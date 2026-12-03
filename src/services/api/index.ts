import {
  AxiosError,
  CanceledError,
  create,
  getAdapter,
  isAxiosError,
  isCancel,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";

import { environmentConfig } from "@/config/environment";
import { NOTIFICATION } from "@/services/api/endpoints";
import { isUserLogoutInProgress } from "@/services/authLifecycle";
import {
  getAuthErrorMessage,
  getAuthErrorStatus,
  getTokenExpiryTimestamp,
  logAuthEvent,
  shouldInvalidateSession,
  shouldRefreshToken,
} from "@/services/authSession";
import NetInfo from "@react-native-community/netinfo";
import { isNetworkOnline, markNetworkOnline, setNetworkSnapshot, waitForNetworkOnline } from "@/services/networkStatus";
import { notificationDeviceStorage } from "@/services/notificationDeviceStorage";
import { notifySessionInvalidated } from "@/services/sessionInvalidation";
import { tokenStorage } from "@/services/tokenStorage";
import { renewBranchAccess } from "@/services/connectedBranches.service";
import { forwardRequestCancellation } from "./requestCancellation";
import type { ApiResponse, RefreshTokenResponseData } from "@/types/auth";

export const API_BASE_URL = environmentConfig.apiBaseUrl;

export const CHECKOUT_REQUEST_TIMEOUT_MS = 45000;

type RetryableRequestConfig = InternalAxiosRequestConfig & {
  _logoutAbortController?: AbortController;
  _releaseCallerCancellation?: () => void;
  _callerSignal?: InternalAxiosRequestConfig["signal"];
  _networkRetry?: boolean;
  _retry?: boolean;
};

type ApiErrorPayload = {
  code?: unknown;
  message?: unknown;
  error?: unknown;
  errors?: Record<string, string[] | string> | string[] | string;
};

export class ApiError extends Error {
  code?: string;
  status?: number;
  details?: ApiErrorPayload["errors"];
  responseData?: unknown;

  constructor(
    message: string,
    status?: number,
    details?: ApiErrorPayload["errors"],
    responseData?: unknown,
    code?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
    this.responseData = responseData;
    this.code = code;
  }
}

// X-Client-Type marks these as mobile sessions, so the backend's
// one-session-per-type rule doesn't sign the same account out on web.
const refreshClient = create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    "X-Client-Type": "mobile",
  },
});

export const api = create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    "X-Client-Type": "mobile",
    "X-Salonox-Client": "mobile",
  },
});

let refreshAccessTokenPromise: Promise<string> | null = null;
// Set when a 401 says another phone logged in; the refresh that follows fails
// (the session row is gone) and then reports this reason instead of a plain expiry.
let sessionReplaced = false;
let refreshAbortController: AbortController | null = null;
const defaultApiAdapter = getAdapter(api.defaults.adapter) as AxiosAdapter;
const inFlightSafeRequests = new Map<string, Promise<AxiosResponse>>();
const protectedRequestControllers = new Set<AbortController>();

const SAFE_RETRY_METHODS = new Set(["get", "head", "options"]);

const getRequestMethod = (config?: { method?: string }) => (config?.method ?? "get").toLowerCase();

const isSafeRetryRequest = (config?: { method?: string }) => SAFE_RETRY_METHODS.has(getRequestMethod(config));

const stableStringify = (value: unknown): string => {
  if (!value || typeof value !== "object") {
    return JSON.stringify(value ?? null);
  }

  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }

  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`)
    .join(",")}}`;
};

const getDedupeKey = (config: InternalAxiosRequestConfig) => {
  if (!isSafeRetryRequest(config)) {
    return null;
  }

  return [
    getRequestMethod(config),
    config.baseURL ?? "",
    config.url ?? "",
    stableStringify(config.params),
  ].join("|");
};

api.defaults.adapter = async (config) => {
  const key = getDedupeKey(config as InternalAxiosRequestConfig);

  if (!key) {
    return defaultApiAdapter(config);
  }

  const existingRequest = inFlightSafeRequests.get(key);

  if (existingRequest) {
    return existingRequest;
  }

  const request = defaultApiAdapter(config).finally(() => {
    inFlightSafeRequests.delete(key);
  });

  inFlightSafeRequests.set(key, request);

  return request;
};

const formatValue = (value: unknown): string | null => {
  if (!value) {
    return null;
  }

  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map(formatValue).filter(Boolean).join("\n");
  }

  if (typeof value === "object") {
    return Object.values(value)
      .map(formatValue)
      .filter(Boolean)
      .join("\n");
  }

  return String(value);
};

// Backend validation failures look like { error: { code: "VALIDATION_ERROR",
// message: "Validation failed", details: [{ field, message }] } }. The field
// messages are the useful part; flattening the whole object showed the raw
// code and field names to users.
const getValidationDetailsMessage = (payload: ApiErrorPayload) => {
  const errorValue = (payload as { error?: unknown }).error;
  const details = errorValue && typeof errorValue === "object"
    ? (errorValue as { details?: unknown }).details
    : undefined;
  if (!Array.isArray(details)) return null;
  const messages = details
    .map((detail) => (detail && typeof detail === "object" ? (detail as { message?: unknown }).message : null))
    .filter((message): message is string => typeof message === "string" && message.trim().length > 0);
  return messages.length ? [...new Set(messages)].join("\n") : null;
};

const getPayloadMessage = (payload?: ApiErrorPayload) => {
  if (!payload) {
    return null;
  }

  // The backend's error envelope is { error: { code, message, details } }
  // (middleware/error.middleware.ts). Handing that object straight to
  // formatValue joined EVERY value with a newline, so the machine-readable
  // code was shown above the sentence — users saw "SCHEDULE_REQUIRED" on its
  // own line. Read the human message out of it and leave the code to the
  // `code` field on ApiError, which is where callers already look for it.
  const errorEnvelope =
    payload.error && typeof payload.error === "object" && !Array.isArray(payload.error)
      ? (payload.error as { message?: unknown })
      : null;

  return (
    getValidationDetailsMessage(payload) ??
    formatValue(payload.message) ??
    (errorEnvelope ? formatValue(errorEnvelope.message) : null) ??
    formatValue(payload.error) ??
    formatValue(payload.errors)
  );
};

const formatErrorMessage = (message: string): string => {
  const lowercaseMessage = message.toLowerCase();

  if (lowercaseMessage.includes("timeout")) {
    return "The request took too long. Please check your connection and try again.";
  }

  if (lowercaseMessage.includes("network error")) {
    return isNetworkOnline() ? UNREACHABLE_MESSAGE : OFFLINE_MESSAGE;
  }

  if (lowercaseMessage.includes("request failed with status code 5")) {
    return "The server is temporarily unavailable. Please try again in a moment.";
  }

  if (
    lowercaseMessage.includes("staff_employee_code_salon_unique") ||
    (lowercaseMessage.includes("employee_code") && lowercaseMessage.includes("unique"))
  ) {
    return "An employee with this Employee Code already exists in your salon. Please use a different code.";
  }
  return message;
};

const OFFLINE_MESSAGE = "No internet connection. Please try again when you're back online.";
const UNREACHABLE_MESSAGE = "Couldn't reach SalonOX just now. Please try again in a moment.";
const TIMEOUT_MESSAGE =
  "The server took too long to respond. The request may still have gone through — check before trying again.";

const isTimeoutError = (error: { code?: string; message?: string }) =>
  error.code === "ECONNABORTED" ||
  error.code === "ETIMEDOUT" ||
  /timeout/i.test(error.message ?? "");
const OFFLINE_MUTATION_MESSAGE = "No internet connection. Your changes are still on this screen; try again when you're back online.";

// A request can fail before NetInfo has reported the drop. Ask NetInfo directly so
// reads wait for the connection instead of surfacing an error on screen.
const confirmOffline = async () => {
  try {
    const state = await NetInfo.refresh();
    const offline = state.isConnected === false || state.isInternetReachable === false;
    setNetworkSnapshot({
      isConnected: state.isConnected,
      isInternetReachable: state.isInternetReachable,
      isOnline: !offline,
    });
    return offline;
  } catch {
    // A failed check proves nothing either way; let the request decide.
    return false;
  }
};
const LOGOUT_CANCELLATION_MESSAGE = "Protected request cancelled during logout.";

const createLogoutCancellation = () => new CanceledError(LOGOUT_CANCELLATION_MESSAGE);

const isIntentionalLogoutCancellation = (error: unknown) =>
  isUserLogoutInProgress() &&
  (isCancel(error) ||
    (error instanceof Error &&
      (error.message === LOGOUT_CANCELLATION_MESSAGE ||
        error.message === "Token refresh cancelled during logout.")));

const waitForOnlineIfNeeded = async (config: InternalAxiosRequestConfig) => {
  if (isNetworkOnline()) {
    return;
  }

  if (isSafeRetryRequest(config)) {
    await waitForNetworkOnline();
    return;
  }

  // A write is refused before it is ever attempted, so the snapshot had
  // better be right. Re-check with the OS first; only a confirmed drop stops
  // the request.
  if (!(await confirmOffline())) {
    return;
  }

  throw new ApiError(OFFLINE_MUTATION_MESSAGE);
};

const toApiError = (error: unknown) => {
  if (error instanceof ApiError) return error;
  if (isAxiosError<ApiErrorPayload>(error)) {
    if (!error.response) {
      // Three different failures used to read as "No internet connection":
      // a genuine drop, a server that never answered, and a slow response.
      const message = !isNetworkOnline()
        ? OFFLINE_MESSAGE
        : isTimeoutError(error)
          ? TIMEOUT_MESSAGE
          : UNREACHABLE_MESSAGE;

      return new ApiError(message, undefined, undefined, undefined, error.code);
    }

    const rawMessage =
      getPayloadMessage(error.response?.data) ??
      error.message ??
      "Something went wrong. Please try again.";

    const message = formatErrorMessage(rawMessage);

    return new ApiError(
      message,
      error.response?.status,
      error.response?.data?.errors,
      error.response?.data,
      error.code,
    );
  }

  if (error instanceof Error) {
    return new ApiError(formatErrorMessage(error.message));
  }

  return new ApiError("Something went wrong. Please try again.");
};

const shouldSkipRefreshForRequest = (requestUrl: string) =>
  requestUrl.includes("/auth/login") ||

requestUrl.includes("/auth/register") ||
  requestUrl.includes("/auth/send-email-otp") ||
  requestUrl.includes("/auth/verify-email-otp") ||
  requestUrl.includes("/auth/refresh") ||
  requestUrl.includes("/auth/logout") ||
  requestUrl.includes("/auth/forgot-password") ||
  // Native Google sign-in: a rejected token (401) means "not signed in yet", never "session expired".
  requestUrl.includes("/auth/google/native") ||
  requestUrl.includes("/app/version");

const releaseProtectedRequest = (config?: RetryableRequestConfig) => {
  if (config?._releaseCallerCancellation) {
    config._releaseCallerCancellation();
    config.signal = config._callerSignal;
    delete config._releaseCallerCancellation;
    delete config._callerSignal;
  }
  const controller = config?._logoutAbortController;

  if (controller) {
    protectedRequestControllers.delete(controller);
    delete config._logoutAbortController;
  }
};

/** A usable bearer token for requests made outside axios (native image/file loaders). */
export const getFreshAccessToken = async () => {
  const accessToken = await tokenStorage.getAccessToken();
  if (!accessToken || !shouldRefreshToken(accessToken) || !(await tokenStorage.getRefreshToken())) return accessToken;
  return refreshAccessToken("native-media");
};

export const cancelProtectedApiRequests = () => {
  refreshAbortController?.abort();
  refreshAbortController = null;
  protectedRequestControllers.forEach((controller) => controller.abort());
  protectedRequestControllers.clear();
};

// A session ending outside the explicit sign-out flow (expired/rotated
// refresh token, "logged in on another device") never runs AuthContext's
// signOut, so nothing tells the backend to stop pushing to this device.
// Best-effort unregister here, while the soon-to-be-cleared access token
// can still authenticate the call, so prod notifications stop once a
// session is silently invalidated instead of continuing after logout.
const bestEffortUnregisterPushToken = async (accessToken: string | null) => {
  try {
    const token = await notificationDeviceStorage.getRegisteredToken();

    if (!token) {
      return;
    }

    await refreshClient.delete(NOTIFICATION.REGISTER_DEVICE, {
      data: { token },
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
    });

    await notificationDeviceStorage.clearRegisteredToken();
  } catch (unregisterError) {
    logAuthEvent("notification_device_unregister_on_invalidation_failed", {
      message: getAuthErrorMessage(unregisterError),
    });
  }
};

const refreshAccessToken = async (reason: string) => {
  if (!refreshAccessTokenPromise) {
    refreshAccessTokenPromise = (async () => {
      const controller = new AbortController();
      refreshAbortController = controller;
      const refreshToken = await tokenStorage.getRefreshToken();

      if (isUserLogoutInProgress()) {
        throw createLogoutCancellation();
      }

      const delegatedTokens = await renewBranchAccess();
      if (delegatedTokens) {
        if (isUserLogoutInProgress()) throw createLogoutCancellation();
        await tokenStorage.setTokens(delegatedTokens);
        return delegatedTokens.accessToken;
      }

      if (!refreshToken) {
        logAuthEvent("refresh_missing_refresh_token", { reason });
        await bestEffortUnregisterPushToken(await tokenStorage.getAccessToken());
        await tokenStorage.clearSession();
        notifySessionInvalidated("missing_refresh_token");
        throw new ApiError("Your session has expired.", 401);
      }

      try {
        logAuthEvent("refresh_started", { reason });

        const response = await refreshClient.post<ApiResponse<RefreshTokenResponseData>>(
          "/auth/refresh",
          { refreshToken },
          { signal: controller.signal },
        );
        const nextTokens = response.data.data;
        const nextRefreshToken = nextTokens.refreshToken ?? refreshToken;

        if (isUserLogoutInProgress()) {
          throw createLogoutCancellation();
        }

        await tokenStorage.setTokens({
          accessToken: nextTokens.accessToken,
          refreshToken: nextRefreshToken,
        });
        sessionReplaced = false;

        logAuthEvent("refresh_succeeded", {
          reason,
          accessTokenExpiresAt: getTokenExpiryTimestamp(nextTokens.accessToken),
          refreshTokenRotated: Boolean(nextTokens.refreshToken),
        });

        return nextTokens.accessToken;
      } catch (refreshError) {
        if (isIntentionalLogoutCancellation(refreshError)) {
          throw refreshError;
        }

        const shouldClearSession = shouldInvalidateSession(refreshError);

        logAuthEvent("refresh_failed", {
          reason,
          shouldClearSession,
          status: getAuthErrorStatus(refreshError),
          message: getAuthErrorMessage(refreshError),
        });

        if (shouldClearSession) {
          await bestEffortUnregisterPushToken(await tokenStorage.getAccessToken());
          await tokenStorage.clearSession();
          notifySessionInvalidated(sessionReplaced ? "session_replaced" : "refresh_failed");
        }
        sessionReplaced = false;

        throw toApiError(refreshError);
      }
    })().finally(() => {
      refreshAbortController = null;
      refreshAccessTokenPromise = null;
    });
  }

  return refreshAccessTokenPromise;
};

api.interceptors.request.use(async (config) => {
  const requestUrl = config.url ?? "";

  await waitForOnlineIfNeeded(config);

  if (shouldSkipRefreshForRequest(requestUrl)) {
    return config;
  }

  if (isUserLogoutInProgress()) {
    throw createLogoutCancellation();
  }

  // No client-side write ban for staff accounts: what a staff member may change
  // is decided by their permission toggles, which the backend enforces with
  // requirePermission() on each endpoint. The blanket deny that used to live
  // here ("Staff accounts have read-only access.") rejected every staff write
  // before it left the device, so a permission the owner had granted — applying
  // for leave, for one — could never take effect.
  const logoutAbortController = new AbortController();
  const retryConfig = config as RetryableRequestConfig;
  retryConfig._callerSignal = config.signal;
  retryConfig._releaseCallerCancellation = forwardRequestCancellation(config.signal, logoutAbortController);
  config.signal = logoutAbortController.signal;
  (config as RetryableRequestConfig)._logoutAbortController = logoutAbortController;
  protectedRequestControllers.add(logoutAbortController);

  const accessToken = await tokenStorage.getAccessToken();

  if (isUserLogoutInProgress()) {
    logoutAbortController.abort();
    releaseProtectedRequest(config as RetryableRequestConfig);
    throw createLogoutCancellation();
  }

  if (!accessToken) {
    return config;
  }

  if (shouldRefreshToken(accessToken)) {
    const refreshToken = await tokenStorage.getRefreshToken();

    if (refreshToken) {
      try {
        const nextAccessToken = await refreshAccessToken(`request:${requestUrl}`);

        if (isUserLogoutInProgress()) {
          throw createLogoutCancellation();
        }

        config.headers.Authorization = `Bearer ${nextAccessToken}`;

        return config;
      } catch (refreshError) {
        if (isIntentionalLogoutCancellation(refreshError)) {
          throw refreshError;
        }

        logAuthEvent("request_refresh_unavailable", {
          requestUrl,
          status: getAuthErrorStatus(refreshError),
          message: getAuthErrorMessage(refreshError),
        });
        throw refreshError;
      }
    }
  }

  config.headers.Authorization = `Bearer ${accessToken}`;

  return config;
});

api.interceptors.response.use(
  (response) => {
    releaseProtectedRequest(response.config as RetryableRequestConfig);
    markNetworkOnline();

    return response;
  },
  async (error: AxiosError<ApiErrorPayload>) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;
    releaseProtectedRequest(originalRequest);
    const status = error.response?.status;
    const requestUrl = originalRequest?.url ?? "";
    const shouldSkipRefresh = shouldSkipRefreshForRequest(requestUrl);

    if (isIntentionalLogoutCancellation(error)) {
      return Promise.reject(error);
    }

    if (status === 401 && originalRequest && !originalRequest._retry && !shouldSkipRefresh) {
      originalRequest._retry = true;
      const payload = error.response?.data;
      const errorCode = payload?.code ?? (payload?.error && typeof payload.error === "object" ? (payload.error as { code?: unknown }).code : undefined);
      if (errorCode === "SESSION_REPLACED") sessionReplaced = true;

      try {
        const nextAccessToken = await refreshAccessToken(`response_401:${requestUrl}`);

        originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;

        return api(originalRequest);
      } catch (refreshError) {
        if (isIntentionalLogoutCancellation(refreshError)) {
          return Promise.reject(refreshError);
        }

        logAuthEvent("request_rejected_after_refresh_failure", {
          requestUrl,
          status: getAuthErrorStatus(refreshError),
          message: getAuthErrorMessage(refreshError),
        });

        return Promise.reject(toApiError(refreshError));
      }
    }

    if (!error.response && originalRequest && isSafeRetryRequest(originalRequest) && !isCancel(error)) {
      // Offline reads stay pending and resume once the connection is back, so
      // screens keep what they show instead of flashing a connection error.
      if (await confirmOffline()) {
        await waitForNetworkOnline();
        return api(originalRequest);
      }

      if (!originalRequest._networkRetry) {
        originalRequest._networkRetry = true;
        return api(originalRequest);
      }
    }

    return Promise.reject(toApiError(error));
  },
);

export const getApiErrorMessage = (error: unknown) => {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
};
