import { useEffect, useMemo, useState, type ReactNode } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { sanitizeEditorialHtml } from "../editorialContent";
import { editorialExtensions, type EditorialImage } from "../editorialExtensions";
import { DescriptionImagePicker } from "./DescriptionImagePicker";
import { DescriptionLinkDialog } from "./DescriptionLinkDialog";
import { DescriptionToolbar } from "./DescriptionToolbar";

interface Props {
  initialHtml: string;
  readOnly: boolean;
  onChange: (html: string) => void;
  onCompositionChange: (composing: boolean) => void;
  sidePreview?: ReactNode;
}

type Dialog =
  | { type: "image"; attributes?: EditorialImage }
  | { type: "link"; href: string; title: string };

export function DescriptionRichEditor({
  initialHtml,
  readOnly,
  onChange,
  onCompositionChange,
  sidePreview,
}: Props) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [htmlMode, setHtmlMode] = useState(false);
  const [rawHtml, setRawHtml] = useState(initialHtml);
  const content = useMemo(() => sanitizeEditorialHtml(initialHtml), [initialHtml]);

  const editor = useEditor({
    extensions: editorialExtensions,
    content,
    editable: !readOnly,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: "editorial-prose editorial-input min-h-[460px]",
        role: "textbox",
        "aria-label": "Nội dung mô tả",
        "aria-placeholder": "Nhập nội dung mô tả…",
        "aria-multiline": "true",
      },
      transformPastedHTML: (html) => sanitizeEditorialHtml(html),
      handleDOMEvents: {
        compositionstart: () => {
          onCompositionChange(true);
          return false;
        },
        compositionend: () => {
          onCompositionChange(false);
          return false;
        },
      },
    },
    onUpdate: ({ editor: current }) => {
      const next = current.isEmpty ? "" : current.getHTML();
      onChange(next);
    },
  });

  useEffect(() => {
    editor?.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  if (!editor) return null;

  const closeDialog = () => {
    setDialog(null);
    editor.commands.focus();
  };

  const handleToggleHtmlMode = () => {
    if (!htmlMode) {
      setRawHtml(editor.isEmpty ? "" : editor.getHTML());
      setHtmlMode(true);
    } else {
      const sanitized = sanitizeEditorialHtml(rawHtml);
      editor.commands.setContent(sanitized, { emitUpdate: false });
      onChange(sanitized);
      setHtmlMode(false);
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      {/* FULL-WIDTH WORD-STYLE RIBBON */}
      <DescriptionToolbar
        editor={editor}
        readOnly={readOnly}
        htmlMode={htmlMode}
        onToggleHtmlMode={handleToggleHtmlMode}
        onLink={() => {
          const { href, title } = editor.getAttributes("link");
          setDialog({ type: "link", href: href ?? "", title: title ?? "" });
        }}
        onImage={() =>
          setDialog({
            type: "image",
            attributes: editor.isActive("editorialFigure")
              ? (editor.getAttributes("editorialFigure") as EditorialImage)
              : undefined,
          })
        }
      />

      {/* 50/50 SPLIT SCREEN: LEFT EDITOR + RIGHT LIVE PREVIEW */}
      <div className={sidePreview ? "grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch" : ""}>
        <div className="sub-block-3d rounded-2xl overflow-hidden flex flex-col min-w-0">
          <div className="px-4 py-2.5 border-b border-sky-400/12 bg-[#091120] flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
              {htmlMode ? "Chế độ sửa Mã HTML" : "Màn viết nội dung"}
            </span>
            <span className="text-[11px] text-slate-500">
              Gõ trực tiếp để xem cập nhật bên phải
            </span>
          </div>

          {htmlMode ? (
            <textarea
              value={rawHtml}
              readOnly={readOnly}
              onChange={(e) => {
                const next = e.target.value;
                setRawHtml(next);
                onChange(sanitizeEditorialHtml(next));
              }}
              spellCheck={false}
              aria-label="Mã HTML mô tả"
              className="flex-1 min-h-[460px] w-full bg-[#060c18] p-4 font-mono text-xs text-sky-200 leading-relaxed focus:outline-none resize-y"
            />
          ) : (
            <div
              className={`flex-1 bg-[#080f1d] ${
                editor.isEmpty && !readOnly ? "editorial-empty" : ""
              }`}
            >
              <EditorContent editor={editor} />
            </div>
          )}
        </div>

        {sidePreview}
      </div>

      {dialog?.type === "image" && (
        <DescriptionImagePicker
          initialImage={dialog.attributes}
          onClose={closeDialog}
          onInsert={(image) => {
            setDialog(null);
            const chain = editor.chain().focus();
            if (dialog.attributes) {
              chain.updateAttributes("editorialFigure", image).run();
            } else {
              chain.insertContent({ type: "editorialFigure", attrs: image }).run();
            }
          }}
        />
      )}

      {dialog?.type === "link" && (
        <DescriptionLinkDialog
          initialHref={dialog.href}
          initialTitle={dialog.title}
          onClose={closeDialog}
          onSubmit={(href, title) => {
            setDialog(null);
            const chain = editor.chain().focus().extendMarkRange("link");
            if (editor.state.selection.empty && !dialog.href) {
              chain
                .insertContent({
                  type: "text",
                  text: href,
                  marks: [{ type: "link", attrs: { href, title } }],
                })
                .run();
            } else {
              chain.setMark("link", { href, title }).run();
            }
          }}
        />
      )}
    </div>
  );
}
