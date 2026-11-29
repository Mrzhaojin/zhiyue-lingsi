import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** AI 消息统一按 Markdown 渲染；不启用 raw HTML，避免 XSS。 */
export function MarkdownMessage({ content }: { content: string }) {
  return (
    <div className="ai-markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noreferrer noopener">
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}