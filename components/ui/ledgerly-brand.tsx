export function LedgerlyMark({ className }: { className?: string }) {
  return <svg aria-hidden="true" focusable="false" className={className} viewBox="0 0 45 44" width="26" height="26" fill="currentColor">
    <path d="M0 0H19L45 14H26Z" />
    <path d="M0 15H19L45 29H26Z" opacity=".75" />
    <path d="M0 30H19L45 44H26Z" opacity=".5" />
  </svg>;
}

export function LedgerlyWordmark() {
  return <span className="ledgerly-wordmark">Ledgerly</span>;
}
