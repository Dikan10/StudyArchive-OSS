import { MagnifyingGlass } from '@/components/icons';

/** Plain GET form: works without JavaScript and every search is a shareable URL. */
export function SearchForm({
  defaultValue = '',
  type,
  id = 'search',
  label = 'Search by course code, course title or resource name',
  centered = false,
}: {
  defaultValue?: string;
  type?: string | null;
  id?: string;
  label?: string;
  centered?: boolean;
}) {
  return (
    <form action="/search" method="get" role="search" className="grid gap-2">
      <label htmlFor={id} className={`field-label ${centered ? 'text-center' : ''}`}>{label}</label>
      <div className="search-pill">
        <input
          id={id}
          name="q"
          type="search"
          defaultValue={defaultValue}
          placeholder="CSC 101, Data Structures, 2023 exam…"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
          className="input"
        />
        {type && <input type="hidden" name="type" value={type} />}
        <button type="submit" className="btn-round">
          <MagnifyingGlass size={22} aria-hidden="true" />
          <span className="visually-hidden">Search</span>
        </button>
      </div>
    </form>
  );
}
