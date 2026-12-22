import type { HTMLInputTypeAttribute } from "react";

type FieldProps<Name extends string> = {
  name: Name;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  type?: HTMLInputTypeAttribute;
  autoComplete?: string;
  maxLength?: number;
  onChange: (name: Name, value: string) => void;
};

export function Field<Name extends string>({
  name,
  label,
  error,
  hint,
  onChange,
  ...input
}: FieldProps<Name>) {
  const messageId = `${name}-message`;
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      <input
        id={name}
        name={name}
        {...input}
        onChange={(event) => onChange(name, event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? messageId : undefined}
        className="w-full rounded-md border border-neutral-300 px-3 py-2 aria-invalid:border-red-600"
      />
      {(error || hint) && (
        <p id={messageId} className={`mt-1 text-sm ${error ? "text-red-700" : "text-neutral-600"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function ErrorText({ children }: { children?: string }) {
  return (
    <p role="alert" className="text-sm text-red-700">
      {children}
    </p>
  );
}
