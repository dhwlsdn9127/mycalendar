// 백엔드 응답·요청 형식(backend/swagger.yaml 기준, PR-19). 일정 날짜는 문자열 그대로 다룬다(PR-26).

export type ErrorCode =
  | "VALIDATION_FAILED"
  | "SHARE_SELF_REQUEST"
  | "AUTH_INVALID_CREDENTIALS"
  | "AUTH_TOKEN_INVALID"
  | "AUTH_REFRESH_INVALID"
  | "FORBIDDEN"
  | "SCHEDULE_NOT_FOUND"
  | "CATEGORY_NOT_FOUND"
  | "SHARE_REQUEST_NOT_FOUND"
  | "TARGET_USER_NOT_FOUND"
  | "LOGIN_ID_TAKEN"
  | "CATEGORY_NAME_TAKEN"
  | "DEFAULT_CATEGORY_UNDELETABLE"
  | "SHARE_ALREADY_ACTIVE"
  | "SHARE_INVALID_STATE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR";

export type FieldErrorCode =
  | "REQUIRED"
  | "TOO_SHORT"
  | "TOO_LONG"
  | "INVALID_FORMAT"
  | "END_BEFORE_START"
  | "UNTIL_BEFORE_START";

/** 서버가 모르는 코드를 추가할 수 있어 string도 허용한다. 클라이언트 전용 코드: NETWORK_ERROR. */
export type ApiErrorCode = ErrorCode | "NETWORK_ERROR" | (string & {});

export interface ErrorResponse {
  error: { code: ErrorCode; message: string; fields?: Record<string, FieldErrorCode> };
}

export type LocalDate = string; // YYYY-MM-DD (KST)
export type LocalTime = string | null; // HH:mm (KST), 종일이면 null
export type OffsetDateTime = string; // +09:00 오프셋 ISO 8601

export interface UserSummary {
  userId: number;
  loginId: string;
  name: string;
}

export interface SignupRequest {
  loginId: string;
  password: string;
  name: string;
}

export interface LoginRequest {
  loginId: string;
  password: string;
}

export interface AuthTokenResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
}

export interface Category {
  categoryId: number;
  name: string;
  isDefault: boolean;
  scheduleCount: number;
}

export interface CategoryNameRequest {
  name: string;
}

export interface CategoryRef {
  categoryId: number;
  name: string;
}

export type ProgressStatus = "NOT_STARTED" | "IN_PROGRESS" | "DONE" | "OVERDUE";
export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

export interface Recurrence {
  frequency: RecurrenceFrequency;
  untilDate: LocalDate | null;
}

export interface ScheduleCreateRequest {
  title: string;
  memo?: string | null;
  categoryId?: number | null;
  allDay: boolean;
  startDate: LocalDate;
  startTime?: LocalTime;
  endDate: LocalDate;
  endTime?: LocalTime;
  recurrence?: Recurrence | null;
}

export type ScheduleUpdateRequest = Partial<ScheduleCreateRequest>;

export interface Schedule {
  scheduleId: number;
  title: string;
  memo: string | null;
  categoryId: number;
  categoryName: string;
  allDay: boolean;
  startDate: LocalDate;
  startTime: LocalTime;
  endDate: LocalDate;
  endTime: LocalTime;
  recurrence: Recurrence | null;
  completed: boolean;
  progressStatus: ProgressStatus;
  providerId: number | null;
  providerName: string | null;
}

export interface Occurrence {
  scheduleId: number;
  title: string;
  allDay: boolean;
  startDate: LocalDate;
  startTime: LocalTime;
  endDate: LocalDate;
  endTime: LocalTime;
  isRecurring: boolean;
  categoryId: number;
  categoryName: string;
  progressStatus: ProgressStatus;
  providerId: number | null;
  providerName: string | null;
}

export interface ScheduleListParams {
  mine?: boolean;
  providerId?: number[];
  categoryId?: number[];
  progressStatus?: ProgressStatus[];
  from?: LocalDate;
  to?: LocalDate;
  sort?: "start" | "end";
  order?: "asc" | "desc";
}

export type ShareRequestStatus =
  "REQUESTED" | "APPROVED" | "REJECTED" | "CANCELED" | "STOPPED" | "UNSUBSCRIBED";

export type ShareBox = "received" | "sent";

export interface ShareRequestCreateRequest {
  providerLoginId: string;
  message: string;
}

export interface ShareRequest {
  shareRequestId: number;
  requester: UserSummary;
  provider: UserSummary;
  message: string;
  status: ShareRequestStatus;
  requestedAt: OffsetDateTime;
  decidedAt: OffsetDateTime | null;
  endedAt: OffsetDateTime | null;
  sharedCategories: CategoryRef[];
}

export interface Items<T> {
  items: T[];
}
