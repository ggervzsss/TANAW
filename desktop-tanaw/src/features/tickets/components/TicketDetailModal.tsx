import { type FormEvent, useEffect, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ImageIcon, MessageSquare, Paperclip, RotateCcw, Send, X } from "lucide-react";
import { ModalPortal } from "../../../components/ModalPortal";
import { Button, initialsOf, Skeleton, Textarea, useDialogFocus, useSuccessFlash } from "../../../ui-kit";
import { notifyError, notifySuccess } from "../../toasts/services/toast-service";
import type { SystemTimeFormat } from "../../../utils/date-time";
import { canReopenSupportTicket, canReplyToSupportTicket, reopenSupportTicket, replyToSupportTicket, type SupportTicketAttachment, type SupportTicketDetail } from "../services/tickets";
import { useTicketAttachmentImageUrl } from "../hooks/useTicketAttachmentImageUrl";
import { TicketStatusBadge } from "./TicketPresentation";
import { formatFileSize, formatTicketTime, getTicketRequestError } from "../utils/ticket-presentation";

type TicketDetailModalProps = {
  error: string;
  isLoading: boolean;
  onClose: () => void;
  onPreviewPhoto: (photo: SupportTicketAttachment) => void;
  onTicketUpdated: (ticket: SupportTicketDetail) => void;
  ticket: SupportTicketDetail | null;
  timeFormat: SystemTimeFormat;
  /** True while a photo preview sits on top, so Escape closes only the preview. */
  covered?: boolean;
};

