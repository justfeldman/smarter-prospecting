"use client";

import { Bell as BellIcon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadNotices, markNoticesSeen } from "@/app/notice-actions";
import { quietButton } from "@/components/ui";
import { type Centre, NOTICE_KEYS, type Notice, NOTICES } from "./notices";

const LOOK_EVERY = 30_000;
const TOAST = 10_000;
/** Sent by whatever has just logged something, so that the bell need not wait. */
export const LOGGED = "prospect-map-logged";

const sentence = ({ company, kind }: Notice) =>
  `${company} ${NOTICES[kind].says}`;
const moment = (at: string) =>
  new Date(at).toLocaleString("en-CA", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
/** "unsupported" also where the browser does not let this page ask. */
const popUps = () =>
  "Notification" in window ? Notification.permission : "unsupported";

/** The bell in the corner. It counts what companies answered and opens the Notification Centre. */
export function Bell() {
  const pathname = usePathname();
  const isHidden = pathname === "/sign-in" || pathname.startsWith("/join/");
  const dialog = useRef<HTMLDialogElement>(null);
  /** The newest notice we knew of. Null until the first look: what is there already is no news. */
  const newest = useRef<string | null>(null);
  const [centre, setCentre] = useState<Centre | null>(null);
  /** What was seen when it was opened, so that the new ones stay marked while it is open. */
  const [seenBefore, setSeenBefore] = useState("");
  const [toast, setToast] = useState<Notice | null>(null);
  const [permission, setPermission] = useState("unsupported");

  const look = useCallback(async () => {
    const next = await loadNotices().catch(() => null);
    if (!next) return;
    const [latest] = next.notices;
    if (newest.current !== null && latest && latest.at > newest.current) {
      setToast(latest);
      if (popUps() === "granted" && document.hidden)
        // Some phones have the word but refuse the thing.
        try {
          new Notification(sentence(latest), { body: latest.text });
        } catch {}
    }
    newest.current = latest?.at ?? "";
    setCentre(next);
  }, []);
  useEffect(() => {
    if (isHidden) return;
    const first = setTimeout(look);
    const timer = setInterval(look, LOOK_EVERY);
    window.addEventListener(LOGGED, look);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener(LOGGED, look);
    };
  }, [look, isHidden, pathname]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST);
    return () => clearTimeout(timer);
  }, [toast]);

  if (isHidden) return null;
  const unseen = centre?.unseen ?? 0;
  const close = () => dialog.current?.close();
  const open = () => {
    setToast(null);
    setPermission(popUps());
    setSeenBefore(centre?.seenAt ?? "");
    dialog.current?.showModal();
    const [latest] = centre?.notices ?? [];
    if (!latest || !unseen) return;
    setCentre({ ...centre!, unseen: 0, seenAt: latest.at });
    void markNoticesSeen(latest.at).catch(() => {});
  };
  const isNew = ({ at }: Notice) => at > seenBefore;
  return (
    <div className="print:hidden">
      <button
        type="button"
        aria-label={`Notifications, ${unseen} new`}
        aria-haspopup="dialog"
        onClick={open}
        className="fixed right-3 top-3 z-20 grid size-10 place-items-center rounded-full border border-line bg-surface hover:bg-subtle"
      >
        <BellIcon aria-hidden className="size-[18px]" />
        {unseen > 0 && (
          <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-negative px-1 text-center text-xs font-semibold leading-5 tabular-nums text-white">
            {unseen > 99 ? "99+" : unseen}
          </span>
        )}
      </button>
      <div role="status">
        {toast && (
          <button
            type="button"
            onClick={open}
            className="fixed right-3 top-15 z-20 w-72 rounded-md border border-line bg-surface px-4 py-3 text-left"
          >
            <span className="font-semibold">{sentence(toast)}</span>
            {toast.text && (
              <span className="line-clamp-2 text-muted">{toast.text}</span>
            )}
          </button>
        )}
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="notices-title"
        // A click beside the panel lands on the dialog itself.
        onClick={(event) => event.target === event.currentTarget && close()}
        className="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-full max-w-md border-l border-line bg-surface text-ink backdrop:bg-ink/40"
      >
        <div className="grid min-h-full content-start gap-6 p-4">
          <header className="flex items-center justify-between">
            <h2 id="notices-title" className="text-lg font-semibold">
              Notifications
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="grid size-10 place-items-center rounded-md hover:bg-subtle"
            >
              <X aria-hidden className="size-[18px]" />
            </button>
          </header>
          {centre && (
            <>
              <section>
                <h3 className="font-semibold">Last 7 days</h3>
                <dl className="mt-2 grid grid-cols-4 gap-2">
                  {NOTICE_KEYS.map((kind) => (
                    <div key={kind} className="flex flex-col-reverse">
                      <dt className="text-muted">{NOTICES[kind].tally}</dt>
                      <dd className="text-xl font-semibold tabular-nums">
                        {centre.week[kind]}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 tabular-nums text-muted">
                  {centre.contacted
                    ? `${centre.answered} of ${centre.contacted} businesses we contacted have answered so far.`
                    : "Nobody has been contacted yet."}
                </p>
              </section>
              {centre.waiting.length > 0 && (
                <section>
                  <h3 className="font-semibold">
                    Waiting for our answer ({centre.waiting.length})
                  </h3>
                  <Rows notices={centre.waiting} onOpen={close} />
                </section>
              )}
              <section>
                <h3 className="font-semibold">Everything they did</h3>
                {centre.notices.length ? (
                  <Rows notices={centre.notices} isNew={isNew} onOpen={close} />
                ) : (
                  <p className="text-muted">
                    No answers yet. Replies, meetings, new clients and refusals
                    appear here.
                  </p>
                )}
              </section>
              {permission === "default" && (
                <button
                  type="button"
                  className={quietButton}
                  onClick={async () =>
                    setPermission(await Notification.requestPermission())
                  }
                >
                  Show pop-ups on this computer
                </button>
              )}
            </>
          )}
        </div>
      </dialog>
    </div>
  );
}

function Rows({
  notices,
  isNew,
  onOpen,
}: {
  notices: Notice[];
  isNew?: (notice: Notice) => boolean;
  onOpen: () => void;
}) {
  return (
    <ul className="mt-1 divide-y divide-line">
      {notices.map((notice) => (
        <li key={notice.companyId + notice.at}>
          <Link
            href={`/companies/${notice.companyId}`}
            onClick={onOpen}
            className="block py-2.5 hover:bg-subtle"
          >
            <span className="font-medium">{sentence(notice)}</span>
            {isNew?.(notice) && (
              <span className="ml-2 font-semibold text-negative">New</span>
            )}
            {notice.text && (
              <span className="line-clamp-3 break-words">{notice.text}</span>
            )}
            <span className="block text-muted">
              {[moment(notice.at), notice.by].filter(Boolean).join(", ")}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
