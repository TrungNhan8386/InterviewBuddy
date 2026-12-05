"use client";

import { useEffect, useId, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import {
  ShareRequestError,
  createShareLink,
  getShareLink,
  revokeShareLink,
  type ShareErrorCode,
  type ShareLink,
} from "@/lib/report-view/share-client";

// UC-15 Share report by link (Nhân, SCRUM-251/252). The Share button of the Report page opens
// this dialog: it shows the current link (AF1) or explains what will be shared, creates the
// link, copies it and stops sharing (AF2). The mentor's page is /share/{token} (UC-16, Khang).

type Language = "vi" | "en";

const TEXT = {
  vi: {
    title: "Chia sẻ báo cáo",
    explain:
      "Bất kỳ ai có link đều xem được báo cáo này mà không cần tài khoản. Họ chỉ xem được điểm, nhận xét và câu hỏi; không thấy câu trả lời, CV, JD hay email của bạn. Bạn có thể dừng chia sẻ bất cứ lúc nào.",
    create: "Tạo link",
    cancel: "Hủy",
    close: "Đóng",
    linkLabel: "Link chia sẻ",
    copy: "Sao chép link",
    copied: "Đã sao chép link.",
    copyFailed: "Không sao chép được. Hãy chọn link và sao chép thủ công.",
    sharedSince: (date: string) => `Đang chia sẻ từ ${date}.`,
    stop: "Dừng chia sẻ",
    stopConfirm: "Link hiện tại sẽ không mở được nữa. Nếu chia sẻ lại, bạn sẽ nhận một link mới.",
    stopYes: "Dừng chia sẻ",
    stopped: "Đã dừng chia sẻ. Link cũ không còn mở được.",
    loading: "Đang tải…",
    retry: "Thử lại",
    errors: {
      UNAUTHORIZED: "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.",
      NOT_FOUND: "Không tìm thấy báo cáo.",
      SESSION_NOT_COMPLETED: "Buổi phỏng vấn chưa kết thúc.",
      REPORT_NOT_READY: "Báo cáo chưa sẵn sàng. Hãy tải lại trang rồi thử lại.",
      NO_SCORED_ANSWERS: "Chưa có câu trả lời nào được chấm điểm.",
      SERVER_ERROR: "Không thay đổi được link chia sẻ. Báo cáo vẫn như cũ. Hãy thử lại.",
      NETWORK: "Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.",
      INVALID_RESPONSE: "Máy chủ trả về dữ liệu không hợp lệ. Hãy thử lại.",
    } satisfies Record<ShareErrorCode, string>,
  },
  en: {
    title: "Share report",
    explain:
      "Anyone with the link can view this report without an account. They see the scores, feedback and questions only; not your answers, CV, JD or email. You can stop sharing at any time.",
    create: "Create link",
    cancel: "Cancel",
    close: "Close",
    linkLabel: "Share link",
    copy: "Copy link",
    copied: "Link copied.",
    copyFailed: "Could not copy. Select the link and copy it manually.",
    sharedSince: (date: string) => `Shared since ${date}.`,
    stop: "Stop sharing",
    stopConfirm: "The current link will stop working. If you share again, you get a new link.",
    stopYes: "Stop sharing",
    stopped: "Sharing stopped. The old link no longer opens.",
    loading: "Loading…",
    retry: "Try again",
    errors: {
      UNAUTHORIZED: "Your session has expired. Please sign in again.",
      NOT_FOUND: "Report not found.",
      SESSION_NOT_COMPLETED: "The interview has not ended yet.",
      REPORT_NOT_READY: "The report is not ready yet. Reload the page and try again.",
      NO_SCORED_ANSWERS: "No answer has been scored yet.",
      SERVER_ERROR: "Could not change the share link. The report stays as it was. Please try again.",
      NETWORK: "Could not reach the server. Check your connection and try again.",
      INVALID_RESPONSE: "The server sent an invalid response. Please try again.",
    } satisfies Record<ShareErrorCode, string>,
  },
} as const;

type Phase = "loading" | "idle" | "working" | "error";

type Props = {
  sessionId: string;
  language: Language;
  label: string;
  disabled?: boolean;
  disabledTitle?: string;
};

function codeOf(error: unknown): ShareErrorCode {
  return error instanceof ShareRequestError ? error.code : "SERVER_ERROR";
}

export default function ShareReport({ sessionId, language, label, disabled, disabledTitle }: Props) {
  const t = TEXT[language];
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading");
  const [link, setLink] = useState<ShareLink | null>(null);
  const [error, setError] = useState<ShareErrorCode | null>(null);
  const [failedAction, setFailedAction] = useState<"load" | "create" | "revoke">("load");
  const [confirmStop, setConfirmStop] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Opens and closes the native modal dialog (focus trap, Esc and backdrop for free).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // AF1: on open, show the active link if there is one.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    getShareLink(sessionId, controller.signal)
      .then((current) => {
        setLink(current);
        setPhase("idle");
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(codeOf(e));
        setFailedAction("load");
        setPhase("error");
      });
    return () => controller.abort();
  }, [open, sessionId, attempt]);

  function show() {
    setPhase("loading");
    setLink(null);
    setError(null);
    setNotice(null);
    setConfirmStop(false);
    setOpen(true);
  }

  async function run(action: "create" | "revoke") {
    setPhase("working");
    setError(null);
    setNotice(null);
    try {
      const next = action === "create" ? await createShareLink(sessionId) : await revokeShareLink(sessionId);
      setLink(next);
      setConfirmStop(false);
      if (action === "revoke") setNotice(t.stopped);
      setPhase("idle");
    } catch (e) {
      setError(codeOf(e));
      setFailedAction(action);
      setPhase("error");
    }
  }

  // A failed create or revoke keeps its own button on screen, so only loading needs Try again.
  function retry() {
    setPhase("loading");
    setError(null);
    setAttempt((n) => n + 1);
  }

  const absolute = link?.shared ? `${window.location.origin}${link.url}` : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(absolute);
      setNotice(t.copied);
    } catch {
      inputRef.current?.select();
      setNotice(t.copyFailed);
    }
  }

  const sharedSince = link?.shared
    ? new Date(link.sharedAt).toLocaleString(language === "vi" ? "vi-VN" : "en-GB", { dateStyle: "medium", timeStyle: "short" })
    : "";
  const busy = phase === "working";

  return (
    <>
      <Button variant="secondary" onClick={show} disabled={disabled} title={disabled ? disabledTitle : undefined}>
        {label}
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50"
      >
        {open && (
          <div className="space-y-4 p-6">
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">
              {t.title}
            </h2>

            {phase === "loading" && <p className="text-sm text-slate-600">{t.loading}</p>}

            {phase !== "loading" && !(phase === "error" && failedAction === "load") && (
              <>
                <p className="text-sm text-slate-600">{t.explain}</p>

                {link?.shared && (
                  <div className="space-y-2">
                    <label htmlFor={`${titleId}-url`} className="block text-sm font-medium text-slate-700">
                      {t.linkLabel}
                    </label>
                    <div className="flex gap-2">
                      <input
                        id={`${titleId}-url`}
                        ref={inputRef}
                        readOnly
                        value={absolute}
                        onFocus={(e) => e.currentTarget.select()}
                        className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 text-sm text-slate-800"
                      />
                      <Button onClick={copy} disabled={busy}>
                        {t.copy}
                      </Button>
                    </div>
                    <p className="text-xs text-slate-500">{t.sharedSince(sharedSince)}</p>
                  </div>
                )}
              </>
            )}

            {notice && (
              <p role="status" className="text-sm text-emerald-700">
                {notice}
              </p>
            )}
            {phase === "error" && error && (
              <p role="alert" className="text-sm text-red-700">
                {t.errors[error]}
              </p>
            )}

            {confirmStop && link?.shared && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{t.stopConfirm}</div>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              {phase === "error" && failedAction === "load" && (
                <Button variant="secondary" onClick={retry}>
                  {t.retry}
                </Button>
              )}
              {link?.shared && !confirmStop && (
                <Button variant="secondary" onClick={() => setConfirmStop(true)} disabled={busy}>
                  {t.stop}
                </Button>
              )}
              {link?.shared && confirmStop && (
                <>
                  <Button variant="secondary" onClick={() => setConfirmStop(false)} disabled={busy}>
                    {t.cancel}
                  </Button>
                  <Button onClick={() => run("revoke")} disabled={busy}>
                    {t.stopYes}
                  </Button>
                </>
              )}
              {link && !link.shared && phase !== "loading" && (
                <>
                  <Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>
                    {t.cancel}
                  </Button>
                  <Button onClick={() => run("create")} disabled={busy}>
                    {t.create}
                  </Button>
                </>
              )}
              {(link?.shared || !link) && (
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  {t.close}
                </Button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  );
}
