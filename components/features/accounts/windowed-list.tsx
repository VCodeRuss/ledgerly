"use client";
import { useRef, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";

export function WindowedList<T>({ items, render, itemKey, label }: { items: T[]; render: (item: T) => ReactNode; itemKey: (item: T) => string; label: string }) {
  if (items.length <= 200) return <div className="divide-y divide-border">{items.map(item => <div key={itemKey(item)}>{render(item)}</div>)}</div>;
  return <VirtualRows items={items} render={render} itemKey={itemKey} label={label}/>;
}
function VirtualRows<T>({ items, render, itemKey, label }: { items: T[]; render: (item: T) => ReactNode; itemKey: (item: T) => string; label: string }) {
  const parent = useRef<HTMLDivElement>(null);
  // TanStack Virtual is intentionally used in this isolated component; its measured rows are not memoized by the React compiler.
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtual = useVirtualizer({ count: items.length, getScrollElement: () => parent.current, estimateSize: () => 72, overscan: 8, getItemKey: i => itemKey(items[i]) });
  return <div ref={parent} role="region" aria-label={label} tabIndex={0} className="max-h-[65dvh] overflow-y-auto rounded-md focus-visible:outline-ring" onKeyDown={e => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Home") { e.preventDefault(); virtual.scrollToIndex(0); }
    if (e.key === "End") { e.preventDefault(); virtual.scrollToIndex(items.length - 1); }
  }}><div role="list" className="relative w-full" style={{ height: virtual.getTotalSize() }}>{virtual.getVirtualItems().map(row => <div role="listitem" aria-posinset={row.index + 1} aria-setsize={items.length} data-index={row.index} ref={virtual.measureElement} key={row.key} className="absolute left-0 top-0 w-full border-b border-border" style={{ transform: `translateY(${row.start}px)` }}>{render(items[row.index])}</div>)}</div></div>;
}
