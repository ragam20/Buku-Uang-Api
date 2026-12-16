export interface ErrorInfo {
  // error code, this is not http code
  code: string;
  message: string;
  details: ValidationError[];
}

export interface ValidationError {
  field: string;
  messages: string[];
}

export interface ApiResponse<T> {
  success: true;
  data: T,
  meta?: Record<string, unknown>;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  errorInfo: ErrorInfo;
  timestamp: string;
  // for development only
  stack?: string;
}

export function successResponse<T>(data: T, meta?: ApiResponse<T>["meta"]): ApiResponse<T> {
  return {
    success: true,
    data: data,
    ...(meta === undefined ? {} : { meta }),
    timestamp: new Date().toISOString(),
  }
}
