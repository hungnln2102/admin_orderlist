import { useState } from "react";
import type { Editor } from "@tiptap/react";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Columns3,
  Eraser,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  LayoutTemplate,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Unlink,
  type LucideIcon,
} from "lucide-react";
import { CustomSelect } from "@/shared/components";
import {
  EDITORIAL_HIGHLIGHTS,
  EDITORIAL_TEMPLATES,
  EDITORIAL_TEXT_COLORS,
} from "../editorialContent";

const HEADINGS = [
  { value: "p", label: "Đoạn văn (Body)" },
  { value: "2", label: "Tiêu đề H2" },
  { value: "3", label: "Tiêu đề H3" },
  { value: "4", label: "Tiêu đề H4" },
];

interface Tool {
  label: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
}

interface Props {
  editor: Editor;
  readOnly: boolean;
  htmlMode: boolean;
  onToggleHtmlMode: () => void;
  onLink: () => void;
  onImage: () => void;
}

export function DescriptionToolbar({
  editor,
  readOnly,
  htmlMode,
  onToggleHtmlMode,
  onLink,
  onImage,
}: Props) {
  const [showTemplates, setShowTemplates] = useState(false);
  const chain = () => editor.chain().focus();
  const inTable = !htmlMode && editor.isActive("table");
  const isDisabled = readOnly || htmlMode;

  const renderIconTools = (items: Tool[]) =>
    items.map(({ label, icon: Icon, active, disabled, run }) => (
      <button
        key={label}
        type="button"
        title={label}
        aria-label={label}
        aria-pressed={active}
        disabled={isDisabled || disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={run}
        className="h-7 min-w-[28px] px-1.5 rounded-lg inline-flex items-center justify-center text-slate-300 border border-transparent hover:bg-sky-500/15 hover:border-sky-400/25 hover:text-white aria-pressed:bg-sky-500/22 aria-pressed:border-sky-400/45 aria-pressed:text-sky-100 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
      >
        <Icon aria-hidden="true" className="w-3.5 h-3.5" />
      </button>
    ));

  return (
    <div
      className="rounded-2xl border border-sky-400/20 bg-gradient-to-b from-[#0d172b] to-[#091120] p-2.5 space-y-2"
      aria-label="Thanh công cụ soạn thảo"
      role="group"
    >
      {/* FULL-WIDTH MICROSOFT WORD STYLE RIBBON */}
      <div className="flex items-stretch gap-0 overflow-x-auto custom-scrollbar pb-0.5">
        {/* GROUP 1: PHÔNG CHỮ (FONT) */}
        <div className="flex flex-col justify-between pr-3 border-r border-slate-700/60 shrink-0">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5">
              <div className="w-36 shrink-0">
                <CustomSelect
                  size="sm"
                  accent="cyan"
                  ariaLabel="Kiểu đoạn văn"
                  value={String(editor.getAttributes("heading").level ?? "p")}
                  options={HEADINGS}
                  disabled={isDisabled}
                  onChange={(value) => {
                    if (value === "p") chain().setParagraph().run();
                    else chain().setHeading({ level: Number(value) as 2 | 3 | 4 }).run();
                  }}
                />
              </div>
              <div className="w-28 shrink-0">
                <CustomSelect
                  size="sm"
                  accent="cyan"
                  ariaLabel="Màu chữ"
                  placeholder="Màu chữ"
                  value={editor.getAttributes("textStyle").color ?? ""}
                  options={[
                    { value: "", label: "Màu mặc định" },
                    ...EDITORIAL_TEXT_COLORS,
                  ]}
                  disabled={isDisabled}
                  onChange={(value) =>
                    value ? chain().setColor(value).run() : chain().unsetColor().run()
                  }
                />
              </div>
              <div className="w-28 shrink-0">
                <CustomSelect
                  size="sm"
                  accent="cyan"
                  ariaLabel="Tô nền chữ"
                  placeholder="Highlight"
                  value={editor.getAttributes("highlight").color ?? ""}
                  options={[
                    { value: "", label: "Bỏ tô nền" },
                    ...EDITORIAL_HIGHLIGHTS,
                  ]}
                  disabled={isDisabled}
                  onChange={(value) =>
                    value
                      ? chain().setHighlight({ color: value }).run()
                      : chain().unsetHighlight().run()
                  }
                />
              </div>
            </div>

            <div className="flex items-center gap-0.5">
              {renderIconTools([
                {
                  label: "In đậm (Ctrl+B)",
                  icon: Bold,
                  active: editor.isActive("bold"),
                  run: () => chain().toggleBold().run(),
                },
                {
                  label: "In nghiêng (Ctrl+I)",
                  icon: Italic,
                  active: editor.isActive("italic"),
                  run: () => chain().toggleItalic().run(),
                },
                {
                  label: "Gạch chân (Ctrl+U)",
                  icon: Underline,
                  active: editor.isActive("underline"),
                  run: () => chain().toggleUnderline().run(),
                },
                {
                  label: "Gạch ngang",
                  icon: Strikethrough,
                  active: editor.isActive("strike"),
                  run: () => chain().toggleStrike().run(),
                },
                {
                  label: "Xóa định dạng",
                  icon: Eraser,
                  run: () =>
                    chain().unsetAllMarks().unsetTextAlign().clearNodes().run(),
                },
              ])}
              <span className="w-px h-4 bg-slate-700/70 mx-1" aria-hidden="true" />
              {renderIconTools([
                {
                  label: "Hoàn tác (Ctrl+Z)",
                  icon: Undo2,
                  disabled: !editor.can().undo(),
                  run: () => chain().undo().run(),
                },
                {
                  label: "Làm lại (Ctrl+Y)",
                  icon: Redo2,
                  disabled: !editor.can().redo(),
                  run: () => chain().redo().run(),
                },
              ])}
            </div>
          </div>
          <span className="mt-1.5 text-center text-[10px] font-semibold tracking-wide text-slate-500 select-none">
            Phông chữ (Font)
          </span>
        </div>

        {/* GROUP 2: ĐOẠN VĂN (PARAGRAPH) */}
        <div className="flex flex-col justify-between px-3 border-r border-slate-700/60 shrink-0">
          <div className="space-y-1.5">
            <div className="flex items-center gap-0.5">
              {renderIconTools([
                {
                  label: "Danh sách gạch đầu dòng",
                  icon: List,
                  active: editor.isActive("bulletList"),
                  run: () => chain().toggleBulletList().run(),
                },
                {
                  label: "Danh sách đánh số",
                  icon: ListOrdered,
                  active: editor.isActive("orderedList"),
                  run: () => chain().toggleOrderedList().run(),
                },
                {
                  label: "Giảm cấp danh sách",
                  icon: IndentDecrease,
                  disabled: !editor.can().liftListItem("listItem"),
                  run: () => chain().liftListItem("listItem").run(),
                },
                {
                  label: "Tăng cấp danh sách",
                  icon: IndentIncrease,
                  disabled: !editor.can().sinkListItem("listItem"),
                  run: () => chain().sinkListItem("listItem").run(),
                },
              ])}
              <span className="w-px h-4 bg-slate-700/70 mx-1" aria-hidden="true" />
              {renderIconTools([
                {
                  label: "Trích dẫn",
                  icon: Quote,
                  active: editor.isActive("blockquote"),
                  run: () => chain().toggleBlockquote().run(),
                },
                {
                  label: "Đường kẻ ngang",
                  icon: Minus,
                  run: () => chain().setHorizontalRule().run(),
                },
              ])}
            </div>

            <div className="flex items-center gap-0.5">
              {renderIconTools([
                {
                  label: "Căn trái",
                  icon: AlignLeft,
                  active: editor.isActive({ textAlign: "left" }),
                  run: () => chain().setTextAlign("left").run(),
                },
                {
                  label: "Căn giữa",
                  icon: AlignCenter,
                  active: editor.isActive({ textAlign: "center" }),
                  run: () => chain().setTextAlign("center").run(),
                },
                {
                  label: "Căn phải",
                  icon: AlignRight,
                  active: editor.isActive({ textAlign: "right" }),
                  run: () => chain().setTextAlign("right").run(),
                },
                {
                  label: "Căn đều 2 bên",
                  icon: AlignJustify,
                  active: editor.isActive({ textAlign: "justify" }),
                  run: () => chain().setTextAlign("justify").run(),
                },
              ])}
              <span className="w-px h-4 bg-slate-700/70 mx-1" aria-hidden="true" />
              {renderIconTools([
                {
                  label: "Bỏ liên kết",
                  icon: Unlink,
                  disabled: !editor.isActive("link"),
                  run: () => chain().extendMarkRange("link").unsetLink().run(),
                },
              ])}
            </div>
          </div>
          <span className="mt-1.5 text-center text-[10px] font-semibold tracking-wide text-slate-500 select-none">
            Đoạn văn (Paragraph)
          </span>
        </div>

        {/* GROUP 3: CHÈN & CÔNG CỤ (INSERT — BIG STACKED WORD BUTTONS) */}
        <div className="flex flex-col justify-between pl-3 shrink-0">
          <div className="flex items-stretch gap-1">
            <button
              type="button"
              disabled={isDisabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onImage}
              title="Chọn ảnh từ Storage R2 hoặc tải ảnh mới lên R2"
              className="min-w-[56px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 border border-transparent hover:bg-sky-500/15 hover:border-sky-400/30 text-slate-200 hover:text-white disabled:opacity-35 transition cursor-pointer"
            >
              <ImagePlus className="w-5 h-5 text-sky-400" />
              <span className="text-[11px] font-semibold leading-none">Ảnh R2</span>
            </button>

            <button
              type="button"
              disabled={isDisabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={onLink}
              title={editor.isActive("link") ? "Sửa liên kết" : "Chèn liên kết"}
              className={`min-w-[54px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 border transition cursor-pointer disabled:opacity-35 ${
                !htmlMode && editor.isActive("link")
                  ? "bg-sky-500/20 border-sky-400/45 text-sky-100"
                  : "border-transparent hover:bg-sky-500/15 hover:border-sky-400/30 text-slate-200 hover:text-white"
              }`}
            >
              <Link2 className="w-5 h-5 text-slate-200" />
              <span className="text-[11px] font-semibold leading-none">Link</span>
            </button>

            <button
              type="button"
              disabled={isDisabled || inTable}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                chain()
                  .insertTable({ rows: 2, cols: 2, withHeaderRow: true })
                  .run()
              }
              title="Chèn bảng so sánh"
              className="min-w-[54px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 border border-transparent hover:bg-sky-500/15 hover:border-sky-400/30 text-slate-200 hover:text-white disabled:opacity-35 transition cursor-pointer"
            >
              <Table2 className="w-5 h-5 text-emerald-400" />
              <span className="text-[11px] font-semibold leading-none">Bảng</span>
            </button>

            <button
              type="button"
              disabled={readOnly}
              onClick={onToggleHtmlMode}
              aria-pressed={htmlMode}
              title="Chuyển chế độ sửa trực tiếp mã HTML"
              className={`min-w-[60px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 border transition cursor-pointer disabled:opacity-35 ${
                htmlMode
                  ? "bg-sky-500/24 border-sky-400/55 text-white"
                  : "border-transparent hover:bg-sky-500/15 hover:border-sky-400/30 text-slate-200 hover:text-white"
              }`}
            >
              <Code2 className="w-5 h-5 text-violet-400" />
              <span className="text-[11px] font-semibold leading-none">Mã HTML</span>
            </button>

            <button
              type="button"
              disabled={isDisabled}
              onClick={() => setShowTemplates((v) => !v)}
              aria-pressed={showTemplates}
              title="Chèn nhanh khung mẫu nội dung"
              className={`min-w-[60px] px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 border transition cursor-pointer disabled:opacity-35 ${
                showTemplates
                  ? "bg-amber-500/18 border-amber-400/45 text-amber-100"
                  : "border-transparent hover:bg-sky-500/15 hover:border-sky-400/30 text-slate-200 hover:text-white"
              }`}
            >
              <LayoutTemplate className="w-5 h-5 text-amber-300" />
              <span className="text-[11px] font-semibold leading-none">Mẫu sẵn</span>
            </button>
          </div>
          <span className="mt-1.5 text-center text-[10px] font-semibold tracking-wide text-slate-500 select-none">
            Chèn &amp; Công cụ (Insert)
          </span>
        </div>
      </div>

      {/* TEMPLATE QUICK BAR */}
      {showTemplates && !isDisabled && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-white/[0.07]">
          <span className="text-[11px] font-semibold text-amber-300 mr-1">
            Chèn mẫu nhanh:
          </span>
          {EDITORIAL_TEMPLATES.map((tpl) => (
            <button
              key={tpl.value}
              type="button"
              onClick={() => {
                chain().insertContent(tpl.html).run();
                setShowTemplates(false);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#0B1324] border border-sky-400/20 hover:border-sky-400/45 text-xs font-medium text-slate-200 hover:text-white transition cursor-pointer"
            >
              + {tpl.label}
            </button>
          ))}
        </div>
      )}

      {/* CONTEXTUAL TABLE EDITING BAR */}
      {inTable && (
        <div
          role="group"
          aria-label="Chỉnh sửa bảng"
          className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.07] pt-2"
        >
          <span className="mr-1 text-xs font-semibold text-emerald-300">
            Công cụ bảng:
          </span>
          {renderIconTools([
            {
              label: "Thêm hàng bên dưới",
              icon: Rows3,
              disabled: !editor.can().addRowAfter(),
              run: () => chain().addRowAfter().run(),
            },
            {
              label: "Thêm cột bên phải",
              icon: Columns3,
              disabled: !editor.can().addColumnAfter(),
              run: () => chain().addColumnAfter().run(),
            },
          ])}
          <button
            type="button"
            disabled={isDisabled || !editor.can().deleteRow()}
            className="rounded-lg bg-[#0B1324] border border-white/10 px-2.5 py-1 text-xs text-slate-200 hover:text-white disabled:opacity-40 cursor-pointer"
            onClick={() => chain().deleteRow().run()}
          >
            Xóa hàng
          </button>
          <button
            type="button"
            disabled={isDisabled || !editor.can().deleteColumn()}
            className="rounded-lg bg-[#0B1324] border border-white/10 px-2.5 py-1 text-xs text-slate-200 hover:text-white disabled:opacity-40 cursor-pointer"
            onClick={() => chain().deleteColumn().run()}
          >
            Xóa cột
          </button>
          {renderIconTools([
            {
              label: "Xóa bảng",
              icon: Trash2,
              disabled: !editor.can().deleteTable(),
              run: () => chain().deleteTable().run(),
            },
          ])}
        </div>
      )}
    </div>
  );
}
