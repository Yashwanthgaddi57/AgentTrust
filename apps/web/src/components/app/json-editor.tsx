"use client";

import dynamic from "next/dynamic";
import { useTheme } from "next-themes";

const Editor = dynamic(() => import("@monaco-editor/react").then((mod) => mod.default), {
  ssr: false,
  loading: () => (
    <div className="flex h-[260px] items-center justify-center rounded-md border bg-muted/40 text-[11px] text-muted-foreground">
      Loading editor…
    </div>
  ),
});

export function JsonEditor({
  value,
  onChange,
  height = 260,
  readOnly = false,
}: {
  value: string;
  onChange?: (value: string) => void;
  height?: number;
  readOnly?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  return (
    <div className="overflow-hidden rounded-md border">
      <Editor
        height={height}
        language="json"
        value={value}
        onChange={(next) => onChange?.(next ?? "")}
        theme={resolvedTheme === "light" ? "light" : "vs-dark"}
        options={{
          minimap: { enabled: false },
          fontSize: 12,
          lineNumbers: "on",
          scrollBeyondLastLine: false,
          wordWrap: "on",
          automaticLayout: true,
          readOnly,
          padding: { top: 8, bottom: 8 },
          tabSize: 2,
          renderLineHighlight: "none",
        }}
      />
    </div>
  );
}
