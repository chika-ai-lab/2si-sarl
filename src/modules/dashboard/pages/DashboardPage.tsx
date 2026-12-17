import { useTranslation } from "@/providers/I18nProvider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ShoppingCart,
  Users,
  TrendingUp,
  Clock,
  BookOpen,
  FileText,
  Calculator,
  Wrench,
  BarChart3,
  RefreshCw,
} from "lucide-react";
import { formatCurrency } from "@/lib/currency";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useState } from "react";
import { isCommercialFeatureEnabled } from "@/config/env.config";
import { apiClient } from "@/modules/commercial/services/apiClient";
import { API_ENDPOINTS } from "@/modules/commercial/services/api.config";
import { useAuth } from "@/core/auth/providers/AuthProviderV2";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import CommercialDashboard from "@/modules/commercial/pages/CommercialDashboard";
import LogistiqueDashboard from "@/modules/achats/pages/LogistiqueDashboard";

interface DashboardStats {
  totalOrders: number;
  pendingOrders: number;
  revenue: number;
  customers: number;
}

interface RecentOrder {
  id: number;
  reference: string;
  customer: string;
  amount: number;
  etat: string;
  date: string;
}

/** Libellés des états réels de la commande (voir commande-status.util côté API). */
const ETATS: Record<string, { label: string; color: string }> = {
  brouillon:  { label: "Brouillon",          color: "bg-gray-100 text-gray-700" },
  en_attente: { label: "En attente",         color: "bg-yellow-100 text-yellow-800" },
  validee:    { label: "Validée",            color: "bg-blue-100 text-blue-800" },
  en_cours:   { label: "Approvisionnement",  color: "bg-indigo-100 text-indigo-800" },
  expediee:   { label: "Expédiée",           color: "bg-sky-100 text-sky-800" },
  livree:     { label: "Livrée",             color: "bg-green-100 text-green-800" },
  annulee:    { label: "Annulée",            color: "bg-red-100 text-red-800" },
};

// ── Role detection — doit rester cohérent avec AuthProviderV2.detectRoleKey ──

function detectRole(roles: string[]): "admin" | "commercial" | "logistique" | "comptabilite" | "default" {
  const lower = roles.map((r) => r.toLowerCase().trim());
  if (lower.some((r) => r === "admin" || r === "super_admin")) return "admin";
  if (lower.some((r) => r === "logistique" || r === "logistic")) return "logistique";
  if (lower.some((r) => r === "comptabilite" || r === "comptable")) return "comptabilite";
  if (lower.some((r) => ["commercial", "vendeur", "vendeuse", "sales", "salesman"].includes(r))) return "commercial";
  return "default";
}

// ── Role switcher ─────────────────────────────────────────────────────────

export function DashboardPage() {
  const { user } = useAuth();
  const role = detectRole(user?.roles ?? []);

  if (role === "commercial")  return <CommercialDashboard />;
  if (role === "logistique")  return <LogistiqueDashboard />;
  return <AdminDashboard />;
}

// ── Admin / Comptabilité dashboard ────────────────────────────────────────

// ── Période ───────────────────────────────────────────────────────────────

type CodePeriode = "mois" | "mois_dernier" | "30j" | "annee" | "tout" | "perso";

const PERIODES: { code: CodePeriode; label: string }[] = [
  { code: "mois", label: "Ce mois-ci" },
  { code: "mois_dernier", label: "Le mois dernier" },
  { code: "30j", label: "30 derniers jours" },
  { code: "annee", label: "Cette année" },
  { code: "tout", label: "Depuis le début" },
  { code: "perso", label: "Personnalisée…" },
];

/** Date locale au format AAAA-MM-JJ (pas toISOString, qui passe en UTC). */
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function bornes(code: CodePeriode, perso: { du: string; au: string }): { du?: string; au?: string } {
  const now = new Date();
  switch (code) {
    case "mois": return { du: iso(new Date(now.getFullYear(), now.getMonth(), 1)), au: iso(now) };
    case "mois_dernier":
      return { du: iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), au: iso(new Date(now.getFullYear(), now.getMonth(), 0)) };
    case "30j": return { du: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)), au: iso(now) };
    case "annee": return { du: iso(new Date(now.getFullYear(), 0, 1)), au: iso(now) };
    case "perso": return { ...(perso.du ? { du: perso.du } : {}), ...(perso.au ? { au: perso.au } : {}) };
    default: return {};
  }
}

const libelleDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

