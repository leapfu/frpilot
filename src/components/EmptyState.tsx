import { Plus } from "lucide-react";
import type { ReactNode } from "react";

interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
  icon?: ReactNode;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondaryAction,
}: EmptyStateProps) {
  return (
    <div className="empty-state">
      <strong>{title}</strong>
      <p>{description}</p>
      <div className="hero-actions">
        <button className="primary-button" type="button" onClick={onAction}>
          <Plus size={16} />
          {actionLabel}
        </button>
        {secondaryLabel && onSecondaryAction && (
          <button
            className="secondary-button"
            type="button"
            onClick={onSecondaryAction}
          >
            {secondaryLabel}
          </button>
        )}
      </div>
    </div>
  );
}
