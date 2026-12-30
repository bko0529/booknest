type Params = Record<string, string | string[] | undefined>;

// 로그인하고 돌아왔을 때도 고른 도서와 등급이 남게 주소에 붙인다.
export function chosenPath(path: string, { isbn, grade }: Params): string {
  if (typeof isbn !== "string") return path;
  return `${path}?${new URLSearchParams({ isbn, ...(typeof grade === "string" && { grade }) })}`;
}
