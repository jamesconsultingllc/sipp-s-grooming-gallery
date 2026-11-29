import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  isValidGalleryCategory, maxCategoriesPerPhoto, maxCategoryLength, mergeGalleryCategories, normalizeGalleryCategory,
} from "@/lib/gallery-uploads";

/** Toggle chips for existing categories plus a field to add a new one. */
const CategoryPicker = ({
  label,
  accessibleLabel,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  /** Longer name for screen readers, e.g. which photo the picker belongs to. */
  accessibleLabel?: string;
  value: string[];
  options: string[];
  onChange: (categories: string[]) => void;
  disabled?: boolean;
}) => {
  const inputId = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const choices = mergeGalleryCategories(options, value);
  const isSelected = (category: string) => value.some((selected) => selected.toLowerCase() === category.toLowerCase());
  const full = value.length >= maxCategoriesPerPhoto;

  function toggle(category: string) {
    setError("");
    if (isSelected(category)) onChange(value.filter((selected) => selected.toLowerCase() !== category.toLowerCase()));
    else if (!full) onChange([...value, category]);
  }

  function addDraft() {
    const name = normalizeGalleryCategory(draft, choices);
    if (!isValidGalleryCategory(name)) {
      setError(`Use up to ${maxCategoryLength} letters, numbers, spaces, &, ' or -.`);
      return;
    }
    if (!isSelected(name)) {
      if (full) {
        setError(`A photo can have at most ${maxCategoriesPerPhoto} categories.`);
        return;
      }
      onChange([...value, name]);
    }
    setDraft("");
    setError("");
  }

  return (
    <fieldset disabled={disabled} aria-label={accessibleLabel} className="space-y-2">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map((category) => (
          <Button key={category} type="button" size="sm" variant={isSelected(category) ? "default" : "outline"}
            aria-pressed={isSelected(category)} disabled={!isSelected(category) && full} onClick={() => toggle(category)}>
            {category}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <Label htmlFor={inputId} className="sr-only">New category for {(accessibleLabel ?? label).toLowerCase()}</Label>
        <Input id={inputId} value={draft} maxLength={maxCategoryLength} placeholder="New category"
          onChange={(event) => { setDraft(event.target.value); setError(""); }}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addDraft(); } }} />
        <Button type="button" variant="outline" disabled={!draft.trim()} onClick={addDraft}>Add</Button>
      </div>
      {value.length === 0 && <p className="text-sm text-muted-foreground">Choose at least one category.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </fieldset>
  );
};

export default CategoryPicker;
