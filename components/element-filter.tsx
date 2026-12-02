import { elements } from "@/lib/catalog-elements";

export default function ElementFilter({
  value,
  onChange,
}: {
  value: string;
  onChange: (element: string) => void;
}) {
  return (
    <label>
      Elemento
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Todos os elementos</option>
        {elements.map((element) => (
          <option key={element}>{element}</option>
        ))}
      </select>
    </label>
  );
}
