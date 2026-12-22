import type { HTMLInputTypeAttribute, ReactNode } from "react";

type CommonProps<Name extends string> = {
  name: Name;
  label: string;
  value: string;
  error?: string;
  hint?: string;
  onChange: (name: Name, value: string) => void;
};

type FieldProps<Name extends string> = CommonProps<Name> & {
  type?: HTMLInputTypeAttribute;
  inputMode?: "numeric";
  autoComplete?: string;
  maxLength?: number;
};

const controlClass = "w-full rounded-md border border-neutral-300 px-3 py-2 aria-invalid:border-red-600";

const messageId = (name: string) => `${name}-message`;

// 입력칸, 여러 줄 입력칸, 선택 상자가 함께 쓰는 속성
function controlProps({ name, error, hint }: { name: string; error?: string; hint?: string }) {
  return {
    id: name,
    name,
    "aria-invalid": Boolean(error),
    "aria-describedby": error || hint ? messageId(name) : undefined,
    className: controlClass,
  };
}

// 이름표와 안내 문구를 붙인다.
function Labeled({ name, label, error, hint, children }: { name: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1 block text-sm font-medium">
        {label}
      </label>
      {children}
      {(error || hint) && (
        <p id={messageId(name)} className={`mt-1 text-sm ${error ? "text-red-700" : "text-neutral-600"}`}>
          {error ?? hint}
        </p>
      )}
    </div>
  );
}

export function Field<Name extends string>({ name, label, error, hint, onChange, ...input }: FieldProps<Name>) {
  return (
    <Labeled name={name} label={label} error={error} hint={hint}>
      <input {...controlProps({ name, error, hint })} {...input} onChange={(event) => onChange(name, event.target.value)} />
    </Labeled>
  );
}

export function TextArea<Name extends string>({
  name,
  label,
  error,
  hint,
  onChange,
  ...input
}: CommonProps<Name> & { rows?: number; maxLength?: number }) {
  return (
    <Labeled name={name} label={label} error={error} hint={hint}>
      <textarea
        {...controlProps({ name, error, hint })}
        {...input}
        onChange={(event) => onChange(name, event.target.value)}
      />
    </Labeled>
  );
}

export function Select<Name extends string>({
  name,
  label,
  error,
  hint,
  value,
  options,
  onChange,
}: CommonProps<Name> & { options: { value: string; label: string }[] }) {
  return (
    <Labeled name={name} label={label} error={error} hint={hint}>
      <select {...controlProps({ name, error, hint })} value={value} onChange={(event) => onChange(name, event.target.value)}>
        <option value="">선택해 주세요</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Labeled>
  );
}

export function ErrorText({ children }: { children?: string }) {
  return (
    <p role="alert" className="text-sm text-red-700">
      {children}
    </p>
  );
}
