import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getJson } from './api';

type Loaded<T> = { data?: T; error?: string; loading: boolean };

// 화면을 열 때 서버에서 한 번 받는다. reload를 부르면 다시 받는다.
export function useLoad<T>(path: string) {
  const [state, setState] = useState<Loaded<T>>({ loading: true });
  // 늦게 온 이전 답을 버리는 데 쓴다.
  const last = useRef(0);
  const cancel = useCallback(() => {
    last.current++;
  }, []);

  const reload = useCallback(async () => {
    const request = ++last.current;
    setState(before => ({ data: before.data, loading: true }));
    const result = await getJson<T>(path);
    if (request !== last.current) return;
    setState(before =>
      result.ok
        ? { data: result.data, loading: false }
        : { data: before.data, error: result.error.message, loading: false },
    );
  }, [path]);

  useEffect(() => {
    reload();
    return cancel;
  }, [reload, cancel]);
  return { ...state, reload };
}

type Page = { total: number; page: number; pageSize: number };
type Pages<Item, Extra> = {
  items: Item[];
  total: number;
  page: number;
  hasMore: boolean;
  loading: boolean;
  error?: string;
  // 목록 밖의 값까지 담긴 마지막 응답
  data?: Extra;
};

// 책 목록처럼 id가 없으면 도서 번호로 같은 것인지 알아본다.
type Keyed = { id: number } | { bookId: number };
const keyOf = (item: Keyed) => ('id' in item ? item.id : item.bookId);

// 여러 쪽으로 나뉜 목록을 이어서 받는다. name은 응답에서 목록이 든 이름이다. 예: { books: [...], total, page, pageSize }
export function usePages<Item extends Keyed, Extra = unknown>(
  path: string,
  name: string,
) {
  const [state, setState] = useState<Pages<Item, Extra>>({
    items: [],
    total: 0,
    page: 0,
    hasMore: false,
    loading: true,
  });
  const last = useRef(0);
  const cancel = useCallback(() => {
    last.current++;
  }, []);

  const load = useCallback(
    async (page: number) => {
      const request = ++last.current;
      setState(before => ({ ...before, loading: true, error: undefined }));
      const mark = path.includes('?') ? '&' : '?';
      const result = await getJson<Page & Extra & Record<string, Item[]>>(
        `${path}${mark}page=${page}`,
      );
      if (request !== last.current) return;
      setState(before => {
        const old = page === 1 ? [] : before.items;
        if (!result.ok) {
          return {
            ...before,
            items: old,
            hasMore: page > 1 && before.hasMore,
            loading: false,
            error: result.error.message,
          };
        }
        const { total, pageSize } = result.data;
        // 받는 사이에 목록이 밀려 같은 것이 또 오면 뺀다.
        const added = result.data[name].filter(
          item => !old.some(other => keyOf(other) === keyOf(item)),
        );
        return {
          items: [...old, ...added],
          total,
          page,
          hasMore: page * pageSize < total,
          loading: false,
          data: result.data,
        };
      });
    },
    [path, name],
  );

  useEffect(() => {
    load(1);
    return cancel;
  }, [load, cancel]);
  return {
    ...state,
    reload: () => load(1),
    loadMore: () => load(state.page + 1),
  };
}

// 다른 화면에 갔다가 돌아왔을 때만 부른다. 처음 열 때는 부르지 않는다.
export function useReturn(callback: () => void) {
  const left = useRef(false);
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useFocusEffect(
    useCallback(() => {
      if (left.current) latest.current();
      return () => {
        left.current = true;
      };
    }, []),
  );
}
