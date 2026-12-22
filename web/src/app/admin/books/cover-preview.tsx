import { checkCoverUrl } from "./rules";

export function CoverPreview({ url }: { url: string }) {
  if (checkCoverUrl(url)) return null;
  // 관리자가 넣은 어떤 주소든 미리 보여줘야 해서 next/image 대신 img를 쓴다.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url.trim()} alt="표지 미리보기" className="h-44 rounded border border-neutral-200" />;
}
