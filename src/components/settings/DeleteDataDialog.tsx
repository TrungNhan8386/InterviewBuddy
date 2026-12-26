"use client";

import { useEffect, useId, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import { DeleteDataError, deleteMyData, type DeleteResult } from "@/lib/settings/delete-client";

// UC-17 Delete personal data (Nhân, SCRUM-279), as in Use-Case Specification v1.4:
// the "Delete my data" button opens a confirmation that lists what will be deleted, says that
// share links stop working and that it cannot be undone, and enables the confirm button only
// when "DELETE" is typed (AF4). Cancel closes it and deletes nothing (AF1). A failure keeps the
// dialog open, never says the data was deleted, and offers "Try again" (AF2). The data is
// deleted by DELETE /api/settings/data in one database transaction.

const WORD = "DELETE";

const DELETED = [
  "Nội dung CV, mô tả công việc (JD) và kết quả phân tích CV–JD",
  "Các phiên phỏng vấn, câu trả lời và phản hồi",
  "Báo cáo, câu hỏi luyện tập, câu hỏi đã đánh dấu và kế hoạch luyện tập",
];

type Props = { onDeleted: (result: DeleteResult) => void };

export default function DeleteDataDialog({ onDeleted }: Props) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function show() {
    setText("");
    setError(null);
    setOpen(true);
  }

  function close() {
    if (!lock.current) setOpen(false);
  }

  async function confirm() {
    if (lock.current || text !== WORD) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await deleteMyData(text);
      lock.current = false;
      setOpen(false);
      onDeleted(result);
    } catch (e) {
      const status = e instanceof DeleteDataError ? e.status : 0;
      setError(
        status === 401
          ? "Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại rồi thử lại. Dữ liệu chưa được xóa."
          : "Chưa xóa được toàn bộ dữ liệu của bạn. Đừng xem như đã xóa xong: hãy thử lại.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Button onClick={show} className="bg-red-700 hover:bg-red-800" data-testid="settings-delete-open">
        Xóa dữ liệu của tôi
      </Button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        data-testid="delete-dialog"
        onCancel={(e) => {
          if (lock.current) e.preventDefault();
        }}
        onClose={() => setOpen(false)}
        className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-xl p-0 shadow-xl backdrop:bg-slate-900/50"
      >
        {open && (
          <form
            className="space-y-4 p-6"
            onSubmit={(e) => {
              e.preventDefault();
              void confirm();
            }}
          >
            <h2 id={titleId} className="text-lg font-semibold text-red-700">
              Xóa dữ liệu của bạn?
            </h2>
            <div className="space-y-2 text-sm text-slate-700">
              <p>Những dữ liệu sau sẽ bị xóa:</p>
              <ul className="list-disc space-y-1 pl-5">
                {DELETED.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p>Mọi link chia sẻ báo cáo sẽ ngừng hoạt động.</p>
              <p className="font-medium text-red-700">Thao tác này không thể hoàn tác. Tài khoản và hồ sơ vẫn được giữ lại.</p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${titleId}-word`} className="block text-sm font-medium text-slate-700">
                Nhập {WORD} để xác nhận
              </label>
              <input
                id={`${titleId}-word`}
                data-testid="delete-confirm-input"
                autoComplete="off"
                spellCheck={false}
                value={text}
                disabled={busy}
                onChange={(e) => setText(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            {busy && (
              <p role="status" className="text-sm text-slate-600">
                Đang xóa…
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={close} disabled={busy} data-testid="delete-cancel">
                Hủy
              </Button>
              <Button
                type="submit"
                disabled={busy || text !== WORD}
                className="bg-red-700 hover:bg-red-800"
                data-testid={error ? "delete-retry" : "delete-confirm"}
              >
                {error ? "Thử lại" : "Xóa vĩnh viễn"}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
