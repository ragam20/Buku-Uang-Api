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
  success: boolean;
  data: T,
  meta?: Record<string, unknown>;
  errorInfo?: ErrorInfo;
  timestamp: string;

  // for development only
  stack?: string;
}

export function successResponse<T>(data: T): ApiResponse<T> {
  return {
    success: true,
    data: data,
    timestamp: new Date().toISOString(),
  }
}
