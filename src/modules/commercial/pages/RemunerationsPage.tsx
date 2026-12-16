import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { formatCurrency } from "@/lib/currency";
import {
  BadgeCheck, Banknote, ChevronLeft, ChevronRight, Clock, Coins, Percent, RotateCcw, TrendingUp, Wallet,
} from "lucide-react";
import { apiClient } from "../services/apiClient";

// ── Types ──────────────────────────────────────────────────────────────────

type Statut = "provisoire" | "valide" | "paye";

interface Ligne {
  userId: number;
  nom: string;
  telephone: string | null;
  ca: number;
  caActuel: number;
  nbCommandes: number;
  activite: boolean;
  activiteForcee: boolean;
  primeFixe: number;
  taux: number;
  commission: number;
  total: number;
  statut: Statut;
  payeLe: string | null;
}

interface Mois {
  mois: string;
  lignes: Ligne[];
  totaux: { ca: number; primes: number; commissions: number; total: number; provisoires: number; valides: number; payes: number };
}

// ── Mois ───────────────────────────────────────────────────────────────────

const moisCourant = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const decaler = (m: string, k: number) => {
  const [a, mo] = m.split("-").map(Number);
  const d = new Date(a, mo - 1 + k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const libelleMois = (m: string) => {
  const [a, mo] = m.split("-").map(Number);
  return new Date(a, mo - 1, 1).toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
};
const pct = (t: number) => `${(Math.round(t * 10000) / 100).toLocaleString("fr-FR")} %`;
const dateFr = (d: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");

const STATUTS: Record<Statut, { label: string; className: string }> = {
  provisoire: { label: "Provisoire", className: "bg-yellow-100 text-yellow-800 border-yellow-200" },
  valide: { label: "Validé", className: "bg-blue-100 text-blue-800 border-blue-200" },
  paye: { label: "Payé", className: "bg-green-100 text-green-800 border-green-200" },
};

// ── Page ───────────────────────────────────────────────────────────────────

export default function RemunerationsPage() {
  const qc = useQueryClient();
  const [mois, setMois] = useState(moisCourant());
  const [confirmer, setConfirmer] = useState(false);

  const { data, isLoading, isError, error } = useQuery<Mois>({
    queryKey: ["remunerations", mois],
    queryFn: () => apiClient.get<Mois>("/remunerations", { mois }),
  });

  const action = useMutation({
    mutationFn: (fn: () => Promise<Mois>) => fn(),
    onSuccess: (res) => qc.setQueryData(["remunerations", mois], res),
    onError: (e: unknown) =>
      toast({ title: "Action impossible", description: e instanceof Error ? e.message : "Erreur", variant: "destructive" }),
  });

  const t = data?.totaux;
  const lignes = data?.lignes ?? [];

  const validerTout = () => {
    if (!confirmer) {
      setConfirmer(true);
      setTimeout(() => setConfirmer(false), 4000);
      return;
    }
    setConfirmer(false);
    action.mutate(() => apiClient.post<Mois>(`/remunerations/${mois}/valider`, {}));
  };

  const kpis = [
    { label: "CA livré du mois", value: formatCurrency(t?.ca ?? 0), icon: TrendingUp, grad: "from-primary to-accent" },
    { label: "Primes fixes", value: formatCurrency(t?.primes ?? 0), icon: Wallet, grad: "from-blue-500 to-blue-600" },
    { label: "Commissions", value: formatCurrency(t?.commissions ?? 0), icon: Percent, grad: "from-purple-500 to-purple-600" },
    { label: "Total à payer", value: formatCurrency(t?.total ?? 0), icon: Banknote, grad: "from-primary to-accent" },
    { label: "Provisoires · validés · payés", value: `${t?.provisoires ?? 0} · ${t?.valides ?? 0} · ${t?.payes ?? 0}`, icon: Clock, grad: "from-yellow-500 to-orange-500" },
  ];

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setMois(decaler(mois, -1))} aria-label="Mois précédent">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-[12rem] text-center">
            <h2 className="text-3xl font-bold tracking-tight capitalize">{libelleMois(mois)}</h2>
            <p className="text-muted-foreground text-sm">Primes et commissions des commerciaux</p>
          </div>
          <Button variant="outline" size="icon" onClick={() => setMois(decaler(mois, 1))} aria-label="Mois suivant">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link to="/admin/commercial/remunerations/bareme"><Percent className="h-4 w-4 mr-2" />Barème</Link>
          </Button>
          <Button
            className="bg-gradient-to-r from-primary to-accent text-white"
            disabled={!t?.provisoires || action.isPending}
            onClick={validerTout}
          >
            <BadgeCheck className="h-4 w-4 mr-2" />
            {confirmer ? `Confirmer (${t?.provisoires})` : "Valider tout le mois"}
          </Button>
        </div>
      </div>

      {/* Indicateurs */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map(({ label, value, icon: Icon, grad }) => (
          <Card key={label} className="border-2 hover:border-primary/50 transition-all hover:shadow-lg">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-foreground">{label}</CardTitle>
              <div className={`h-8 w-8 rounded-lg bg-gradient-to-br ${grad} flex items-center justify-center shadow-md`}>
                <Icon className="h-4 w-4 text-white" />
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? <Skeleton className="h-8 w-32" /> : <div className="text-2xl font-bold whitespace-nowrap">{value}</div>}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Tableau */}
      <Card className="border-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Coins className="h-5 w-5 text-primary" />Détail par commercial</CardTitle>
          <p className="text-sm text-muted-foreground">
            Le CA est calculé automatiquement : commandes <b>livrées</b> du mois, rattachées à leur date de commande.
            Une ligne validée est figée.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          {isError ? (
            <p className="p-8 text-center text-destructive">{error instanceof Error ? error.message : "Chargement impossible."}</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Commercial</TableHead>
                    <TableHead className="text-right">Commandes</TableHead>
                    <TableHead className="text-right">CA livré</TableHead>
                    <TableHead>Activité</TableHead>
                    <TableHead className="text-right">Prime fixe</TableHead>
                    <TableHead className="text-right">Taux</TableHead>
                    <TableHead className="text-right">Commission</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Statut</TableHead>
                    <TableHead className="pr-6 text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading
                    ? [...Array(5)].map((_, i) => (
                        <TableRow key={i}><TableCell colSpan={10} className="px-6"><Skeleton className="h-6 w-full" /></TableCell></TableRow>
                      ))
                    : lignes.length === 0
                      ? <TableRow><TableCell colSpan={10} className="py-10 text-center text-muted-foreground">Aucun compte commercial.</TableCell></TableRow>
                      : lignes.map((l) => {
                          const fige = l.statut !== "provisoire";
                          const ecart = fige ? l.caActuel - l.ca : 0;
                          return (
                            <TableRow key={l.userId}>
                              <TableCell className="pl-6">
                                <Link to={`/admin/commercial/commerciaux/${l.userId}`} className="font-medium hover:text-primary hover:underline">{l.nom}</Link>
                                {l.telephone && <p className="text-xs text-muted-foreground">{l.telephone}</p>}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">{l.nbCommandes}</TableCell>
                              <TableCell className="text-right tabular-nums whitespace-nowrap">
                                {formatCurrency(l.ca)}
                                {ecart !== 0 && (
                                  <p className="text-xs text-amber-700">{ecart > 0 ? "+" : ""}{formatCurrency(ecart)} depuis la validation</p>
                                )}
                              </TableCell>
                              <TableCell>
                                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <Checkbox
                                    checked={l.activite}
                                    disabled={fige || action.isPending}
                                    onCheckedChange={(v) =>
                                      action.mutate(() => apiClient.put<Mois>(`/remunerations/${l.userId}/${mois}/activite`, { activite: v === true }))
                                    }
                                    aria-label="Activité effective"
                                  />
                                  <span title={l.activiteForcee
                                    ? "Fixée à la main : la règle automatique ne s'applique plus pour ce mois."
                                    : "Déduite des ventes : active dès qu'une commande est livrée dans le mois."}>
                                    {l.activiteForcee ? "manuelle" : "auto"}
                                  </span>
                                </label>
                                {l.activiteForcee && !fige && (
                                  <button
                                    type="button"
                                    disabled={action.isPending}
                                    onClick={() =>
                                      action.mutate(() => apiClient.put<Mois>(`/remunerations/${l.userId}/${mois}/activite`, { activite: null }))
                                    }
                                    className="mt-1 text-xs text-primary underline-offset-2 hover:underline disabled:opacity-50"
                                  >
                                    Revenir en auto
                                  </button>
                                )}
                              </TableCell>
                              <TableCell className="text-right tabular-nums">{formatCurrency(l.primeFixe)}</TableCell>
                              <TableCell className="text-right tabular-nums">{pct(l.taux)}</TableCell>
                              <TableCell className="text-right tabular-nums">{formatCurrency(l.commission)}</TableCell>
                              <TableCell className="text-right tabular-nums font-bold text-primary whitespace-nowrap">{formatCurrency(l.total)}</TableCell>
                              <TableCell>
                                <Badge variant="outline" className={STATUTS[l.statut].className}>{STATUTS[l.statut].label}</Badge>
                                {l.payeLe && <p className="text-xs text-muted-foreground mt-1">le {dateFr(l.payeLe)}</p>}
                              </TableCell>
                              <TableCell className="pr-6 text-right whitespace-nowrap">
                                {l.statut === "provisoire" && (
                                  <Button size="sm" variant="outline" disabled={action.isPending}
                                    onClick={() => action.mutate(() => apiClient.post<Mois>(`/remunerations/${mois}/valider`, { userIds: [l.userId] }))}>
                                    Valider
                                  </Button>
                                )}
                                {l.statut === "valide" && (
                                  <div className="flex justify-end gap-1">
                                    <Button size="sm" variant="ghost" title="Rouvrir" aria-label="Rouvrir" disabled={action.isPending}
                                      onClick={() => action.mutate(() => apiClient.post<Mois>(`/remunerations/${l.userId}/${mois}/rouvrir`, {}))}>
                                      <RotateCcw className="h-4 w-4" />
                                    </Button>
                                    <Button size="sm" className="bg-green-600 hover:bg-green-700 text-white" disabled={action.isPending}
                                      onClick={() => action.mutate(() => apiClient.post<Mois>(`/remunerations/${l.userId}/${mois}/payer`, {}))}>
                                      Marquer payé
                                    </Button>
                                  </div>
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
