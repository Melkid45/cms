"use client";

import CodeMirror from "@uiw/react-codemirror";
import { acceptCompletion } from "@codemirror/autocomplete";
import { indentWithTab } from "@codemirror/commands";
import { sass } from "@codemirror/lang-sass";
import { indentUnit } from "@codemirror/language";
import { Prec } from "@codemirror/state";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";

const extensions = [
  sass(),
  indentUnit.of("    "),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({ "aria-label": "SCSS source" }),
  Prec.highest(
    keymap.of([
      { key: "Tab", run: acceptCompletion },
      indentWithTab,
    ]),
  ),
  EditorView.theme({
    "&": { fontSize: "13px" },
    ".cm-scroller": { lineHeight: "1.6" },
    ".cm-content, .cm-gutter": { paddingBlock: "8px" },
    ".cm-tooltip-autocomplete > ul": { maxWidth: "min(360px, 75vw)" },
  }),
];

export default function ScssEditor({
  value,
  readOnly,
  onChange,
  onSave,
}: {
  value: string;
  readOnly: boolean;
  onChange: (value: string) => void;
  onSave: () => void;
}) {
  return (
    <CodeMirror
      className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg focus-within:ring-2 focus-within:ring-blue-500"
      height="100%"
      value={value}
      theme={oneDark}
      extensions={extensions}
      readOnly={readOnly}
      onChange={onChange}
      onKeyDown={(event) => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          onSave();
        }
      }}
    />
  );
}
