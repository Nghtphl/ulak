import type { ReactNode } from "react";

/** Paper receipt with zigzag edges. Only for result documents (ui-postmark-final §5.1); never wrap forms. */
export function Receipt({
  as: Tag = "div",
  className = "",
  children,
  ...rest
}: { as?: "div" | "section"; className?: string; children: ReactNode } & React.HTMLAttributes<HTMLElement>) {
  return (
    <Tag className={`receipt-wrap ${className}`} {...rest}>
      <div className="receipt">{children}</div>
    </Tag>
  );
}

export const Tear = () => <hr className="tear" />;
export const Rule = () => <hr className="rule" />;