export function TicketDetailModal({ covered = false, error, isLoading, onClose, onPreviewPhoto, onTicketUpdated, ticket, timeFormat }: TicketDetailModalProps) {
  const panelRef = useRef<HTMLElement>(null);
  // Paused, not disabled, under the photo preview: disabling would run the cleanup and move focus
  // behind this dialog, so the preview could not return focus to the photo that opened it.
  useDialogFocus(panelRef, onClose, true, undefined, covered);
  const [reply, setReply] = useState("");
  const [replyError, setReplyError] = useState("");
  const [isReplying, setIsReplying] = useState(false);
  // The Send button shows a check for a moment once TANAW has the reply (never before).
  const [replySent, flashReplySent] = useSuccessFlash();
  const [isReopening, setIsReopening] = useState(false);
  const conversationRef = useRef<HTMLDivElement>(null);
  const latestMessageId = ticket?.messages[ticket.messages.length - 1]?.id;
  const previousMessageIdRef = useRef<string | undefined>(latestMessageId);
  const isNearConversationBottomRef = useRef(true);
  const [hasNewMessage, setHasNewMessage] = useState(false);

  useEffect(() => {
    const conversation = conversationRef.current;
    if (!conversation || !latestMessageId || latestMessageId === previousMessageIdRef.current) return;
    previousMessageIdRef.current = latestMessageId;
    if (isNearConversationBottomRef.current) {
      conversation.scrollTo({
        top: conversation.scrollHeight,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
      setHasNewMessage(false);
    } else {
      setHasNewMessage(true);
    }
  }, [latestMessageId]);

  const scrollToLatestMessage = () => {
    const conversation = conversationRef.current;
    if (!conversation) return;
    conversation.scrollTo({
      top: conversation.scrollHeight,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    isNearConversationBottomRef.current = true;
    setHasNewMessage(false);
  };

  async function handleReopen() {
    if (!ticket || !canReopenSupportTicket(ticket)) return;
    setIsReopening(true);
    try {
      const updatedTicket = await reopenSupportTicket(ticket.id);
      onTicketUpdated(updatedTicket);
      notifySuccess(`${updatedTicket.code} is open again.`);
    } catch (requestError) {
      notifyError(getTicketRequestError(requestError, "Unable to reopen the request."));
    } finally {
      setIsReopening(false);
    }
  }

  async function handleReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = reply.trim();
    if (!ticket || !canReplyToSupportTicket(ticket)) return;
    if (!message) {
      setReplyError("Write a message before sending your reply.");
      return;
    }
    setIsReplying(true);
    setReplyError("");
    try {
      const updatedTicket = await replyToSupportTicket(ticket.id, message);
      onTicketUpdated(updatedTicket);
      setReply("");
      flashReplySent();
      notifySuccess(`Reply added to ${updatedTicket.code}.`);
    } catch (requestError) {
      const messageText = getTicketRequestError(requestError, "Unable to send the reply.");
      setReplyError(messageText);
      notifyError(messageText);
    } finally {
      setIsReplying(false);
    }
  }

  const canReply = ticket ? canReplyToSupportTicket(ticket) : false;
  const conversation = ticket ? ticket.messages.filter((message) => message.kind !== "status") : [];

  return (
    <ModalPortal>
      <div className="tanaw-backdrop-enter fixed inset-0 z-1100 flex items-center justify-center overflow-y-auto bg-[rgb(3_20_12/0.6)] p-4 backdrop-blur-[6px]" onPointerDown={onClose}>
        <section
          role="dialog"
          aria-modal="true"
          aria-label={ticket?.title ?? "Request details"}
          ref={panelRef}
          tabIndex={-1}
          data-ticket-detail
          className="tanaw-dialog-enter relative my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-280 flex-col overflow-hidden rounded-tanaw-xl border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) shadow-tanaw-raised outline-none"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div aria-hidden="true" data-dialog-accent="thread" className="h-1 shrink-0 bg-(image:--tanaw-metric-thread)" />
          <header className="relative shrink-0 border-b border-(--tanaw-border-soft) bg-[linear-gradient(180deg,var(--tanaw-selected-bg),transparent_85%)] px-7 pt-5 pb-5 max-sm:px-5">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <p className="font-mono text-xs font-semibold tracking-[0.12em] text-(--tanaw-gold-ink) uppercase">{ticket?.code ?? "Request"}</p>
                  {ticket && !isLoading && <TicketStatusBadge status={ticket.status} />}
                </div>
                <h2 className="mt-1.5 font-display text-(length:--tanaw-fs-heading-lg) leading-tight font-bold tracking-[-0.01em] text-balance wrap-break-word text-(--tanaw-text)">{ticket?.title ?? "Request details"}</h2>
                {ticket && !isLoading && (
                  <p className="mt-1.5 text-(length:--tanaw-fs-meta) text-(--tanaw-text-muted)">
                    {ticket.group} <span aria-hidden="true">·</span> Sent {formatTicketTime(ticket.createdAt, timeFormat)}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close request details"
                onClick={onClose}
                className="-mt-0.5 -mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-(--tanaw-text-muted) transition-[background-color,color,scale] duration-150 ease-tanaw-out hover:bg-(--tanaw-control-hover) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-(--tanaw-press-scale) motion-reduce:transition-none"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </header>

          {isLoading && (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <TicketDetailSkeleton />
            </div>
          )}

          {!isLoading && error && (
            <div className="min-h-0 flex-1 overflow-y-auto px-7 py-6 max-sm:px-5">
              <div role="alert" className="tanaw-enter flex items-start gap-2.5 rounded-tanaw-md border border-(--tanaw-danger-line) bg-(--tanaw-danger-surface) px-4 py-3 text-sm font-semibold text-(--tanaw-danger-text)">
                <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                {error}
              </div>
            </div>
          )}

          {!isLoading && !error && ticket && (
            <div className="grid min-h-0 flex-1 overflow-y-auto lg:h-[min(42rem,calc(100dvh-12rem))] lg:grid-cols-[minmax(0,1fr)_minmax(22rem,27rem)] lg:overflow-hidden">
              <div className="tanaw-stagger min-w-0 space-y-7 px-7 py-6 max-sm:px-5 lg:overflow-y-auto">
                <section aria-labelledby="ticket-request-heading">
                  <h3 id="ticket-request-heading" className="text-(length:--tanaw-fs-caption) font-semibold tracking-label text-(--tanaw-text-muted) uppercase">
                    Request
                  </h3>
                  <p className="mt-2 max-w-[62ch] text-(length:--tanaw-fs-lead) leading-relaxed wrap-break-word whitespace-pre-line text-(--tanaw-text)">{ticket.description}</p>
                </section>

                <section aria-labelledby="ticket-details-heading">
                  <h3 id="ticket-details-heading" className="text-(length:--tanaw-fs-caption) font-semibold tracking-label text-(--tanaw-text-muted) uppercase">
                    Details
                  </h3>
                  <dl className="mt-2 border-t border-(--tanaw-border-soft)">
                    <DetailRow label="Enterprise" value={ticket.enterpriseName ?? ticket.requesterName} />
                    <DetailRow label="Enterprise ID" value={ticket.enterpriseId ?? "Not linked"} mono />
                    <DetailRow label="Group" value={ticket.group} />
                    <DetailRow label="Sent" value={formatTicketTime(ticket.createdAt, timeFormat)} />
                    {ticket.affectedArea ? <DetailRow label="Affected area" value={ticket.affectedArea} /> : null}
                    {ticket.camera ? <DetailRow label="Camera" value={ticket.camera} /> : null}
                  </dl>
                </section>

                <section aria-labelledby="ticket-photos-heading">
                  <div className="flex items-center justify-between gap-3">
                    <h3 id="ticket-photos-heading" className="flex items-center gap-2 text-(length:--tanaw-fs-caption) font-semibold tracking-label text-(--tanaw-text-muted) uppercase">
                      <Paperclip size={14} className="text-(--tanaw-accent-ink)" aria-hidden="true" />
                      Photos
                    </h3>
                    <span className="text-(length:--tanaw-fs-caption) font-semibold text-(--tanaw-text-muted) tabular-nums">{ticket.attachments.length} attached</span>
                  </div>
                  {ticket.attachments.length > 0 ? (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {ticket.attachments.map((attachment, index) => (
                        <button
                          key={attachment.id ?? `${attachment.fileName}-${index}`}
                          type="button"
                          onClick={() => onPreviewPhoto(attachment)}
                          className="flex items-center gap-3 rounded-tanaw-md p-2 text-left transition-[background-color,scale] duration-150 ease-tanaw-out hover:bg-(--tanaw-control-hover) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-[0.99]"
                        >
                          <TicketAttachmentImage attachment={attachment} alt="" className="h-14 w-14 shrink-0 rounded-tanaw-sm object-cover ring-1 ring-(--tanaw-border-soft)" />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-(--tanaw-text)">{attachment.fileName}</span>
                            <span className="mt-0.5 block text-xs text-(--tanaw-text-muted)">{formatFileSize(attachment.sizeBytes)}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 flex items-center gap-3 rounded-tanaw-md bg-(--tanaw-surface-inset) px-4 py-3.5 text-sm text-(--tanaw-text-muted)">
                      <ImageIcon size={18} className="shrink-0 opacity-70" aria-hidden="true" />
                      No photos were attached to this request.
                    </p>
                  )}
                </section>
              </div>

              <section aria-labelledby="ticket-conversation-heading" className="flex min-h-0 min-w-0 flex-col border-(--tanaw-border-soft) bg-(--tanaw-surface-inset) max-lg:border-t lg:border-l">
                <div className="flex shrink-0 items-center justify-between gap-3 px-6 pt-5 pb-3 max-sm:px-5">
                  <h3 id="ticket-conversation-heading" className="flex items-center gap-2 text-(length:--tanaw-fs-lead) font-[650] text-(--tanaw-text)">
                    <MessageSquare size={17} className="text-(--tanaw-accent-ink)" aria-hidden="true" />
                    Conversation
                  </h3>
                  <span className="text-(length:--tanaw-fs-caption) font-semibold text-(--tanaw-text-muted) tabular-nums">
                    {conversation.length + 1} {conversation.length === 0 ? "message" : "messages"}
                  </span>
                </div>
                <div
                  ref={conversationRef}
                  aria-live="polite"
                  className="min-h-40 flex-1 space-y-4 overflow-y-auto px-6 pt-1 pb-4 scrollbar-gutter-stable max-sm:px-5 max-lg:max-h-[40dvh]"
                  onScroll={(event) => {
                    const element = event.currentTarget;
                    isNearConversationBottomRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
                    if (isNearConversationBottomRef.current) setHasNewMessage(false);
                  }}
                >
                  <ConversationItem authorName={ticket.requesterName} authorRole="enterprise" createdAt={ticket.createdAt} message={ticket.description} timeFormat={timeFormat} />
                  {conversation.map((message) => (
                    <ConversationItem
                      key={message.id}
                      authorName={message.authorName}
                      authorRole={message.authorRole}
                      createdAt={message.createdAt}
                      message={message.message}
                      timeFormat={timeFormat}
                    />
                  ))}
                </div>
                {hasNewMessage ? (
                  <div className="shrink-0 px-6 pb-2 max-sm:px-5">
                    <button
                      type="button"
                      onClick={scrollToLatestMessage}
                      className="tanaw-enter w-full rounded-full border border-(--tanaw-success-line) bg-(--tanaw-success-surface) px-3 py-2 text-[0.8125rem] font-semibold text-(--tanaw-success-text) transition-[background-color,scale] duration-150 hover:bg-(--tanaw-interactive-active-bg) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-(--tanaw-press-scale)"
                    >
                      New message
                    </button>
                  </div>
                ) : null}
                <div className="shrink-0 border-t border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) px-6 py-4 max-sm:px-5">
                  {!canReply ? (
                    <div className="space-y-3">
                      <p className="flex items-start gap-2.5 text-sm leading-relaxed text-(--tanaw-text-secondary)">
                        <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-(--tanaw-accent-ink)" aria-hidden="true" />
                        {canReopenSupportTicket(ticket) ? "This request is resolved, so the conversation is closed. Reopen it if the problem came back." : `This request is ${ticket.status.toLowerCase()}. The conversation is closed.`}
                      </p>
                      {canReopenSupportTicket(ticket) && (
                        <Button variant="secondary" fullWidth loading={isReopening} leadingIcon={<RotateCcw size={15} aria-hidden="true" />} onClick={() => void handleReopen()}>
                          Reopen request
                        </Button>
                      )}
                    </div>
                  ) : (
                    <form className="space-y-2.5" onSubmit={handleReply}>
                      <label className="block">
                        <span className="mb-1.5 block text-sm font-semibold text-(--tanaw-text)">Reply in TANAW</span>
                        <Textarea
                          value={reply}
                          rows={3}
                          maxLength={2000}
                          onChange={(event) => {
                            setReply(event.target.value);
                            if (replyError) setReplyError("");
                          }}
                          className="min-h-22 resize-none text-sm"
                          placeholder="Add information or respond to IT"
                        />
                      </label>
                      {replyError ? <p role="alert" className="text-[0.8125rem] font-semibold text-(--tanaw-error)">{replyError}</p> : null}
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-(--tanaw-text-muted) tabular-nums">{reply.length.toLocaleString()} / 2,000</span>
                        <Button type="submit" loading={isReplying} succeeded={replySent} leadingIcon={<Send size={15} aria-hidden="true" />}>
                          {isReplying ? "Sending…" : replySent ? "Sent" : "Send reply"}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              </section>
            </div>
          )}
        </section>
      </div>
    </ModalPortal>
  );
}

export function PhotoPreviewModal({ onClose, photo }: { onClose: () => void; photo: SupportTicketAttachment }) {
  const panelRef = useRef<HTMLElement>(null);
  useDialogFocus(panelRef, onClose);
  return (
    <ModalPortal>
      <div className="tanaw-backdrop-enter fixed inset-0 z-1200 flex items-center justify-center overflow-y-auto bg-[rgb(3_20_12/0.66)] p-4 backdrop-blur-[6px]" onPointerDown={onClose}>
        <section
          role="dialog"
          aria-modal="true"
          aria-label={photo.fileName}
          ref={panelRef}
          tabIndex={-1}
          className="tanaw-dialog-enter my-auto max-h-[calc(100dvh-2rem)] w-full max-w-4xl overflow-hidden rounded-tanaw-xl border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised) shadow-tanaw-raised outline-none"
          onPointerDown={(event) => event.stopPropagation()}
        >
          <div aria-hidden="true" className="h-1 bg-(image:--tanaw-metric-thread)" />
          <header className="relative flex items-start justify-between gap-4 border-b border-(--tanaw-border-soft) px-6 pt-5 pb-4">
            <div className="min-w-0">
              <p className="mb-1 font-mono text-xs font-semibold tracking-[0.12em] text-(--tanaw-gold-ink) uppercase">Ticket Photo</p>
              <h3 className="truncate font-display text-xl leading-tight font-bold text-(--tanaw-text)">{photo.fileName}</h3>
            </div>
            <button
              type="button"
              aria-label="Close photo preview"
              onClick={onClose}
              className="-mr-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-(--tanaw-text-muted) transition-[background-color,color,translate,scale] duration-150 ease-tanaw-out hover:bg-(--tanaw-control-hover) hover:text-(--tanaw-text) focus-visible:outline-2 focus-visible:outline-(--tanaw-focus-ring) active:scale-95 motion-reduce:transition-none"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>
          <div className="max-h-[calc(100dvh-8.5rem)] overflow-y-auto bg-(--tanaw-surface-raised) p-5">
            <div className="rounded-tanaw-lg border border-(--tanaw-border-soft) bg-(--tanaw-surface-inset) p-3">
              <TicketAttachmentImage attachment={photo} alt={photo.fileName} className="max-h-[70vh] min-h-72 w-full rounded-tanaw-md object-contain" showError />
            </div>
          </div>
        </section>
      </div>
    </ModalPortal>
  );
}

function TicketAttachmentImage({ alt, attachment, className, showError = false }: { alt: string; attachment: SupportTicketAttachment; className: string; showError?: boolean }) {
  const { error, imageUrl, isLoading } = useTicketAttachmentImageUrl(attachment);

  if (!error && (isLoading || !imageUrl)) return <Skeleton className={className} label="Loading image" />;

  if (error || !imageUrl) {
    return (
      <div
        className={`${className} flex items-center justify-center border border-dashed border-(--tanaw-control-border) bg-(--tanaw-surface-inset) text-center text-(--tanaw-text-muted)`}
      >
        <span className="flex max-w-full flex-col items-center gap-2 px-3">
          <ImageIcon size={showError ? 30 : 18} aria-hidden="true" />
          {showError && <span className="text-sm font-semibold">{error}</span>}
        </span>
      </div>
    );
  }

  return <img src={imageUrl} alt={alt} className={`tanaw-enter ${className}`} />;
}

function DetailRow({ label, mono = false, value }: { label: string; mono?: boolean; value: string }) {
  return (
    <div className="grid grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)] gap-4 border-b border-(--tanaw-border-soft) py-3 max-sm:grid-cols-1 max-sm:gap-0.5">
      <dt className="text-sm text-(--tanaw-text-muted)">{label}</dt>
      <dd className={`text-sm font-semibold wrap-anywhere text-(--tanaw-text) ${mono ? "font-mono text-[0.8125rem] font-medium" : ""}`}>{value}</dd>
    </div>
  );
}

function ConversationItem({ authorName, authorRole, createdAt, message, timeFormat }: { authorName: string; authorRole: string; createdAt: string; message: string; timeFormat: SystemTimeFormat }) {
  const isEnterprise = authorRole === "enterprise";
  return (
    <article className="flex gap-3">
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[0.75rem] font-bold ${
          isEnterprise ? "bg-(--tanaw-selected-bg) text-(--tanaw-accent-ink) ring-1 ring-(--tanaw-success-line)" : "bg-(--tanaw-info-bg) text-(--tanaw-info-text) ring-1 ring-(--tanaw-info-line)"
        }`}
      >
        {initialsOf(authorName)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <p className="text-[0.8125rem] font-semibold text-(--tanaw-text)">{authorName}</p>
          <p className="text-xs text-(--tanaw-text-muted)">
            {authorRoleLabel(authorRole)} <span aria-hidden="true">·</span> {formatTicketTime(createdAt, timeFormat)}
          </p>
        </div>
        <p
          className={`mt-1.5 rounded-tanaw-md rounded-tl-sm px-3.5 py-2.5 text-sm leading-relaxed wrap-break-word whitespace-pre-line text-(--tanaw-text-secondary) shadow-tanaw-resting ${
            isEnterprise ? "bg-(--tanaw-surface-raised) ring-1 ring-(--tanaw-border-soft)" : "bg-(--tanaw-information-surface) ring-1 ring-(--tanaw-info-line)"
          }`}
        >
          {message}
        </p>
      </div>
    </article>
  );
}

function authorRoleLabel(role: string) {
  if (role === "it") return "IT Personnel";
  if (role === "admin") return "Admin";
  if (role === "staff") return "Staff";
  if (role === "enterprise") return "Enterprise";
  return role;
}

/** The request in outline while its latest replies load: summary, detail rows and conversation. */
function TicketDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading the request" className="tanaw-skeleton-screen grid lg:grid-cols-[minmax(0,1fr)_minmax(22rem,27rem)]">
      <div className="space-y-7 px-7 py-6 max-sm:px-5">
        <div className="space-y-3">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
        <div>
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="flex gap-4 border-b border-(--tanaw-border-soft) py-3.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3.5 w-40" />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-4 border-(--tanaw-border-soft) bg-(--tanaw-surface-inset) px-6 py-5 max-lg:border-t lg:border-l">
        <Skeleton className="h-5 w-36" />
        {[88, 70, 80].map((width, index) => (
          <div key={index} className="flex gap-3">
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-10" style={{ width: `${width}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
