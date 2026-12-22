// 검색창과 검색 버튼. <Form action="/books"> 안에서 쓴다.
export function SearchBox({ defaultValue }: { defaultValue?: string }) {
  return (
    <div className="flex gap-2">
      <input
        name="query"
        type="search"
        defaultValue={defaultValue}
        maxLength={100}
        aria-label="도서 검색"
        placeholder="제목, 저자, 출판사, ISBN"
        className="min-w-0 flex-1 rounded-md border border-neutral-300 px-3 py-2"
      />
      <button type="submit" className="rounded-md bg-green-700 px-5 py-2 font-medium text-white hover:bg-green-800">
        검색
      </button>
    </div>
  );
}
