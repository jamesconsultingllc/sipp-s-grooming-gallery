import { useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { imagesUrl, environment, type GalleryPhoto } from "@/lib/gallery-photos";
export default function CropEditor({ photo, onClose, onSave, busy }: { photo: GalleryPhoto; onClose: () => void; onSave: (crop: Area | null) => Promise<void>; busy: boolean }) {
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState("free");
  const [area, setArea] = useState<Area | null>(null);
  // Typed coordinates rebuild the cropper from them (react-easy-crop only reads initialCroppedAreaPixels on mount), so
  // the preview always shows the rectangle that will be saved; the cropper then reports it back, fitted to the aspect.
  const [start, setStart] = useState<Area | undefined>(photo.crop ? { x: photo.crop.x, y: photo.crop.y, width: photo.crop.width, height: photo.crop.height } : undefined);
  const [cropperKey, setCropperKey] = useState(0);
  const typeArea = (next: Area) => { setArea(next); setStart(next); setZoom(1); setCropperKey(key => key + 1); };
  const [error, setError] = useState("");
  const aspect = ratio === "1:1" ? 1 : ratio === "4:5" ? 4 / 5 : ratio === "3:4" ? 3 / 4 : undefined;
  const save = async (value: Area | null) => { try { await onSave(value); onClose(); } catch (e) { setError(e instanceof Error ? e.message : "The crop could not be saved."); } };
  // react-easy-crop's free mode permits arbitrary aspect via numeric width/height, while fixed presets remain locked.
  const [freeWidth, setFreeWidth] = useState(photo.crop?.width ?? photo.width);
  const [freeHeight, setFreeHeight] = useState(photo.crop?.height ?? photo.height);
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-w-2xl max-h-[95dvh] overflow-y-auto">
    <DialogTitle>Crop {photo.alt}</DialogTitle><DialogDescription>Keep the original photo. Save a new gallery crop or reset it.</DialogDescription>
    <div className="flex flex-wrap gap-2" aria-label={`Aspect ratio for ${photo.alt}`}>{["free", "1:1", "4:5", "3:4"].map(value => <Button key={value} aria-pressed={ratio === value} variant={ratio === value ? "default" : "outline"} onClick={() => setRatio(value)} disabled={busy}>{value === "free" ? "Free" : value}</Button>)}</div>
    {ratio === "free" && <div className="grid grid-cols-2 gap-3"><label className="text-sm">Crop width<Input type="number" min={1} max={photo.width} value={freeWidth} disabled={busy} onChange={e => setFreeWidth(Math.max(1, Math.min(photo.width, Number(e.target.value))))} /></label><label className="text-sm">Crop height<Input type="number" min={1} max={photo.height} value={freeHeight} disabled={busy} onChange={e => setFreeHeight(Math.max(1, Math.min(photo.height, Number(e.target.value))))} /></label></div>}
    <div className="relative h-72 sm:h-96 bg-background overflow-hidden"><Cropper key={cropperKey} image={`${imagesUrl}/${environment}/${photo.file}`} crop={position} zoom={zoom} aspect={aspect ?? freeWidth / freeHeight} onCropChange={setPosition} onZoomChange={setZoom} onCropComplete={(_, pixels) => setArea(pixels)} initialCroppedAreaPixels={start} /></div>
    <label className="text-sm">Zoom<input className="w-full accent-primary" type="range" min={1} max={3} step={0.01} value={zoom} disabled={busy} aria-label={`Crop zoom for ${photo.alt}`} onChange={e => setZoom(Number(e.target.value))} /></label>
    {area && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{(["x", "y", "width", "height"] as const).map(key => <label className="text-sm" key={key}>{key}<Input type="number" min={key === "x" || key === "y" ? 0 : 1} value={area[key]} disabled={busy} onChange={e => typeArea({ ...area, [key]: Math.round(Number(e.target.value)) })} /></label>)}</div>}
    {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy || !area || area.x < 0 || area.y < 0 || area.width < 1 || area.height < 1 || area.x + area.width > photo.width || area.y + area.height > photo.height} onClick={() => save(area)} aria-label={`Save crop for ${photo.alt}`}>Save crop</Button><Button variant="outline" disabled={busy} onClick={() => save(null)}>Reset crop</Button><Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button></div>
  </DialogContent></Dialog>;
}
