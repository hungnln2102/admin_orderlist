import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  History,
  Monitor,
  PencilLine,
  Save,
  Smartphone,
} from "lucide-react";
import {
  BaseModal,
  CopyButton,
  CustomSelect,
  SegmentedControl,
  TabSwitcher,
  type TabSwitcherItem,
} from "@/shared/components";
import { useNotification } from "@/shared/context/NotificationContext";
import { formatDateDisplay } from "@/shared/utils/format";
import {
  EDITORIAL_ACTION_LABEL,
  EDITORIAL_STATUS_LABEL,
  editorialPlainText,
  sanitizeEditorialHtml,
} from "../editorialContent";
import { useEditorialWorkspace } from "../hooks/useEditorialWorkspace";
import type { WebsiteVariant } from "../types";
import { VariantThumbnail } from "./VariantThumbnail";
import "./editorial.css";

const DescriptionRichEditor = lazy(() =>
  import("./DescriptionRichEditor").then((module) => ({
    default: module.DescriptionRichEditor,
  }))
);

type WorkspaceTab = "edit" | "history";

function ContentPreviewPaper({
  html,
  mobile = false,
}: {
  html: string;
  mobile?: boolean;
}) {
  const clean = useMemo(() => sanitizeEditorialHtml(html, true), [html]);
  return (
    <div
      className={`rounded-xl bg-slate-50 p-5 text-slate-900 sm:p-6 min-h-[430px] border border-slate-300/60 transition-all ${
        mobile ? "mx-auto w-full max-w-[390px] shadow-xl" : "w-full"
      }`}
    >
      {clean.trim() ? (
        <article
          className="editorial-prose"
          onClick={(event) => {
            if ((event.target as Element).closest("a")) event.preventDefault();
          }}
          dangerouslySetInnerHTML={{ __html: clean }}
        />
      ) : (
        <p className="text-sm text-slate-500 italic">
          Chưa có nội dung — bắt đầu gõ ở màn bên trái để xem trước trực tiếp.
        </p>
      )}
    </div>
  );
}

interface Props {
  variant: WebsiteVariant;
  onExit: () => void;
}

