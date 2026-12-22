"use client";

import { type KeyboardEvent, useState } from "react";
import { getJson } from "@/lib/post";
import { useReady } from "@/lib/use-ready";
import { ErrorText, Field } from "./field";

export type AddressInfo = { zipcode: string; address: string };

// 도로명 주소로 우편번호를 찾는다. 다른 폼 안에 넣을 수 있게 form을 쓰지 않는다.
export function AddressLookup({ onSelect }: { onSelect: (found: AddressInfo) => void }) {
  const ready = useReady();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<AddressInfo[]>();
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  async function search() {
    if (pending) return;
    setPending(true);
    setError(undefined);
    setResults(undefined);
    const result = await getJson<{ results: AddressInfo[] }>(`/api/address-lookups?${new URLSearchParams({ query })}`);
    setPending(false);
    if (result.ok) setResults(result.data.results);
    else setError(result.error.message);
  }

  // Enter를 누르면 바깥 폼을 보내지 않고 주소를 찾는다. 한글을 조합하는 중의 Enter는 넘긴다.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    if (!event.nativeEvent.isComposing) void search();
  }

  return (
    <div onKeyDown={onKeyDown} className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field
            name="addressQuery"
            label="주소 찾기"
            value={query}
            maxLength={100}
            autoComplete="off"
            onChange={(_name, value) => setQuery(value)}
          />
        </div>
        <button
          type="button"
          onClick={search}
          disabled={!ready || pending}
          className="shrink-0 rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50 disabled:opacity-60"
        >
          {pending ? "찾는 중..." : "찾기"}
        </button>
      </div>
      <p className="text-sm text-neutral-600">연습용 주소만 나옵니다. 예: 달빛로, 책갈피로, 예시도</p>
      <ErrorText>{error}</ErrorText>
      <div role="status">
        {results?.length === 0 && <p className="text-sm">찾는 주소가 없습니다. 도로 이름을 확인해 주세요.</p>}
      </div>
      {results && results.length > 0 && (
        <ul className="max-h-60 divide-y divide-neutral-200 overflow-y-auto rounded-md border border-neutral-300 text-sm">
          {results.map((found) => (
            <li key={`${found.zipcode} ${found.address}`}>
              <button
                type="button"
                onClick={() => {
                  onSelect(found);
                  setResults(undefined);
                }}
                className="w-full px-3 py-2 text-left hover:bg-green-50"
              >
                ({found.zipcode}) {found.address}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
