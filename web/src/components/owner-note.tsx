// 전 주인이 다음 주인에게 남긴 한 줄
export const OwnerNote = ({ children }: { children: string }) => (
  <p className="mt-2 border-l-2 border-green-700 pl-3 text-sm break-words">
    <span className="block text-xs text-neutral-600">전 주인의 한 줄</span>
    {children}
  </p>
);