function AdminDashboard() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [codePeriode, setCodePeriode] = useState<CodePeriode>("mois");
  const [perso, setPerso] = useState({ du: "", au: "" });
  const periode = bornes(codePeriode, perso);
  const persoInvalide = codePeriode === "perso" && !!perso.du && !!perso.au && perso.du > perso.au;
  const sousTitrePeriode = periode.du || periode.au
    ? `${periode.du ? `du ${libelleDate(periode.du)}` : "depuis le début"}${periode.au ? ` au ${libelleDate(periode.au)}` : ""}`
    : "depuis le début";
  const qc = useQueryClient();

  const { data: rawStats, isLoading: statsLoading } = useQuery({
    queryKey: ["admin-dashboard-stats", periode.du ?? null, periode.au ?? null],
    enabled: !persoInvalide,
    queryFn: async () => {
      const r = await apiClient.get<any>(API_ENDPOINTS.stats.dashboard, periode);
      return r?.data ?? r;
    },
    staleTime: 1000 * 60 * 2,
  });

  const { data: recentRaw, isLoading: recentLoading } = useQuery({
    queryKey: ["admin-dashboard-recent"],
    queryFn: async () => {
      const r = await apiClient.get<any>(API_ENDPOINTS.commandes.list, { per_page: 10, sort: "-created_at" });
      const list = r?.data ?? r;
      return Array.isArray(list) ? list : [];
    },
    staleTime: 1000 * 60 * 2,
  });

  const loading = statsLoading || recentLoading;

  const enAttente = (rawStats?.commandes_par_etat ?? [])
    .filter((e: any) => e.etat === "en_attente" || e.etat === "brouillon")
    .reduce((s: number, e: any) => s + Number(e.count || 0), 0);

  const stats: DashboardStats = {
    totalOrders:   Number(rawStats?.total_commandes ?? rawStats?.commandes?.total   ?? rawStats?.total)             || 0,
    pendingOrders: enAttente,
    revenue:       Number(rawStats?.chiffre_affaires ?? rawStats?.ca_total          ?? rawStats?.revenue)            || 0,
    customers:     Number(rawStats?.total_clients    ?? rawStats?.clients?.total    ?? rawStats?.clients)            || 0,
  };

  // Le serveur renvoie les dernières commandes de la période ; à défaut (ancienne API), la liste générale.
  const recentesSource: any[] = Array.isArray(rawStats?.commandes_recentes) ? rawStats.commandes_recentes : (recentRaw ?? []);
  const recentOrders: RecentOrder[] = recentesSource.map((c: any) => {
    const cl = c.client && typeof c.client === "object" ? c.client : null;
    const nomClient = cl
      ? (cl.nomComplet ?? cl.nom_complet ?? [cl.prenom, cl.nom].filter(Boolean).join(" ") ?? cl.raisonSociale ?? "")
      : (c.customer ?? "");
    return {
      id:        Number(c.id),
      reference: String(c.reference ?? `CMD-${c.id}`),
      customer:  String(nomClient || "—").trim(),
      amount:    Number(c.montant ?? c.amount) || 0,
      etat:      String(c.etat ?? ""),
      date:      String(c.date ?? c.created_at ?? c.createdAt ?? "").slice(0, 10),
    };
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["admin-dashboard-stats"] });
    qc.invalidateQueries({ queryKey: ["admin-dashboard-recent"] });
  };


  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            {t("admin.dashboard")}
          </h2>
          <p className="text-muted-foreground">Tableau de bord · {sousTitrePeriode}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={codePeriode} onValueChange={(v) => setCodePeriode(v as CodePeriode)}>
            <SelectTrigger className="h-9 w-48" aria-label="Période">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODES.map((p) => <SelectItem key={p.code} value={p.code}>{p.label}</SelectItem>)}
            </SelectContent>
          </Select>
          {codePeriode === "perso" && (
            <>
              <Input type="date" value={perso.du} max={perso.au || undefined} aria-label="Du"
                onChange={(e) => setPerso((p) => ({ ...p, du: e.target.value }))} className="h-9 w-40" />
              <span className="text-sm text-muted-foreground">au</span>
              <Input type="date" value={perso.au} min={perso.du || undefined} aria-label="Au"
                onChange={(e) => setPerso((p) => ({ ...p, au: e.target.value }))} className="h-9 w-40" />
            </>
          )}
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Actualiser
          </Button>
        </div>
      </div>
      {persoInvalide && (
        <p className="text-sm text-destructive -mt-3">La date de début est après la date de fin.</p>
      )}

      {/* Stats Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {/* Total Orders */}
        <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-foreground">
              {t("admin.stats.totalOrders")}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center shadow-md">
              <ShoppingCart className="h-4 w-4 text-white" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-16" /> : (
              <div className="text-2xl font-bold text-foreground">{stats.totalOrders}</div>
            )}
          </CardContent>
        </Card>

        {/* Pending Orders */}
        <Card className="border-2 hover:border-yellow-500/50 transition-all hover:shadow-lg">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-foreground">
              {t("admin.stats.pendingOrders")}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-yellow-500 to-orange-500 flex items-center justify-center shadow-md">
              <Clock className="h-4 w-4 text-white" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-12" /> : (
              <div className="text-2xl font-bold text-foreground">{stats.pendingOrders}</div>
            )}
          </CardContent>
        </Card>

        {/* Revenue */}
        <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg bg-gradient-to-br from-card via-card to-primary/5">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-foreground">
              {t("admin.stats.revenue")}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-md">
              <TrendingUp className="h-4 w-4 text-white" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-32" /> : (
              <div className="text-2xl font-bold text-foreground">{formatCurrency(stats.revenue)}</div>
            )}
          </CardContent>
        </Card>

        {/* Customers */}
        <Card className="border-2 hover:border-purple-500/50 transition-all hover:shadow-lg">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-foreground">
              {codePeriode === "tout" ? t("admin.stats.customers") : "Nouveaux clients"}
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-purple-500 to-purple-600 flex items-center justify-center shadow-md">
              <Users className="h-4 w-4 text-white" />
            </div>
          </CardHeader>
          <CardContent>
            {loading ? <Skeleton className="h-8 w-12" /> : (
              <div className="text-2xl font-bold text-foreground">{stats.customers}</div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Orders */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Commandes récentes</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              Dernières commandes de la période
            </p>
          </div>
          <Link to="/admin/commercial/commandes">
            <Button variant="outline" size="sm">
              Voir tout
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
            </div>
          ) : recentOrders.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              Aucune commande sur cette période
            </p>
          ) : (
            <div className="-mx-6 overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-xs text-muted-foreground">
                    <th className="px-6 py-2 text-left font-medium">Commande</th>
                    <th className="px-3 py-2 text-left font-medium">Client</th>
                    <th className="px-3 py-2 text-left font-medium hidden sm:table-cell">Date</th>
                    <th className="px-3 py-2 text-left font-medium">Statut</th>
                    <th className="px-6 py-2 text-right font-medium">Montant</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => {
                    const etat = ETATS[order.etat] ?? { label: order.etat || "—", color: "bg-muted text-muted-foreground" };
                    return (
                      <tr
                        key={order.id}
                        onClick={() => navigate(`/admin/commercial/commandes/${order.id}`)}
                        className="border-b last:border-0 cursor-pointer hover:bg-muted/50 transition-colors"
                      >
                        <td className="px-6 py-2 font-mono text-xs font-medium whitespace-nowrap">{order.reference}</td>
                        <td className="px-3 py-2 max-w-[220px] truncate capitalize">{order.customer.toLowerCase()}</td>
                        <td className="px-3 py-2 text-muted-foreground whitespace-nowrap tabular-nums hidden sm:table-cell">
                          {order.date ? new Date(`${order.date}T00:00:00`).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" }) : "—"}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${etat.color}`}>
                            {etat.label}
                          </span>
                        </td>
                        <td className="px-6 py-2 text-right font-semibold tabular-nums whitespace-nowrap">{formatCurrency(order.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Accès Rapide - Module Commercial */}
      <div>
        <h2 className="text-xl font-semibold mb-4">Accès rapide</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {isCommercialFeatureEnabled("clients") && (
            <Link to="/admin/commercial/clients">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <Users className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Clients</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Gérer les clients
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {isCommercialFeatureEnabled("commandes") && (
            <Link to="/admin/commercial/commandes">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-green-500 to-green-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <ShoppingCart className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Commandes</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Voir les commandes
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {isCommercialFeatureEnabled("catalogue") && (
            <Link to="/admin/commercial/catalogue">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-orange-500 to-orange-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <BookOpen className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Catalogue</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Parcourir le catalogue
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {isCommercialFeatureEnabled("accreditif") && (
            <Link to="/admin/commercial/accreditif">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-pink-500 to-pink-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <FileText className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Accréditif</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Documents accréditifs
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {isCommercialFeatureEnabled("simulation") && (
            <Link to="/admin/commercial/simulation">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-teal-500 to-teal-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <Calculator className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Simulation</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Tableau de simulation
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {isCommercialFeatureEnabled("sav") && (
            <Link to="/admin/commercial/sav">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-red-500 to-red-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <Wrench className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">S.A.V</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Service après-vente
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}

          {isCommercialFeatureEnabled("rapports") && (
            <Link to="/admin/commercial/rapports">
              <Card className="border-2 hover:border-primary/50 transition-all hover:shadow-lg cursor-pointer group h-full">
                <CardContent className="p-6">
                  <div className="flex flex-col items-center text-center gap-3">
                    <div className="h-12 w-12 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-600 flex items-center justify-center shadow-md group-hover:shadow-lg group-hover:scale-110 transition-all">
                      <BarChart3 className="h-6 w-6 text-white" />
                    </div>
                    <div>
                      <p className="font-semibold text-foreground">Rapports</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        Voir les rapports
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

export default DashboardPage;
