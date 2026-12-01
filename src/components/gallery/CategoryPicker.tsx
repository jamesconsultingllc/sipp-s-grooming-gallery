import { useState } from "react";
import { Plus, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { canonicalCategory, categoryPattern, isReservedCategory, normalizeCategory, reservedMessage } from "@/lib/gallery-photos";

type Props = { description: string; categories: string[]; selected: string[]; onChange: (names: string[]) => void; onAdd: (name: string) => void; disabled?: boolean; legend?: string };
export default function CategoryPicker({ description, categories, selected, onChange, onAdd, disabled, legend = "Categories" }: Props) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const add = () => {
    const normalized = normalizeCategory(name);
    if (!categoryPattern.test(normalized)) { setError("Use 1–30 characters: letters, numbers, spaces, &, ' or -. Start and end with a letter or number."); return; }
    if (isReservedCategory(normalized)) { setError(reservedMessage); return; }
    const canonical = canonicalCategory(normalized, categories);
    if (!selected.some(c => c.toLowerCase() === canonical.toLowerCase())) {
      if (selected.length >= 5) { setError("Choose up to 5 categories."); return; }
      onChange([...selected, canonical]);
    }
    onAdd(canonical); setName(""); setError("");
  };
  // Selected categories stay listed even if they've left the gallery's list (e.g. renamed or removed elsewhere), so a
  // draft never holds a selection that can't be seen or deselected.
  const shown = [...categories, ...selected.filter(s => !categories.some(c => c.toLowerCase() === s.toLowerCase()))];
  return <fieldset disabled={disabled} aria-label={`Categories for ${description}`} className="space-y-3 min-w-0">
    <legend className="text-sm font-medium mb-2">{legend} <span className="text-muted-foreground">{selected.length}/5</span></legend>
    <div className="flex flex-wrap gap-2">{shown.map(category => {
      const pressed = selected.some(c => c.toLowerCase() === category.toLowerCase());
      return <Button type="button" size="sm" variant={pressed ? "default" : "outline"} key={category} aria-pressed={pressed} aria-label={`${category} for ${description}`} disabled={disabled || (!pressed && selected.length >= 5)}
        onClick={() => onChange(pressed ? selected.filter(c => c.toLowerCase() !== category.toLowerCase()) : [...selected, category])} className="max-w-full whitespace-normal h-auto min-h-10 break-words">
        {pressed && <Check aria-hidden="true" />} {category}
      </Button>;
    })}</div>
    <div className="flex gap-2"><Input value={name} onChange={e => { setName(e.target.value); setError(""); }} aria-label={`New category for ${description}`} placeholder="New category" disabled={disabled} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
      <Button type="button" variant="outline" onClick={add} aria-label={`Add category for ${description}`} disabled={disabled || !name.trim()}><Plus aria-hidden="true" />Add</Button></div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </fieldset>;
}
