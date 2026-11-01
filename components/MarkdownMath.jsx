import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

const plugins = { remark: [remarkMath], rehype: [[rehypeKatex, { throwOnError: false, strict: false }]] };

export default function MarkdownMath({ children, className = "" }) {
  return (
    <div className={`math ${className}`}>
      <ReactMarkdown remarkPlugins={plugins.remark} rehypePlugins={plugins.rehype}>
        {children || ""}
      </ReactMarkdown>
    </div>
  );
}

/** Inline LaTeX (e.g. an OCR'd answer) rendered as maths. */
export function InlineMath({ latex }) {
  const clean = String(latex || "").replace(/\$/g, "").trim();
  return clean ? <MarkdownMath className="math--inline">{`$${clean}$`}</MarkdownMath> : null;
}
