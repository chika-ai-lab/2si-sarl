import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import { AlertCircle, Check, ChevronsUpDown, Loader2, Plus, Save, Trash2, Undo2 } from "lucide-react";
import { apiClient } from "../services/apiClient";
import type { BackendArticle } from "./ProductPickerSheet";

interface LigneServeur {
  id: number;
  articleId: number;
  libelle: string;
  reference: string | null;
  quantite: number;
  prix: number;
  reduction: number;
  montant: number;
}

interface Edition {
  id: number;
  reference: string;
  modifiable: boolean;
  raison: string | null;
  montant: number;
  lignes: LigneServeur[];
}

interface LigneForm {
  /** Clé locale stable, y compris pour une ligne ajoutée. */
  cle: string;
  id?: number;
  articleId: number | null;
  quantite: number;
  prix: number;
  /** Remise de la ligne d'origine ; perdue si le produit change. */
  reduction: number;
  articleOrigine?: number;
}

const versForm = (l: LigneServeur): LigneForm => ({
  cle: `l${l.id}`, id: l.id, articleId: l.articleId, quantite: l.quantite, prix: l.prix,
  reduction: l.reduction, articleOrigine: l.articleId,
});

const liste = <T,>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { data?: T[] })?.data ?? []));

/**
 * Édition d'une commande par le bureau : changer un produit, une quantité, un
 * prix, ajouter ou retirer une ligne. Le serveur n'accepte qu'avant le BDC ;
 * au-delà, l'écran dit pourquoi au lieu d'afficher un formulaire qui échouerait.
 */
