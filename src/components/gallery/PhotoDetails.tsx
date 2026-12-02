import { Textarea } from "@/components/ui/textarea";
import CategoryPicker from "./CategoryPicker";
export default function PhotoDetails({ label, alt, selected, categories, onAlt, onCategories, onAdd, disabled, autoFocus }: {
  label: string; alt: string; selected: string[]; categories: string[]; onAlt: (value: string) => void; onCategories: (values: string[]) => void; onAdd: (value: string) => void; disabled?: boolean; autoFocus?: boolean;
}) {
  return <div className="space-y-4">
    <label className="block text-sm font-medium">Description <span className="text-primary font-normal">(required)</span> <span className="text-muted-foreground">{alt.length}/160</span>
      <Textarea className="mt-2 resize-y" value={alt} maxLength={160} required autoFocus={autoFocus} disabled={disabled} aria-label={`Description for ${label}`} onChange={e => onAlt(e.target.value)} placeholder="Describe this photo" />
    </label>
    <CategoryPicker description={label} selected={selected} categories={categories} onChange={onCategories} onAdd={onAdd} disabled={disabled} />
  </div>;
}
