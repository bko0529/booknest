const ratings = [1, 2, 3, 4, 5];

// name은 한 화면에서 겹치지 않아야 한다. value가 0이면 아직 고르지 않은 것이다.
type Props = { name: string; label: string; value: number; error?: string; onChange: (value: number) => void };

export function StarInput({ name, label, value: rating, error, onChange }: Props) {
  return (
    <fieldset aria-describedby={error ? `${name}-error` : undefined}>
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className="flex items-center gap-1">
        {ratings.map((value) => (
          <label key={value} className="cursor-pointer rounded text-3xl leading-none text-green-700 has-focus-visible:outline-2">
            <input
              type="radio"
              name={name}
              value={value}
              checked={rating === value}
              onChange={() => onChange(value)}
              className="sr-only"
            />
            <span aria-hidden="true">{value <= rating ? "★" : "☆"}</span>
            <span className="sr-only">{value}점</span>
          </label>
        ))}
        <span aria-hidden="true" className="ml-2 text-sm text-neutral-600">
          {rating ? `${rating}점` : "별을 눌러 주세요."}
        </span>
      </div>
      {error && (
        <p id={`${name}-error`} className="mt-1 text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
