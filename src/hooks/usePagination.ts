/**
 * usePagination.ts
 * Client-side pagination hook for arrays.
 * 
 * This hook handles pagination on the frontend by slicing the full dataset.
 * Works immediately without backend changes - backend can ignore page params.
 * 
 * When backend adds pagination support later, the meta format is compatible,
 * so you can switch to server-side pagination without changing components.
 * 
 * Usage:
 *   const { currentItems, meta, goToPage, nextPage, prevPage } = 
 *     usePagination(allHomestays, 20);
 * 
 *   // Render only currentItems
 *   {currentItems.map((item, idx) => (
 *     <TableRow key={item.id} sn={meta.from + idx} {...item} />
 *   ))}
 * 
 *   <PaginationBar meta={meta} onPageChange={goToPage} />
 */

import { useState } from 'react';
import type { PaginationMeta } from '../../components/ui/PaginationBar';

export const usePagination = <T>(
  items: T[],
  itemsPerPage = 20
): {
  currentItems: T[];
  meta: PaginationMeta;
  setPage: (page: number) => void;
  nextPage: () => void;
  prevPage: () => void;
  goToPage: (page: number) => void;
} => {
  const [currentPage, setCurrentPage] = useState(1);

  const totalPages = Math.ceil(items.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentItems = items.slice(startIndex, endIndex);

  // Calculate meta (same format as backend will return)
  const meta: PaginationMeta = {
    total: items.length,
    page: currentPage,
    per_page: itemsPerPage,
    total_pages: totalPages,
    from: items.length > 0 ? startIndex + 1 : 0,
    to: Math.min(endIndex, items.length),
  };

  const goToPage = (page: number) => {
    const validPage = Math.max(1, Math.min(page, totalPages));
    setCurrentPage(validPage);
  };

  const nextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const prevPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  return {
    currentItems,
    meta,
    setPage: setCurrentPage,
    nextPage,
    prevPage,
    goToPage,
  };
};