export function EditionCommandeBureau({ commandeId, onTermine }: { commandeId: string; onTermine: () => void }) {
  const qc = useQueryClient();

  const { data: edition, isLoading, error, refetch } = useQuery({
    queryKey: ["commande-edition", commandeId],
    queryFn: () => apiClient.get<Edition>(`/commande-clients/${commandeId}/edition`),
    staleTime: 0,
  });
  const { data: articles = [] } = useQuery({
    queryKey: ["articles-catalogue"],
    queryFn: async () => liste<BackendArticle>(await apiClient.get<unknown>("/articles")),
    staleTime: 5 * 60_000,
  });

  const [lignes, setLignes] = useState<LigneForm[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (edition) setLignes(edition.lignes.map(versForm)); }, [edition]);

  const parId = useMemo(() => new Map(articles.map((a) => [Number(a.id), a])), [articles]);
  const libelle = (id: number | null) => {
    if (id == null) return null;
    return parId.get(id)?.libelle ?? edition?.lignes.find((l) => l.articleId === id)?.libelle ?? `Article ${id}`;
  };

  const montantLigne = (l: LigneForm) =>
    l.prix * l.quantite - (l.articleId === l.articleOrigine ? l.reduction : 0);
  const total = lignes.reduce((s, l) => s + (l.articleId ? montantLigne(l) : 0), 0);
  const modifie = edition ? JSON.stringify(lignes) !== JSON.stringify(edition.lignes.map(versForm)) : false;

  const maj = (cle: string, patch: Partial<LigneForm>) =>
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...patch } : l)));

  const changerProduit = (cle: string, articleId: number) => {
    const art = parId.get(articleId);
    setLignes((ls) => ls.map((l) => {
      if (l.cle !== cle) return l;
      // Retour au produit d'origine : on retrouve son prix ; sinon prix catalogue.
      const origine = edition?.lignes.find((o) => o.id === l.id);
      const prix = origine && origine.articleId === articleId ? origine.prix : Number(art?.prix ?? 0);
      return { ...l, articleId, prix };
    }));
  };

  const enregistrer = async () => {
    if (lignes.length === 0) { toast({ title: "La commande doit garder au moins un article", variant: "destructive" }); return; }
    if (lignes.some((l) => !l.articleId)) { toast({ title: "Choisissez un produit sur chaque ligne", variant: "destructive" }); return; }
    if (lignes.some((l) => !Number.isInteger(l.quantite) || l.quantite <= 0)) {
      toast({ title: "Quantité invalide", description: "Un nombre entier positif est attendu.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      await apiClient.put(`/commande-clients/${commandeId}/modifier`, {
        lignes: lignes.map((l) => ({ id: l.id, article_id: l.articleId, quantite: l.quantite, prix: l.prix })),
      });
      toast({ title: "Commande modifiée", description: `Nouveau montant : ${formatCurrency(total)}` });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["commande-edition", commandeId] }),
        qc.invalidateQueries({ queryKey: ["commandes"] }),
        qc.invalidateQueries({ queryKey: ["historique"] }),
      ]);
      onTermine();
    } catch (err) {
      toast({ title: "Modification refusée", description: (err as Error).message, variant: "destructive" });
      void refetch();
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return <Card><CardContent className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></CardContent></Card>;
  }
  if (error || !edition) {
    return (
      <Card>
        <CardContent className="py-6 flex items-start gap-3 text-sm">
          <AlertCircle className="h-5 w-5 text-destructive shrink-0" />
          <p>{(error as Error)?.message ?? "Impossible de charger la commande."}</p>
        </CardContent>
      </Card>
    );
  }
  if (!edition.modifiable) {
    return (
      <Card className="border-amber-200 bg-amber-50/50">
        <CardContent className="py-5 flex items-start gap-3 text-sm">
          <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Cette commande ne peut plus être modifiée.</p>
            <p className="text-muted-foreground">{edition.raison}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Modifier les articles</CardTitle>
        <CardDescription>
          Changez le produit, la quantité ou le prix de vente. Un produit changé repart du prix catalogue, sans remise.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Produit</TableHead>
              <TableHead className="w-24 text-right">Qté</TableHead>
              <TableHead className="w-40 text-right">Prix unitaire</TableHead>
              <TableHead className="w-36 text-right">Sous-total</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lignes.map((l) => {
              const change = l.articleOrigine !== undefined && l.articleId !== l.articleOrigine;
              return (
                <TableRow key={l.cle}>
                  <TableCell>
                    <ProduitPicker
                      articles={articles}
                      value={l.articleId}
                      libelle={libelle(l.articleId)}
                      onChange={(id) => changerProduit(l.cle, id)}
                    />
                    {change && (
                      <p className="mt-1 text-xs text-amber-700 flex items-center gap-1">
                        Remplace {libelle(l.articleOrigine!)}
                        <button
                          type="button"
                          className="inline-flex items-center gap-0.5 text-primary hover:underline"
                          onClick={() => changerProduit(l.cle, l.articleOrigine!)}
                        >
                          <Undo2 className="h-3 w-3" />annuler
                        </button>
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="number" min={1} step={1} inputMode="numeric"
                      value={l.quantite}
                      onChange={(e) => maj(l.cle, { quantite: Math.floor(Number(e.target.value)) || 0 })}
                      className="h-9 w-20 ml-auto text-right tabular-nums"
                      aria-label="Quantité"
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Input
                      type="number" min={0} step={500} inputMode="numeric"
                      value={l.prix}
                      onChange={(e) => maj(l.cle, { prix: Math.max(0, Number(e.target.value) || 0) })}
                      className="h-9 w-36 ml-auto text-right tabular-nums"
                      aria-label="Prix unitaire"
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums font-medium whitespace-nowrap">
                    {l.articleId ? formatCurrency(montantLigne(l)) : "—"}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost" size="sm"
                      className="h-8 w-8 p-0 text-destructive hover:bg-destructive/10"
                      onClick={() => setLignes((ls) => ls.filter((x) => x.cle !== l.cle))}
                      disabled={lignes.length === 1}
                      title={lignes.length === 1 ? "Une commande garde au moins un article" : "Retirer la ligne"}
                      aria-label="Retirer la ligne"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>

        <Button
          variant="outline" size="sm"
          onClick={() => setLignes((ls) => [...ls, { cle: `n${Date.now()}`, articleId: null, quantite: 1, prix: 0, reduction: 0 }])}
        >
          <Plus className="h-4 w-4 mr-2" />Ajouter un article
        </Button>

        <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2 border-t pt-4">
          <div className="text-sm text-right">
            <p className="text-muted-foreground">Montant : {formatCurrency(edition.montant)} → <span className="font-bold text-foreground">{formatCurrency(total)}</span></p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setLignes(edition.lignes.map(versForm))} disabled={!modifie || saving}>
              Annuler les changements
            </Button>
            <Button onClick={enregistrer} disabled={!modifie || saving}>
              {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
              Enregistrer
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ProduitPicker({ articles, value, libelle, onChange }: {
  articles: BackendArticle[];
  value: number | null;
  libelle: string | null;
  onChange: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="h-9 w-full max-w-md justify-between font-normal">
          <span className={`truncate ${value ? "" : "text-muted-foreground"}`}>{libelle ?? "Choisir un produit…"}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[420px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Rechercher un produit, une référence, une marque…" />
          <CommandList>
            <CommandEmpty className="py-4 text-center text-sm text-muted-foreground">Aucun produit trouvé</CommandEmpty>
            <CommandGroup>
              {articles.map((a) => (
                <CommandItem
                  key={a.id}
                  value={`${a.libelle} ${a.reference ?? ""} ${a.marque ?? ""} #${a.id}`}
                  onSelect={() => { onChange(Number(a.id)); setOpen(false); }}
                >
                  <Check className={`mr-2 h-4 w-4 ${Number(a.id) === value ? "opacity-100" : "opacity-0"}`} />
                  <span className="flex-1 truncate">{a.libelle}</span>
                  <span className="ml-3 text-xs text-muted-foreground tabular-nums">{formatCurrency(Number(a.prix ?? 0))}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
