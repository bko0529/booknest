// 제목이 바로 옆에 나오므로 표지는 화면 낭독기가 읽지 않게 한다.
export function BookCover({ url }: { url: string | null }) {
  const className = "aspect-[2/3] w-full rounded border border-neutral-200 bg-neutral-100";
  if (!url) {
    return (
      <div aria-hidden className={`${className} flex items-center justify-center text-sm text-neutral-600`}>
        표지 없음
      </div>
    );
  }
  // 표지는 여러 사이트의 주소라서 next/image 대신 img를 쓴다.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" loading="lazy" className={`${className} object-cover`} />;
}
