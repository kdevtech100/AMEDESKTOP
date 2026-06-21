/**
 * PaginationBar.tsx
 * Pagination controls with page numbers and navigation buttons.
 * 
 * Features:
 * - Shows "Showing X-Y of Z" info
 * - Previous/Next buttons
 * - Page number buttons with ellipsis for large page counts
 * - Active page highlighting
 * 
 * Usage:
 *   <PaginationBar
 *     meta={{
 *       total: 150,
 *       page: 3,
 *       per_page: 20,
 *       total_pages: 8,
 *       from: 41,
 *       to: 60,
 *     }}
 *     onPageChange={(page) => goToPage(page)}
 *   />
 */

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Colors } from '../../constants/Theme';
import { paginationStyles } from '../../styles/sharedStyles';

export interface PaginationMeta {
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
  from: number;
  to: number;
}

interface PaginationBarProps {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
}

export const PaginationBar = ({ meta, onPageChange }: PaginationBarProps) => {
  const { page, total_pages, from, to, total } = meta;

  // Generate page numbers to show (e.g., 1 ... 5 6 7 ... 20)
  const getPageNumbers = (): (number | string)[] => {
    const pages: (number | string)[] = [];
    const maxVisible = 7;

    if (total_pages <= maxVisible) {
      // Show all pages
      for (let i = 1; i <= total_pages; i++) {
        pages.push(i);
      }
    } else {
      // Show first, last, current, and neighbors
      pages.push(1);

      if (page > 3) {
        pages.push('...');
      }

      for (
        let i = Math.max(2, page - 1);
        i <= Math.min(total_pages - 1, page + 1);
        i++
      ) {
        pages.push(i);
      }

      if (page < total_pages - 2) {
        pages.push('...');
      }

      pages.push(total_pages);
    }

    return pages;
  };

  if (total === 0) {
    return null; // Don't show pagination if no items
  }

  return (
    <View style={paginationStyles.container}>
      {/* Info text */}
      <Text style={paginationStyles.info}>
        Showing {from}-{to} of {total}
      </Text>

      {/* Page controls */}
      <View style={paginationStyles.controls}>
        {/* Previous button */}
        <Pressable
          style={[paginationStyles.btn, page === 1 && paginationStyles.btnDisabled]}
          onPress={() => onPageChange(page - 1)}
          disabled={page === 1}
        >
          <Ionicons
            name="chevron-back"
            size={16}
            color={page === 1 ? Colors.grayLight : Colors.dark}
          />
        </Pressable>

        {/* Page numbers */}
        {getPageNumbers().map((p, idx) =>
          p === '...' ? (
            <Text key={`ellipsis-${idx}`} style={paginationStyles.ellipsis}>
              ...
            </Text>
          ) : (
            <Pressable
              key={p}
              style={[
                paginationStyles.pageBtn,
                p === page && paginationStyles.pageBtnActive,
              ]}
              onPress={() => onPageChange(p as number)}
            >
              <Text
                style={[
                  paginationStyles.pageText,
                  p === page && paginationStyles.pageTextActive,
                ]}
              >
                {p}
              </Text>
            </Pressable>
          )
        )}

        {/* Next button */}
        <Pressable
          style={[
            paginationStyles.btn,
            page === total_pages && paginationStyles.btnDisabled,
          ]}
          onPress={() => onPageChange(page + 1)}
          disabled={page === total_pages}
        >
          <Ionicons
            name="chevron-forward"
            size={16}
            color={page === total_pages ? Colors.grayLight : Colors.dark}
          />
        </Pressable>
      </View>
    </View>
  );
};
