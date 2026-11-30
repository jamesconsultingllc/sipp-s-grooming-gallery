import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, LogIn, LogOut, ShieldCheck, RefreshCw } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { allCategories, checkSession, environment, expiredMessage, getCategories, matchesCategory, SessionExpiredError, useGalleryPhotos } from "@/lib/gallery-photos";
import UploadBatch from "@/components/gallery/UploadBatch";
import PublishedPhoto from "@/components/gallery/PublishedPhoto";
import RenameCategory from "@/components/gallery/RenameCategory";
import BulkActions from "@/components/gallery/BulkActions";
import { logoutUrl } from "@/lib/admin-session";
const loginUrl = "/.auth/login/aad?post_login_redirect_uri=/admin";
async function readAccess() {
  const response = await fetch("/.auth/me", { cache: "no-store", redirect: "manual", credentials: "same-origin" });
  checkSession(response);
  if (!response.ok) throw new Error("Administrator access could not be checked. Please sign in again.");
  const result = z.object({ clientPrincipal: z.object({ userRoles: z.array(z.string()) }).nullable() }).safeParse(await response.json().catch(() => null));
  if (!result.success) throw new Error("Administrator access is unavailable here. Sign in on the deployed site.");
  return result.data.clientPrincipal?.userRoles.includes("gallery_admin") ?? false;
}
function AdminTools({ expire }: { expire: () => void }) {
  const gallery = useGalleryPhotos();
  const [added, setAdded] = useState<string[]>([]), [search, setSearch] = useState(""), [filter, setFilter] = useState(allCategories), [notice, setNotice] = useState(""), [picked, setPicked] = useState<Set<string>>(new Set());
  const photos = gallery.data ?? [];
  const categories = getCategories([...photos, { categories: added }]);
  const used = getCategories(photos).filter(c => photos.some(p => p.categories.some(n => n.toLowerCase() === c.toLowerCase())));
  const add = (name: string) => setAdded(previous => previous.includes(name) ? previous : [...previous, name]);
  const onError = (e: unknown) => { if (e instanceof SessionExpiredError) expire(); };
  // A renamed or emptied category drops back to All rather than leaving a filter that matches nothing.
  // Uses the category's current spelling, so buttons and options still match after a case-only rename.
  const activeFilter = categories.find(c => c.toLowerCase() === filter.toLowerCase()) ?? allCategories;
  // Forget a filter whose category is gone, so it can't silently reapply if the name is used again later.
  useEffect(() => { if (gallery.isSuccess && activeFilter === allCategories && filter !== allCategories) setFilter(allCategories); }, [gallery.isSuccess, activeFilter, filter]);
  // Drop selected photos that were removed elsewhere, so bulk actions only count and send photos that exist.
  useEffect(() => {
    const current = gallery.data;
    if (!current) return;
    setPicked(previous => { const next = new Set([...previous].filter(id => current.some(p => p.id === id))); return next.size === previous.size ? previous : next; });
  }, [gallery.data]);
  if (gallery.error instanceof SessionExpiredError) return <SessionNotice />;
  const filtered = photos.filter(p => matchesCategory(p, activeFilter) && p.alt.toLowerCase().includes(search.toLowerCase()));
  const select = (id: string, on: boolean) => setPicked(previous => { const next = new Set(previous); if (on) next.add(id); else next.delete(id); return next; });
  return <><UploadBatch categories={categories} onAdd={add} onError={onError} /><RenameCategory used={used} categories={categories} onError={onError} onRenamed={(from, to) => { add(to); setFilter(current => current.toLowerCase() === from.toLowerCase() ? to : current); }} />
    <section className={`py-8 ${picked.size ? "pb-32" : ""}`} aria-labelledby="published-heading"><div className="flex flex-wrap justify-between items-center gap-3 mb-5"><h2 id="published-heading" className="text-2xl text-primary">Published photos <span className="text-muted-foreground text-lg">{photos.length}</span></h2><Button variant="ghost" size="icon" aria-label="Refresh published photos" onClick={() => { void gallery.refetch(); }}><RefreshCw /></Button></div>
      <div className="grid sm:grid-cols-2 gap-3 mb-5"><Input value={search} onChange={e => setSearch(e.target.value)} aria-label="Search published photos" placeholder="Search descriptions" /><select className="h-10 rounded-md border border-input bg-background px-3 text-sm" aria-label="Filter published photos by category" value={activeFilter} onChange={e => setFilter(e.target.value)}><option>All</option>{categories.map(c => <option key={c}>{c}</option>)}</select></div>
      {notice && <p role="status" className="text-primary text-sm mb-4">{notice}</p>}
      {photos.length > 0 && <BulkActions photos={photos} shown={filtered} selected={picked} categories={categories} onSelect={setPicked} onAdd={add} onError={onError} onDone={setNotice} />}
      {gallery.isPending ? <p role="status" className="text-muted-foreground py-8">Loading photos…</p> : gallery.isError ? <div role="alert" className="text-destructive py-4">{gallery.error.message}</div> : !photos.length ? <p className="py-12 text-muted-foreground text-center">No uploaded photos yet.</p> : !filtered.length ? <p className="py-12 text-muted-foreground text-center">No matching photos.</p> : <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">{filtered.map(photo => <PublishedPhoto key={photo.id} photo={photo} categories={categories} onAdd={add} onError={onError} onRemoved={() => { setNotice("Removed from the gallery"); select(photo.id, false); }} checked={picked.has(photo.id)} onSelect={on => select(photo.id, on)} />)}</div>}
    </section></>;
}
function SessionNotice() { return <div className="py-12 space-y-5"><p role="alert" className="text-destructive">{expiredMessage}</p><Button asChild><a href={loginUrl}><LogIn />Sign in</a></Button></div>; }
export default function Admin() {
  const access = useQuery({ queryKey: ["gallery-admin-access"], queryFn: readAccess, retry: false, staleTime: 0 });
  const [expired, setExpired] = useState(false);
  return <div className="min-h-screen bg-background"><header className="border-b border-border"><div className="max-w-6xl mx-auto px-4 sm:px-6 py-5 flex justify-between items-center gap-4"><Link to="/" className="font-display text-xl sm:text-2xl text-gold-gradient font-bold">SIPP THE SURGEON</Link><Button asChild variant="ghost" size="sm"><Link to="/gallery"><ArrowLeft />Gallery</Link></Button></div></header>
    <main className="max-w-6xl mx-auto px-4 sm:px-6 pb-12">
      {environment === "preview" && <p role="status" className="mt-5 px-4 py-3 border-l-2 border-primary bg-primary/10 text-sm text-foreground">Preview site: changes made here only affect the preview gallery, not the live site.</p>}
      <div className="pt-8 pb-6 border-b border-border flex flex-wrap items-end justify-between gap-5"><div><p className="flex items-center gap-2 text-xs uppercase text-primary mb-3"><ShieldCheck size={16} />The Art of Barbering</p><h1 className="font-display font-bold text-4xl sm:text-5xl text-gold-gradient">Gallery Admin</h1></div>{access.data && <Button asChild variant="outline" size="sm"><a href={logoutUrl}><LogOut />Sign out</a></Button>}</div>
      {expired || access.error instanceof SessionExpiredError ? <SessionNotice /> : access.isPending ? <p role="status" className="py-12 text-muted-foreground">Checking administrator access…</p> : access.data ? <AdminTools expire={() => setExpired(true)} /> : <div className="py-12 space-y-5"><p role={access.isError ? "alert" : undefined} className="text-muted-foreground">{access.error?.message ?? "Administrator access is required to manage the gallery."}</p><Button asChild><a href={loginUrl}><LogIn />Sign in</a></Button></div>}
    </main></div>;
}
