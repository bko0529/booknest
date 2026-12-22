// 이름과 값을 두 칸으로 나란히 보여준다.
export const Lines = ({ rows }: { rows: [string, string][] }) => (
  <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
    {rows.map(([label, value]) => (
      <div key={label} className="contents">
        <dt className="text-neutral-600">{label}</dt>
        <dd className="min-w-0 break-words">{value}</dd>
      </div>
    ))}
  </dl>
);
