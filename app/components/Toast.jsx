"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, Sparkles, Activity } from "lucide-react";

const ICONS = {
  success: <CheckCircle2 className="w-5 h-5 text-success" />,
  error: <XCircle className="w-5 h-5 text-danger" />,
  habit: <Sparkles className="w-5 h-5 text-accent" />,
  workout: <Activity className="w-5 h-5 text-accent" />,
  product: <Sparkles className="w-5 h-5 text-accent" />
};

export default function Toast({ id, type = "success", title, message, duration = 4000, onClose }) {
  const [isClosing, setIsClosing] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsClosing(true);
      setTimeout(() => onClose(id), 300);
    }, duration);
    return () => clearTimeout(timer);
  }, [duration, id, onClose]);

  const handleClose = () => {
    setIsClosing(true);
    setTimeout(() => onClose(id), 300);
  };

  return (
    <div
      className={`motion-reduce:!animate-none motion-reduce:transition-none pointer-events-auto w-full max-w-sm overflow-hidden rounded-[1.25rem] bg-surface border border-line shadow-[0_12px_32px_-8px_rgb(var(--tk-ink-rgb)/0.2)] transition-colors duration-300
      ${isClosing ? 'opacity-0 translate-y-4 scale-95' : 'opacity-100 translate-y-0 scale-100'}`}
      style={{
        animation: !isClosing ? 'slideInUp 0.4s cubic-bezier(0.34,1.56,0.64,1) forwards' : 'none'
      }}
    >
      <div className="p-4">
        <div className="flex items-start gap-3">
          <div className="flex-shrink-0 mt-0.5 w-8 h-8 rounded-full bg-accent-soft flex items-center justify-center -ml-0.5">
            {ICONS[type] || ICONS.success}
          </div>
          <div className="ml-1 w-0 flex-1 pt-0.5">
            {title && <p className="text-sm font-medium text-primary">{title}</p>}
            {message && <p className="mt-1 text-xs text-muted">{message}</p>}
          </div>
          <div className="ml-4 flex flex-shrink-0">
            <button
              type="button"
              className="inline-flex items-center justify-center w-9 h-9 -m-2 rounded-full bg-transparent text-muted hover:text-primary focus:outline-none focus:ring-2 focus:ring-accent focus:ring-offset-2"
              onClick={handleClose}
            >
              <span className="sr-only">Close</span>
              <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          </div>
        </div>
      </div>
      <div className="h-1 bg-line w-full">
        <div
          className="toast-bar h-full bg-accent/40"
          style={{
            animation: `shrink ${duration}ms linear forwards`
          }}
        />
      </div>
      <style jsx>{`
        @media (prefers-reduced-motion: reduce) { .toast-bar { animation: none !important; } }
        @keyframes slideInUp {
          from { opacity: 0; transform: translateY(1rem) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes shrink {
          from { width: 100%; }
          to { width: 0%; }
        }
      `}</style>
    </div>
  );
}
