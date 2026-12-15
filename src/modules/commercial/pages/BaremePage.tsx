import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import { useAuth } from "@/core/auth/providers/AuthProviderV2";
import { ChevronLeft, Percent, Plus, Trash2 } from "lucide-react";
import { apiClient } from "../services/apiClient";

interface Palier {
  caMin: number;
  primeFixe: number;
  taux: number;
}

const chiffres = (s: string) => Number(s.replace(/[^\d]/g, "")) || 0;
const nombre = (n: number) => Math.round(n).toLocaleString("fr-FR");

export default function BaremePage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const estAdmin = !!user?.roles?.some((r) => ["admin", "super_admin"].includes(String(r).toLowerCase()));

  const { data, isLoading } = useQuery<Palier[]>({
    queryKey: ["remunerations-bareme"],
    queryFn: () => apiClient.get<Palier[]>("/remunerations/bareme"),
  });

  const [brouillon, setBrouillon] = useState<Palier[]>([]);
  const [modifie, setModifie] = useState(false);
  useEffect(() => {
    if (data && !modifie) setBrouillon(data);
  }, [data, modifie]);

  const enregistrer = useMutation({
    mutationFn: (paliers: Palier[]) => apiClient.put<Palier[]>("/remunerations/bareme", { paliers }),
    onSuccess: (res) => {
      qc.setQueryData(["remunerations-bareme"], res);
      qc.invalidateQueries({ queryKey: ["remunerations"] });
      setModifie(false);
      toast({ title: "Barème enregistré", description: "Il s'applique aux mois encore provisoires." });
    },
    onError: (e: unknown) =>
      toast({ title: "Enregistrement impossible", description: e instanceof Error ? e.message : "Erreur", variant: "destructive" }),
  });

  const changer = (i: number, champ: keyof Palier, valeur: number) => {
    setModifie(true);
    setBrouillon((b) => b.map((p, k) => (k === i ? { ...p, [champ]: valeur } : p)));
  };
  const trier = () => setBrouillon((b) => [...b].sort((x, y) => x.caMin - y.caMin));
  const ajouter = () => {
    setModifie(true);
    setBrouillon((b) => {
      const d = b[b.length - 1];
      return [...b, { caMin: d ? d.caMin + 500000 : 0, primeFixe: d?.primeFixe ?? 0, taux: d?.taux ?? 0 }];
    });
  };
  const supprimer = (i: number) => {
    setModifie(true);
    setBrouillon((b) => b.filter((_, k) => k !== i));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">Barème</h2>
          <p className="text-muted-foreground">Prime fixe et taux de commission par palier de CA livré</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/admin/commercial/remunerations"><ChevronLeft className="h-4 w-4 mr-2" />Suivi mensuel</Link>
          </Button>
          {estAdmin && (
            <>
              <Button variant="outline" onClick={ajouter}><Plus className="h-4 w-4 mr-2" />Ajouter un palier</Button>
              <Button variant="outline" disabled={!modifie} onClick={() => { setModifie(false); setBrouillon(data ?? []); }}>Annuler</Button>
              <Button className="bg-gradient-to-r from-primary to-accent text-white" disabled={!modifie || enregistrer.isPending}
                onClick={() => enregistrer.mutate([...brouillon].sort((x, y) => x.caMin - y.caMin))}>
                Enregistrer
              </Button>
            </>
          )}
        </div>
      </div>

      <Card className="border-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Percent className="h-5 w-5 text-primary" />Paliers</CardTitle>
          <p className="text-sm text-muted-foreground">
            Chaque palier vaut jusqu'au suivant. Le taux s'applique à tout le CA du mois ; la prime fixe exige une activité effective.
            {!estAdmin && " Seul l'Admin peut modifier le barème."}
          </p>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6 text-right">CA à partir de</TableHead>
                  <TableHead className="text-right">Jusqu'à</TableHead>
                  <TableHead className="text-right">Prime fixe</TableHead>
                  <TableHead className="text-right">Taux</TableHead>
                  {estAdmin && <TableHead className="pr-6" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading
                  ? [...Array(6)].map((_, i) => <TableRow key={i}><TableCell colSpan={5} className="px-6"><Skeleton className="h-6 w-full" /></TableCell></TableRow>)
                  : brouillon.map((p, i) => {
                      const suivant = brouillon[i + 1];
                      return (
                        <TableRow key={i}>
                          <TableCell className="pl-6 text-right">
                            {estAdmin
                              ? <Input className="w-36 ml-auto text-right tabular-nums" inputMode="numeric" value={nombre(p.caMin)}
                                  onChange={(e) => changer(i, "caMin", chiffres(e.target.value))} onBlur={trier} aria-label="CA minimum" />
                              : <span className="tabular-nums">{formatCurrency(p.caMin)}</span>}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {suivant ? formatCurrency(suivant.caMin - 1) : "Sans plafond"}
                          </TableCell>
                          <TableCell className="text-right">
                            {estAdmin
                              ? <Input className="w-32 ml-auto text-right tabular-nums" inputMode="numeric" value={nombre(p.primeFixe)}
                                  onChange={(e) => changer(i, "primeFixe", chiffres(e.target.value))} aria-label="Prime fixe" />
                              : <span className="tabular-nums">{formatCurrency(p.primeFixe)}</span>}
                          </TableCell>
                          <TableCell className="text-right">
                            {estAdmin
                              ? <div className="flex items-center justify-end gap-1">
                                  <Input className="w-20 text-right tabular-nums" inputMode="decimal" defaultValue={String(Math.round(p.taux * 10000) / 100).replace(".", ",")}
                                    key={`${i}-${p.taux}`}
                                    onBlur={(e) => changer(i, "taux", (Number(e.target.value.replace(",", ".")) || 0) / 100)} aria-label="Taux en %" />
                                  <span className="text-muted-foreground">%</span>
                                </div>
                              : <span className="tabular-nums">{(Math.round(p.taux * 10000) / 100).toLocaleString("fr-FR")} %</span>}
                          </TableCell>
                          {estAdmin && (
                            <TableCell className="pr-6 text-right">
                              <Button variant="ghost" size="icon" aria-label="Supprimer le palier" onClick={() => supprimer(i)}>
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      );
                    })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
