import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReportResponse } from './report-service.mjs';

export type ShareErrorCode = 'NOT_FOUND' | 'SESSION_NOT_COMPLETED' | 'REPORT_NOT_READY' | 'LINK_NOT_AVAILABLE' | 'SERVER_ERROR';

export class ShareError extends Error {
  code: ShareErrorCode;
  status: number;
}

/** Response of GET/POST/DELETE /api/report/{sessionId}/share. */
export type ShareLink =
  | { shared: true; token: string; url: string; sharedAt: string }
  | { shared: false; token: null; url: null; sharedAt: null };

/** 200 response of GET /api/share/{token}. */
export interface SharedReportResponse {
  sharedAt: string;
  report: ReportResponse;
}

export const SHARE_TOKEN_PATTERN: RegExp;
export function newShareToken(): string;
export function isShareToken(token: unknown): token is string;
export function sharePath(token: string): string;
export function toSharedReport(report: ReportResponse): ReportResponse;

export function createShareRepository(supabase: SupabaseClient): unknown;
export function createShareService(options: {
  repository: unknown;
  getReport: (sessionId: string, options?: { signal?: AbortSignal }) => Promise<ReportResponse>;
  newToken?: () => string;
  now?: () => Date;
}): {
  status(sessionId: string): Promise<ShareLink>;
  create(sessionId: string, options?: { signal?: AbortSignal }): Promise<{ created: boolean; link: ShareLink }>;
  revoke(sessionId: string): Promise<ShareLink>;
};
export function createSharedReportReader(supabase: SupabaseClient): (token: string) => Promise<SharedReportResponse>;
