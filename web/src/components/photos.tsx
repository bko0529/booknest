// 반품이나 분쟁, 판매 글에 올린 사진. 누르면 크게 볼 수 있다.
// 정해진 회원만 볼 수 있거나 지울 수 있는 사진이라 next/image로 줄이지 않고 그대로 보여준다.
export function Photos({ urls, label }: { urls: string[]; label: string }) {
  if (urls.length === 0) return null;
  return (
    <ul className="mt-4 grid grid-cols-3 gap-3">
      {urls.map((url, index) => (
        <li key={url}>
          <a href={url} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={`${label} ${index + 1}`}
              className="aspect-square w-full rounded border border-neutral-200 object-cover"
            />
          </a>
        </li>
      ))}
    </ul>
  );
}