export function VariantEditorialWorkspace({ variant, onExit }: Props) {
  const [discard, setDiscard] = useState<{
    message: string;
    confirm: () => void;
  } | null>(null);
  const {
    data,
    html,
    setHtml,
    editorKey,
    loading,
    busy,
    pending,
    composing,
    setComposing,
    error,
    conflict,
    dirty,
    save,
    act,
    reload,
  } = useEditorialWorkspace(variant.id, discard !== null);

  const notify = useNotification();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [tab, setTab] = useState<WorkspaceTab>("edit");
  const [previewWidth, setPreviewWidth] = useState<"desktop" | "mobile">("desktop");
  const [previewSource, setPreviewSource] = useState<"draft" | "published">("draft");
  const [selectedRevision, setSelectedRevision] = useState<number | null>(null);

  const revision =
    data?.history.find(({ id }) => id === selectedRevision) ?? data?.history[0];
  const variantName = variant.san_pham || variant.package_product;
  const words = useMemo(
    () => editorialPlainText(html).split(/\s+/).filter(Boolean).length,
    [html]
  );
  const inReview = data?.draft.status === "in_review";
  const savingDisabled = !dirty || busy || conflict || loading || inReview || composing;
  const actionsDisabled = dirty || busy || conflict || loading || composing;
  const contentExists = words > 0 || /<img\b/i.test(html);

  const workspaceTabs: ReadonlyArray<TabSwitcherItem<WorkspaceTab>> = [
    {
      key: "edit",
      label: "Soạn thảo & Xem trước",
      shortLabel: "Soạn thảo",
      icon: PencilLine,
      accent: "sky",
    },
    {
      key: "history",
      label: `Lịch sử (${data?.history.length ?? 0})`,
      shortLabel: "Lịch sử",
      icon: History,
      accent: "purple",
    },
  ];

  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  const confirmDiscard = (message: string, onConfirm: () => void) => {
    if (!dirty) {
      onConfirm();
      return;
    }
    setDiscard({ message, confirm: onConfirm });
  };

  const requestChanges = () => {
    notify.prompt({
      title: "Yêu cầu chỉnh sửa",
      message:
        "Ghi rõ nội dung cần thay đổi để người soạn có thể cập nhật bản nháp.",
      confirmText: "Gửi yêu cầu",
      onConfirm: (value) => {
        if (!value.trim()) {
          notify.error("Vui lòng nhập nội dung cần chỉnh sửa.");
          return;
        }
        act("request_changes", "Đã gửi yêu cầu chỉnh sửa.", {
          note: value.trim(),
        });
      },
    });
  };

  const submitForReview = () => {
    const submit = () => act("submit", "Đã gửi bản nháp để duyệt.");
    if (contentExists) {
      submit();
      return;
    }
    notify.confirm({
      title: "Gửi duyệt mô tả trống",
      message:
        "Khi bản nháp trống được xuất bản, website sẽ gỡ nội dung mô tả hiện tại.",
      confirmText: "Gửi duyệt",
      onConfirm: submit,
    });
  };

  const livePreviewHtml =
    previewSource === "published" && data?.published ? data.published.html : html;

  return (
    <section className="space-y-4 pb-6" aria-label="Soạn mô tả biến thể">
      {/* TOP NAV BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            confirmDiscard("Quay về danh sách sẽ bỏ thay đổi chưa lưu.", onExit)
          }
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.045] hover:bg-white/[0.09] border border-sky-400/20 text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer disabled:opacity-40"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Danh sách biến thể</span>
        </button>

        <TabSwitcher tabs={workspaceTabs} activeTab={tab} onChange={setTab} />
      </div>

      {/* VARIANT HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-sky-400/15">
        <div className="flex items-center gap-3 min-w-0">
          <VariantThumbnail src={variant.image_url} alt="" size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                ref={titleRef}
                tabIndex={-1}
                className="text-lg sm:text-xl font-bold text-white outline-none tracking-tight"
              >
                {variantName}
              </h2>
              {data && (
                <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-200">
                  {EDITORIAL_STATUS_LABEL[data.draft.status]} · v{data.draft.version}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {variant.package_product !== variantName
                ? `${variant.package_product} · `
                : ""}
              Chia 2 màn song song — vừa viết bên trái, vừa xem trước trực tiếp hiển thị website bên phải
            </p>
          </div>
        </div>
      </header>

      {loading && (
        <p role="status" className="text-sm text-slate-400 py-8 text-center">
          Đang tải nội dung biên tập…
        </p>
      )}

      {error && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-rose-200">
          <p role="alert" className="grow text-xs sm:text-sm">
            {error}
          </p>
          {conflict && (
            <CopyButton
              text={html}
              label="Sao chép HTML"
              title="Sao chép nội dung đang soạn"
            />
          )}
          {(conflict || !data) && (
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                confirmDiscard(
                  "Tải lại bản mới sẽ bỏ thay đổi chưa lưu.",
                  reload
                )
              }
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
            >
              Tải lại
            </button>
          )}
        </div>
      )}

      {data && (
        <>
          {data.draft.note && (
            <div className="sub-block-3d rounded-2xl border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-100">
              <span className="font-bold text-amber-300">Ghi chú duyệt: </span>
              <span className="whitespace-pre-wrap break-words">
                {data.draft.note}
              </span>
            </div>
          )}

          {/* TAB 1: FULL-WIDTH RIBBON + ALWAYS-ON 2-PANE SPLIT SCREEN */}
          <div className={tab !== "edit" ? "hidden" : "outer-shell-3d rounded-3xl p-4 sm:p-5"}>
            <Suspense
              fallback={
                <p role="status" className="p-6 text-sm text-slate-400 text-center">
                  Đang tải vùng soạn thảo…
                </p>
              }
            >
              <DescriptionRichEditor
                key={editorKey}
                initialHtml={data.draft.html}
                onChange={setHtml}
                onCompositionChange={setComposing}
                readOnly={Boolean(inReview || pending === "action" || loading)}
                sidePreview={
                  <div className="sub-block-3d rounded-2xl overflow-hidden flex flex-col min-w-0">
                    <div className="px-3.5 py-2 border-b border-sky-400/12 bg-[#091120] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                          Màn xem trước trực tiếp
                        </span>
                        {data.published && (
                          <SegmentedControl
                            value={previewSource}
                            onChange={setPreviewSource}
                            options={[
                              { value: "draft", label: "Đang soạn", accent: "sky" },
                              { value: "published", label: "Bản công bố", accent: "emerald" },
                            ]}
                          />
                        )}
                      </div>

                      <div className="inline-flex items-center gap-1 rounded-xl border border-sky-400/15 bg-[#070C17] p-0.5">
                        <button
                          type="button"
                          onClick={() => setPreviewWidth("desktop")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                            previewWidth === "desktop"
                              ? "bg-sky-500/20 text-sky-100"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          <span>Desktop</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewWidth("mobile")}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                            previewWidth === "mobile"
                              ? "bg-sky-500/20 text-sky-100"
                              : "text-slate-400 hover:text-white"
                          }`}
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Mobile</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-4 bg-[#080f1d] flex-1 overflow-y-auto custom-scrollbar">
                      <ContentPreviewPaper
                        html={livePreviewHtml}
                        mobile={previewWidth === "mobile"}
                      />
                    </div>
                  </div>
                }
              />
            </Suspense>
          </div>

          {/* TAB 2: HISTORY */}
          {tab === "history" && (
            <div className="outer-shell-3d rounded-3xl p-4 sm:p-5 space-y-4">
              {revision ? (
                <>
                  <div className="sub-block-3d rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <CustomSelect
                      className="w-full sm:max-w-lg"
                      accent="cyan"
                      size="sm"
                      ariaLabel="Phiên bản nội dung"
                      value={String(revision.id)}
                      options={data.history.map((entry) => ({
                        value: String(entry.id),
                        label: `${EDITORIAL_ACTION_LABEL[entry.action] ?? "Cập nhật"} · ${formatDateDisplay(entry.createdAt)}${
                          entry.actor ? ` · ${entry.actor}` : ""
                        }`,
                      }))}
                      onChange={(value) => setSelectedRevision(Number(value))}
                    />

                    <button
                      type="button"
                      disabled={actionsDisabled}
                      onClick={() =>
                        notify.confirm({
                          title: "Khôi phục nội dung",
                          message:
                            "Phiên bản đã chọn sẽ trở thành bản nháp mới. Bản đang công bố tiếp tục hiển thị trên website.",
                          confirmText: "Khôi phục bản nháp",
                          onConfirm: () => {
                            act("restore", "Đã khôi phục nội dung vào bản nháp.", {
                              revisionId: revision.id,
                            });
                            setTab("edit");
                          },
                        })
                      }
                      className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-xs font-semibold text-sky-200 transition cursor-pointer disabled:opacity-40"
                    >
                      Khôi phục vào bản nháp
                    </button>
                  </div>

                  {revision.note && (
                    <p className="whitespace-pre-wrap break-words text-xs text-slate-300 px-1">
                      {revision.note}
                    </p>
                  )}

                  <ContentPreviewPaper html={revision.html} />
                </>
              ) : (
                <p className="text-sm text-slate-400 py-8 text-center">
                  Chưa có phiên bản đã lưu.
                </p>
              )}
            </div>
          )}

          {/* FLOATING STICKY FOOTER BAR (G1) */}
          <footer className="sticky bottom-3 z-20 outer-shell-3d rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-300" role="status">
              <span
                className={`w-2 h-2 rounded-full ${
                  dirty ? "bg-amber-400 animate-pulse" : "bg-emerald-400"
                }`}
              />
              <span className="tabular-nums">
                {pending === "save"
                  ? "Đang lưu bản nháp…"
                  : busy
                    ? "Đang cập nhật…"
                    : dirty
                      ? "Có thay đổi chưa lưu"
                      : `Phiên bản ${data.draft.version}`}
                {" · "}
                <strong>{words}</strong> từ
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!inReview && (
                <>
                  <button
                    type="button"
                    disabled={savingDisabled}
                    onClick={() => save()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-sky-400/25 text-xs font-semibold text-slate-100 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Lưu nháp</span>
                  </button>
                  {data.draft.status !== "published" && (
                    <button
                      type="button"
                      disabled={actionsDisabled || (!contentExists && !data.published)}
                      onClick={submitForReview}
                      className="btn-3d-primary px-4 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      Gửi duyệt
                    </button>
                  )}
                </>
              )}

              {inReview && data.canPublish && (
                <>
                  <button
                    type="button"
                    disabled={actionsDisabled}
                    onClick={requestChanges}
                    className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-semibold text-amber-200 transition cursor-pointer disabled:opacity-40"
                  >
                    Yêu cầu chỉnh sửa
                  </button>
                  <button
                    type="button"
                    disabled={actionsDisabled}
                    onClick={() =>
                      notify.confirm({
                        title: "Xuất bản mô tả",
                        message:
                          "Nội dung đã duyệt sẽ thay thế mô tả đang hiển thị trên website.",
                        confirmText: "Xuất bản",
                        onConfirm: () => act("publish", "Đã xuất bản mô tả."),
                      })
                    }
                    className="btn-3d-primary px-5 py-2 rounded-xl text-xs cursor-pointer disabled:opacity-40"
                  >
                    Xuất bản
                  </button>
                </>
              )}
            </div>
          </footer>
        </>
      )}

      {discard && (
        <BaseModal
          isOpen
          size="md"
          title="Nội dung chưa lưu"
          onClose={() => setDiscard(null)}
          footer={
            <>
              <button
                type="button"
                autoFocus
                onClick={() => setDiscard(null)}
                className="px-4 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Tiếp tục soạn
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscard(null);
                  discard.confirm();
                }}
                className="btn-3d-primary px-4 py-2 rounded-xl text-xs cursor-pointer"
              >
                Bỏ thay đổi
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-200">{discard.message}</p>
        </BaseModal>
      )}
    </section>
  );
}
