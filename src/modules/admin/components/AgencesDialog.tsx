import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { Loader2, Plus, Search, Trash2 } from "lucide-react";
import { apiClient } from "@/modules/commercial/services/apiClient";

interface Region { id: number; libelle: string }
interface Agence { id: number; agence: string; regionId: number; region?: Region }
interface Utilisation { agenceId: number; utilisateurs: number; commandes: number; bonsCommande: number }

const liste = <T,>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { data?: T[] })?.data ?? []);

/**
 * Ajouter ou supprimer les agences proposées à l'assignation des utilisateurs
 * (et aux commandes). Une agence déjà rattachée à quelque chose ne se supprime
 * pas : le bouton est désactivé et dit pourquoi.
 */
export function AgencesDialog({
  open,
  onOpenChange,
  onChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Appelé après un ajout ou une suppression, pour recharger la liste de l'appelant. */
  onChange: () => void;
}) {
  const [agences, setAgences] = useState<Agence[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [usage, setUsage] = useState<Map<number, Utilisation>>(new Map());
  const [loading, setLoading] = useState(false);
  const [filtre, setFiltre] = useState("");
  const [nom, setNom] = useState("");
  const [regionId, setRegionId] = useState<string>("");
  const [ajout, setAjout] = useState(false);
  const [aSupprimer, setASupprimer] = useState<Agence | null>(null);
  const [suppression, setSuppression] = useState(false);

  const charger = async () => {
    setLoading(true);
    try {
      const [a, r, u] = await Promise.all([
        apiClient.get<unknown>("/agences"),
        apiClient.get<unknown>("/regions"),
        apiClient.get<Utilisation[]>("/agences/utilisation"),
      ]);
      setAgences(liste<Agence>(a));
      setRegions(liste<Region>(r).sort((x, y) => x.libelle.localeCompare(y.libelle)));
      setUsage(new Map(liste<Utilisation>(u).map((x) => [x.agenceId, x])));
    } catch (err) {
      toast({ title: "Chargement impossible", description: (err as Error).message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void charger();
  }, [open]);

  const visibles = useMemo(() => {
    const f = filtre.trim().toLowerCase();
    return agences
      .filter((a) => !f || a.agence.toLowerCase().includes(f) || a.region?.libelle.toLowerCase().includes(f))
      .sort((x, y) => (x.region?.libelle ?? "").localeCompare(y.region?.libelle ?? "") || x.agence.localeCompare(y.agence));
  }, [agences, filtre]);

  const ajouter = async () => {
    setAjout(true);
    try {
      const a = await apiClient.post<Agence>("/agences", { agence: nom, regionId: Number(regionId) });
      toast({ title: "Agence ajoutée", description: a.agence });
      setNom("");
      await charger();
      onChange();
    } catch (err) {
      toast({ title: "Ajout impossible", description: (err as Error).message, variant: "destructive" });
    } finally {
      setAjout(false);
    }
  };

  const supprimer = async () => {
    if (!aSupprimer) return;
    setSuppression(true);
    try {
      await apiClient.delete(`/agences/${aSupprimer.id}`);
      toast({ title: "Agence supprimée", description: aSupprimer.agence });
      setASupprimer(null);
      await charger();
      onChange();
    } catch (err) {
      toast({ title: "Suppression impossible", description: (err as Error).message, variant: "destructive" });
    } finally {
      setSuppression(false);
    }
  };

  const motifBlocage = (u?: Utilisation) =>
    u
      ? `Rattachée à ${[
          u.utilisateurs && `${u.utilisateurs} utilisateur(s)`,
          u.commandes && `${u.commandes} commande(s)`,
          u.bonsCommande && `${u.bonsCommande} BDC`,
        ].filter(Boolean).join(", ")} : suppression impossible`
      : undefined;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Agences</DialogTitle>
            <DialogDescription>
              Les agences proposées quand on assigne un utilisateur ou une commande.
            </DialogDescription>
          </DialogHeader>

          <form
            className="grid gap-3 sm:grid-cols-[1fr_180px_auto] items-end rounded-lg border p-3"
            onSubmit={(e) => { e.preventDefault(); void ajouter(); }}
          >
            <div>
              <Label htmlFor="nouvelle-agence">Nouvelle agence</Label>
              <Input
                id="nouvelle-agence"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="ex. CBAO - PIKINE"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Région</Label>
              <Select value={regionId} onValueChange={setRegionId}>
                <SelectTrigger className="mt-1"><SelectValue placeholder="Choisir" /></SelectTrigger>
                <SelectContent>
                  {regions.map((r) => <SelectItem key={r.id} value={String(r.id)}>{r.libelle}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={ajout || !nom.trim() || !regionId}>
              {ajout ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
              Ajouter
            </Button>
          </form>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={filtre}
              onChange={(e) => setFiltre(e.target.value)}
              placeholder={`Rechercher parmi ${agences.length} agences ou par région…`}
              className="pl-9"
            />
          </div>

          <div className="flex-1 overflow-y-auto rounded-lg border divide-y min-h-[200px]">
            {loading && agences.length === 0 ? (
              <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
            ) : visibles.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Aucune agence.</p>
            ) : (
              visibles.map((a) => {
                const u = usage.get(a.id);
                const blocage = motifBlocage(u);
                return (
                  <div key={a.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{a.agence}</p>
                      <p className="text-xs text-muted-foreground">
                        {a.region?.libelle ?? "—"}
                        {u && <> · {u.utilisateurs > 0 && `${u.utilisateurs} utilisateur(s)`}{u.utilisateurs > 0 && (u.commandes > 0 || u.bonsCommande > 0) && ", "}{(u.commandes > 0 || u.bonsCommande > 0) && `${u.commandes + u.bonsCommande} commande(s)/BDC`}</>}
                      </p>
                    </div>
                    <span title={blocage}>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10 disabled:text-muted-foreground"
                        disabled={!!blocage}
                        onClick={() => setASupprimer(a)}
                        aria-label={`Supprimer ${a.agence}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!aSupprimer} onOpenChange={(o) => !o && setASupprimer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer « {aSupprimer?.agence} » ?</AlertDialogTitle>
            <AlertDialogDescription>
              Elle ne sera plus proposée à l'assignation. Aucun utilisateur ni aucune commande n'y est rattaché.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={suppression}>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void supprimer(); }} disabled={suppression}>
              {suppression && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
