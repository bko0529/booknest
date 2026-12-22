import Form from "next/form";
import { SearchBox } from "@/components/search-box";
import type { Category } from "@/lib/api";
import { grades, productTypes } from "@/lib/labels";

const sorts = {
  ACCURACY: "정확도순",
  SALES: "판매량순",
  RATING: "평점순",
  PRICE_ASC: "낮은 가격순",
  PRICE_DESC: "높은 가격순",
  PUBLISHED: "출간일순",
};
const controlClass = "rounded-md border border-neutral-300 px-3 py-2";

// 조건은 모두 주소에 남는다. 그래서 뒤로 가기나 주소 공유를 해도 같은 결과가 나온다.
export function SearchForm({ params, categories }: { params: URLSearchParams; categories: Category[] }) {
  return (
    <Form action="/books" role="search" className="mb-8 space-y-5 border-b border-neutral-200 pb-6 text-sm">
      <div className="text-base">
        <SearchBox defaultValue={params.get("query") ?? ""} />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <Select name="categoryId" label="카테고리" value={params.get("categoryId")}>
          <option value="">전체</option>
          {categories.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select name="sort" label="정렬" value={params.get("sort")}>
          {Object.entries(sorts).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <PriceField name="minPrice" label="최소 가격 (원)" value={params.get("minPrice")} />
        <PriceField name="maxPrice" label="최대 가격 (원)" value={params.get("maxPrice")} />
      </div>
      <Checkboxes name="types" legend="판매 유형" options={productTypes} checked={params.getAll("types")} />
      <Checkboxes name="grades" legend="중고 등급" options={grades} checked={params.getAll("grades")} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="excludeSoldOut"
            value="true"
            defaultChecked={params.get("excludeSoldOut") === "true"}
            className="size-4 accent-green-700"
          />
          품절 제외
        </label>
        <button
          type="submit"
          className="rounded-md border border-green-700 px-4 py-2 font-medium text-green-700 hover:bg-green-50"
        >
          조건 적용
        </button>
      </div>
    </Form>
  );
}

function Select({ name, label, value, children }: {
  name: string;
  label: string;
  value: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 font-medium">
      {label}
      <select name={name} defaultValue={value ?? undefined} className={`${controlClass} font-normal`}>
        {children}
      </select>
    </label>
  );
}

function PriceField({ name, label, value }: { name: string; label: string; value: string | null }) {
  return (
    <label className="flex flex-col gap-1 font-medium">
      {label}
      <input
        name={name}
        inputMode="numeric"
        autoComplete="off"
        defaultValue={value ?? ""}
        className={`${controlClass} w-32 font-normal`}
      />
    </label>
  );
}

function Checkboxes({ name, legend, options, checked }: {
  name: string;
  legend: string;
  options: Record<string, string>;
  checked: string[];
}) {
  return (
    <fieldset className="flex flex-wrap gap-x-5 gap-y-2">
      <legend className="float-left mr-5 font-medium">{legend}</legend>
      {Object.entries(options).map(([value, label]) => (
        <label key={value} className="flex items-center gap-2">
          <input
            type="checkbox"
            name={name}
            value={value}
            defaultChecked={checked.includes(value)}
            className="size-4 accent-green-700"
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
