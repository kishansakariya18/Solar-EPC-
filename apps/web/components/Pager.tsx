'use client';
import { useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { Button } from './ui';

export function usePagedList(path: string) {
  const [cursor, set] = useState({ path, page: 1 });
  const page = cursor.path === path ? cursor.page : 1;
  const [data, rows] = useState<any[]>();
  const [error, fail] = useState('');
  useEffect(() => {
    let active = true;
    fail('');
    api
      .get<any[]>(path + '&page=' + page)
      .then((r) => {
        if (active) rows(r);
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [path, page]);
  const next = (data?.length ?? 0) > 50;
  const pager = (page > 1 || next) && (
    <div className="mt-4 flex items-center justify-end gap-3 text-sm">
      <Button size="sm" variant="outline" disabled={page === 1} onClick={() => set({ path, page: page - 1 })}>
        Previous
      </Button>
      Page {page}
      <Button size="sm" variant="outline" disabled={!next} onClick={() => set({ path, page: page + 1 })}>
        Next
      </Button>
    </div>
  );
  return { data: data?.slice(0, 50), error, pager };
}
