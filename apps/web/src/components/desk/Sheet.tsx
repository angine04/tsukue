import { motion } from "framer-motion";
import { useLayoutEffect, useRef } from "react";

interface SheetProps {
  /**
   * Trusted build-time HTML: a post's rendered MDX, or this site's own About
   * sheet. Never user input.
   */
  html: string;
  /** Accessible name for the dialog — the article's title, or "About". */
  label: string;
  /** Label for the control that dismisses the sheet. */
  backLabel: string;
  /**
   * Shared-layout identity, so the sheet appears to be the card that opened
   * it. Omitted when there is no such card: the About sheet is reached by
   * navigating, and nothing on the desk morphs into it.
   */
  layoutId?: string;
  /**
   * Presented rather than animated. Set for a sheet a URL asked for, where
   * there was no click to answer: morphing out of a card on page load draws
   * attention to an interaction the reader never made, and the sheet has to
   * appear identical to the server-rendered one it replaces.
   */
  instant?: boolean;
  /**
   * Rendered after the injected article — the comments, which belong to the
   * article but are not part of it. Absent for the About sheet.
   */
  children?: React.ReactNode;
  onClose: () => void;
  onRestoreFocus: () => void;
}

/**
 * A sheet of paper lifted off the desk: the article a card expands into, and
 * the About page. One component because they are one surface — the overlay,
 * the paper, the scroll lock and the focus handling are the same in both, and
 * second copies of them would drift apart.
 *
 * When it is the card's own box, the shared `layoutId` reveals it from there,
 * so no scale is applied here — a scale on top of the layout projection is
 * applied twice and reads as a bounce at the edges.
 */
export default function Sheet({
  html,
  label,
  backLabel,
  layoutId,
  instant = false,
  children,
  onClose,
  onRestoreFocus,
}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Fading the modal itself would hide the new paper after its card unmounts.
  const fade = {
    initial: instant ? false : { opacity: 0 },
    animate: { opacity: 1 },
    exit: instant ? undefined : { opacity: 0 },
    transition: { duration: 0.2 },
  } as const;

  // The native modal keeps background controls inert and contains focus,
  // including controls that arrive later in the injected content or an iframe.
  // Keep it modal through the exit animation, not just until mode becomes desk.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    dialog.showModal();

    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      // Shared-layout cards remount on close, so the original anchor may no
      // longer exist. Restore focus after React has committed its replacement.
      queueMicrotask(onRestoreFocus);
    };
  }, [onRestoreFocus]);

  return (
    <motion.dialog
      ref={dialogRef}
      layoutRoot
      className="article-sheet-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onClick={onClose}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <motion.div
        className="article-sheet-backdrop"
        aria-hidden="true"
        {...fade}
      />
      <motion.article
        layoutId={instant ? undefined : layoutId}
        {...(layoutId ? {} : fade)}
        className="sheet-surface article-sheet"
        style={{ rotate: 0, opacity: 1 }}
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="sheet-back" onClick={onClose}>
          ← {backLabel}
        </button>
        <div
          className="sheet-body"
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {children}
      </motion.article>
    </motion.dialog>
  );
}
